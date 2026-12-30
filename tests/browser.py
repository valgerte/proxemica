"""End-to-end check of the built site, including real WebAudio and fake microphone.
Run after npm run build -- --base=/proxemica/ with Python Playwright Chromium installed.
No personal recording is used or retained.
"""
import math
import os
from pathlib import Path
import tempfile
import threading
import time
import wave
import struct
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def audio_fixture(path):
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        w.writeframes(b"".join(struct.pack("<h", int(3500 * math.sin(2 * math.pi * 233 * i / 16000))) for i in range(16000)))

def run(url, sample_file):
    with sync_playwright() as p:
        executable = os.environ.get("CHROMIUM_PATH")
        browser = p.chromium.launch(
            executable_path=executable, headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle",
                  "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
        )
        ctx = browser.new_context(viewport={"width": 900, "height": 600},
                                  device_scale_factor=1, reduced_motion="reduce",
                                  permissions=["microphone"])
        page = ctx.new_page()
        page.set_default_timeout(60000)
        expect.set_options(timeout=15000)
        errors = []
        shader_errors=[]
        screenshots=ROOT/"test-results"
        screenshots.mkdir(exist_ok=True)
        page.on("pageerror", lambda error: (errors.append(str(error)), print("PAGE ERROR:", getattr(error,"stack",None) or error, flush=True)))
        page.on("console", lambda message: print("CONSOLE", message.type, message.text, flush=True)
                if message.type in ("error", "warning") else None)
        page.on("dialog", lambda dialog: dialog.accept())
        page.on("console", lambda m: shader_errors.append(m.text) if "Shader Error" in m.text or "THREE.WebGLProgram: Shader Error" in m.text else None)
        try:
            # Observe the actual WebAudio destination without adding test UI.
            page.add_init_script("""(() => {
              const old = AudioNode.prototype.connect;
              window.__audio = [];
              // Only change the session's wall clock, never the WebAudio clock.
              const realNow=Date.now.bind(Date);
              window.__sessionClockOffset=0;
              Date.now=()=>realNow()+window.__sessionClockOffset;
              window.__micRequests = 0;
              window.__micStreams = [];
              const realMic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
              navigator.mediaDevices.getUserMedia=(options)=>{
                 window.__micRequests++;
                 if(window.__denyNextMic){window.__denyNextMic=false;return Promise.reject(new Error("denied"));}
                 return realMic(options).then(stream=>{window.__micStreams.push(stream);return stream;});
              };
              AudioNode.prototype.connect = function(target,...args) {
                if (target instanceof AudioDestinationNode) {
                  const analyser = this.context.createAnalyser();
                  analyser.fftSize=2048; old.call(this,analyser);
                  window.__audio.push(analyser);
                }
                return old.call(this,target,...args);
              };
            })()""")
            page.goto(url, wait_until="domcontentloaded", timeout=90000)
            expect(page.locator("#enter")).to_have_count(0)
            expect(page.locator("#webglFallback")).to_be_hidden()
            expect(page.locator(".brand")).to_have_text("проксемика")
            assert page.locator(".brand").evaluate("(e)=>getComputedStyle(e).fontFamily.includes('Golos Text') && getComputedStyle(e).fontWeight === '900' && getComputedStyle(e).borderRadius === '50%' && parseFloat(getComputedStyle(e).borderTopWidth)>=2")
            expect(page.locator("#world")).to_have_attribute("data-intro","true")
            expect(page.locator("#world")).to_have_attribute("data-built","0")
            page.screenshot(path=str(screenshots/"01-start.png"))
            expect(page.locator("#dock")).to_be_visible(timeout=15000)
            page.locator(".panels button").nth(3).click()
            expect(page.locator("#effectsPanel")).to_be_visible()
            expect(page.locator("#world")).to_have_attribute("data-intro","false")
            assert page.evaluate("window.__micRequests===0"), "Opening the instrument must not request microphone access"
            expect(page.locator("#localScope")).to_be_disabled()
            expect(page.locator("#masterScope")).to_have_text("вся музыка")
            assert page.locator("#autoScore").evaluate("e=>getComputedStyle(e).textTransform==='lowercase' && getComputedStyle(e).fontWeight>='700'")
            if page.locator("#playAll").get_attribute("aria-pressed") != "true":
                page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            expect(page.locator("#samples .trace")).to_have_count(6)
            expect(page.locator("#samples .trace[data-state=empty]")).to_have_count(6)
            page.wait_for_function("""() => window.__audio.some(a=>{let v=new Float32Array(a.fftSize);a.getFloatTimeDomainData(v);return v.some(x=>Math.abs(x)>.001);})""",timeout=20000)
            expect(page.locator("#voiceControls button")).to_have_count(4)
            expect(page.locator("#effects input[type=range]")).to_have_count(6)
            page.locator("#theme").click()
            page.locator('#theme-menu [data-value="echoes"]').click()
            expect(page.locator("#tempo")).to_have_value("58")
            expect(page.locator("#themeHint")).to_contain_text("эхо")
            expect(page.get_by_role("slider",name="Эхо · быстрый регулятор",exact=True)).to_have_value("0.44")
            expect(page.locator("#dock")).to_have_attribute("data-applied-preset","echoes")
            page.locator(".panels button").nth(1).click()
            voice=page.locator('.voice-button[data-voice="keys"]')
            voice.click()
            expect(voice).to_have_attribute("aria-pressed","false")
            expect(voice.locator("meter")).to_have_attribute("value","-60")
            page.wait_for_timeout(400)
            events=int(voice.get_attribute("data-events"))
            voice.click()
            expect(voice).to_have_attribute("aria-pressed","true")
            page.wait_for_function("(n)=>Number(document.querySelector('[data-voice=keys]').dataset.events)>n",arg=events,timeout=5000)
            page.wait_for_function("() => document.querySelector('[data-voice=keys] meter').value>-60",timeout=6000)
            page.locator("#theme").click()
            page.locator('#theme-menu [data-value="breathing"]').click()
            expect(page.locator("#dock")).to_have_attribute("data-applied-preset","breathing")
            page.locator(".panels button").nth(3).click()
            expect(page.get_by_role("slider",name="Эхо · быстрый регулятор",exact=True)).to_have_value("0.06")
            print("PASS actual WebAudio output, independent voice reentry, and state-specific effects",flush=True)
            page.locator(".panels button").nth(0).click()
            page.evaluate("window.__denyNextMic=true")
            page.locator("#record").click()
            expect(page.locator("#notice")).to_contain_text("не удалось записать")
            expect(page.locator("#record")).to_be_enabled()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            assert page.evaluate("window.__micRequests===1")
            page.locator("#record").click()
            expect(page.locator("#record")).to_have_class("primary recording")
            expect(page.locator(".trace[data-state=recording]")).to_have_count(1)
            page.wait_for_timeout(650)
            page.locator("#record").click()
            expect(page.locator("#captureDialog")).to_be_visible()
            expect(page.locator("#preview")).to_be_visible()
            expect(page.locator("#label")).to_have_count(0)
            page.locator("#save").click()
            expect(page.locator("#count")).to_have_text("1/6")
            # This trace came through MediaRecorder, not file import. Verify it
            # is stored and actually enters the already running composition.
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            page.wait_for_function("""async()=>{let db=await new Promise(ok=>{let r=indexedDB.open('proxemica');r.onsuccess=()=>ok(r.result)});let list=await new Promise(ok=>{let r=db.transaction('samples').objectStore('samples').getAll();r.onsuccess=()=>ok(r.result)});db.close();if(list.length!==1 || !list[0].blob.size || !(list[0].duration>0) || list[0].enabled===false)return false;const buffer=await new OfflineAudioContext(1,1,48000).decodeAudioData(await list[0].blob.arrayBuffer());return buffer.getChannelData(0).some(v=>Math.abs(v)>.001)}""")
            page.wait_for_function("""()=>window.__micStreams.length===1 && window.__micStreams[0].getTracks().every(t=>t.readyState==='ended')""")
            page.wait_for_function("""()=>Number(document.querySelector('.trace[data-trace="0"]').dataset.level)>-55""",timeout=30000)
            print("PASS captured microphone stream released; recorded audio stored and audibly routed into running score",flush=True)
            for n in range(2,7):
                page.locator("#file").set_input_files(sample_file)
                expect(page.locator("#captureDialog")).to_be_visible()
                expect(page.locator("#preview")).to_be_visible()
                page.locator("#save").click()
                expect(page.locator("#count")).to_have_text(f"{n}/6")
            expect(page.locator("#record")).to_be_disabled()
            expect(page.locator("#import")).to_be_disabled()
            page.keyboard.press("r")
            page.locator("#record").evaluate("(e)=>e.onclick()")
            expect(page.locator("#count")).to_have_text("6/6")
            expect(page.locator("#samples .trace[data-selected=true]")).to_have_count(1)
            expect(page.locator("#samples .trace[data-state=empty]")).to_have_count(0)
            expect(page.locator("#world")).to_have_attribute("data-built","6",timeout=60000)
            # Selecting a trace is not a mute action. The explicit switch is independent.
            trace=page.locator('.trace[data-trace="0"]')
            expect(trace.locator('.trace-label')).to_have_attribute("aria-pressed","true")
            trace.locator('.trace-trigger').click()
            expect(trace).to_have_attribute("data-selected","true")
            expect(trace.locator('.trace-label')).to_have_attribute("aria-pressed","true")
            trace.locator('.trace-label').click()
            expect(trace.locator('.trace-label')).to_have_attribute("aria-pressed","false")
            expect(page.locator("#world")).to_have_attribute("data-material","points")
            expect(page.locator("#world")).to_have_attribute("data-active-traces","1,2,3,4,5")
            expect(page.locator("#world")).to_have_attribute("data-trace-activity","0.00,1.00,1.00,1.00,1.00,1.00")
            expect(page.locator("#world")).to_have_attribute("data-built","6")
            page.screenshot(path=str(screenshots/"10-muted-trace.png"))
            trace.locator('.trace-label').click()
            expect(trace.locator('.trace-label')).to_have_attribute("aria-pressed","true")
            expect(trace).to_have_attribute("data-state","sounding",timeout=3500)
            page.wait_for_function("() => Number(document.querySelector('.trace[data-trace=\"0\"]').dataset.level)>-55",timeout=4500)
            expect(page.locator("#world")).to_have_attribute("data-trace-activity","1.00,1.00,1.00,1.00,1.00,1.00")
            expect(page.locator(".trace .remove")).to_have_count(6)
            page.locator(".trace-trigger").nth(5).click()
            expect(page.locator('.trace[data-trace="5"]')).to_have_attribute("data-selected","true")
            assert page.locator(".effect-actions").evaluate("e => e.scrollWidth <= e.clientWidth+1")
            page.screenshot(path=str(screenshots/"02-six-traces.png"))
            print("PASS six traces, real recording, capacity guard and crystalline construction",flush=True)
            page.locator("#autoScore").click()
            expect(page.locator("#autoScore")).to_have_attribute("aria-pressed","true")
            expect(page.locator("#autoScore")).to_have_text("авто")
            page.locator("#masterScope").click()
            page.locator("#autoScore").click()
            page.locator("#randomScore").click()
            expect(page.locator("#notice")).to_contain_text("вариация всей музыки")
            page.locator("#localScope").click()
            page.locator(".panels button").nth(3).click()
            expect(page.locator("#effectsPanel")).to_be_visible()
            expect(page.locator("#effects").locator("input[type=range]")).to_have_count(5)
            page.screenshot(path=str(screenshots/"07-effects.png"))

            expect(page.locator("#traceControls")).to_be_visible()
            expect(page.locator("#effectsPanel")).to_be_visible()
            page.get_by_role("button",name="Гранулярная обработка",exact=True).click()
            page.get_by_role("button",name="Обратное воспроизведение",exact=True).click()
            page.locator(".panels button").nth(2).click()
            if page.locator("#sequenceControls [data-step='0']").get_attribute("aria-pressed") != "true" or page.locator("#sequenceControls .inline-sequence").get_attribute("data-mode") == "generator":
                page.locator("#sequenceControls [data-step='0']").click()
            expect(page.locator("#sequenceControls .inline-sequence")).to_have_attribute("data-mode","manual")
            page.locator(".panels button").nth(3).click()
            page.locator("#traceControls").get_by_role("slider",name="Громкость",exact=True).fill("-8")
            page.wait_for_function("""async () => {
              const db=await new Promise((ok,fail)=>{let r=indexedDB.open('proxemica');r.onsuccess=()=>ok(r.result);r.onerror=fail;});
              const records=await new Promise(ok=>{let r=db.transaction('samples').objectStore('samples').getAll();r.onsuccess=()=>ok(r.result)});
              db.close();
              const last=records.find(r=>r.part===5);
              return records.every(r=>r.label==='След '+(r.part+1)) && last?.auto===true && last.controls.grain && last.controls.reverse && last.controls.volume===-8 && last.controls.pan===0 && last.controls.rate===1 && last.sequence.note===0 && last.sequence.step===0 &&
                records.filter(r=>r.part!==5).every(r=>!r.auto && !r.controls.grain && r.controls.pan===0);
            }""")
            page.locator("#masterScope").click()
            expect(page.locator("#autoScore")).to_have_attribute("aria-pressed","true")
            expect(page.locator("#traceControls")).to_be_hidden()
            page.locator("#randomScore").click()
            expect(page.locator("#openPerformance,#performancePanel,#openEditor,#editor,#repeat")).to_have_count(0)
            page.locator(".panels button").nth(2).click()
            expect(page.locator("#sequenceControls")).to_be_visible()
            row=page.locator('.inline-sequence[data-track=keys]')
            row.locator('[data-step="2"]').click()
            expect(row).to_have_attribute("data-mode","manual")
            page.locator("#voiceChoice").click()
            page.locator('#voiceChoice-menu [data-value="string"]').click()
            expect(page.locator('.inline-sequence[data-track=string]')).to_have_attribute("data-mode","generator")
            page.locator("#voiceChoice").click()
            page.locator('#voiceChoice-menu [data-value="keys"]').click()
            expect(row).to_have_attribute("data-mode","manual")
            page.locator("#tempo").fill("72")
            page.locator("#lengthChoice").click()
            page.locator('#lengthChoice-menu [data-value="8"]').click()
            page.locator("#theme").click()
            page.locator('#theme-menu [data-value="crystallization"]').click()
            expect(page.locator("#tempo")).to_have_value("98")
            expect(page.locator("#dock")).to_have_attribute("data-applied-preset","crystallization")
            expect(page.locator("#sequenceControls")).to_be_visible()
            page.locator(".panels button").nth(3).click()
            page.get_by_role("slider",name="Эхо · быстрый регулятор",exact=True).fill("0.2")
            expect(page.get_by_role("slider",name="Эхо · быстрый регулятор",exact=True)).to_have_value("0.2")
            page.wait_for_timeout(750)
            page.locator(".panels button").nth(2).click()
            expect(row.locator("[data-step]")).to_have_count(8)
            page.wait_for_function("() => !document.querySelector('#randomScore').hasAttribute('data-pending')",timeout=20000)
            page.wait_for_function("() => document.querySelector('.inline-sequence[data-track=keys]').dataset.pending==='false'",timeout=20000)
            page.wait_for_timeout(1500)
            peak=page.evaluate("""() => Math.max(...window.__audio.map(a=>{let v=new Float32Array(a.fftSize);a.getFloatTimeDomainData(v);return Math.max(...Array.from(v,Math.abs))}))""")
            assert 0<=peak<1,peak
            page.screenshot(path=str(screenshots/"03-sequence.png"))
            page.get_by_role("button",name="Вернуть автоматический ритм").click()
            expect(row).to_have_attribute("data-mode","generator")
            page.keyboard.press("Escape")
            page.locator("#view").click()
            page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","false")
            page.wait_for_function("""() => window.__audio.every(a=>{let v=new Float32Array(a.fftSize);a.getFloatTimeDomainData(v);return v.every(x=>Math.abs(x)<.001);})""",timeout=10000)
            page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            print("PASS global random/auto, scoped effects, live sequence, tempo, preset, global effects and restart",flush=True)
            page.keyboard.press("1")
            page.wait_for_function("""async()=>{let db=await new Promise(ok=>{let r=indexedDB.open('proxemica');r.onsuccess=()=>ok(r.result)});let list=await new Promise(ok=>{let r=db.transaction('samples').objectStore('samples').getAll();r.onsuccess=()=>ok(r.result)});db.close();return list.find(x=>x.part===0)?.enabled===false && list.filter(x=>x.part!==0).every(x=>x.enabled!==false)}""")
            page.keyboard.press("1")
            page.wait_for_timeout(350)
            # Responsive layout and manual ending preserve sound memory.
            page.set_viewport_size({"width":390,"height":844})
            page.wait_for_timeout(300)
            assert page.evaluate("document.querySelector('#dock').scrollWidth <= document.querySelector('#dock').clientWidth+2")
            page.locator(".panels button").nth(0).click()
            expect(page.locator("#record")).to_be_visible()
            expect(page.locator("#masterScope")).to_be_visible()
            page.locator(".panels button").nth(1).click()
            assert page.locator("#voiceControls").evaluate("e => e.getBoundingClientRect().width >= e.parentElement.clientWidth - 24")
            assert page.locator("#theme").evaluate("""e => {const cs=getComputedStyle(e);
              const measure=document.createElement('span');measure.textContent=e.innerText;
              measure.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;font:'+cs.font;
              document.body.append(measure);const fits=measure.getBoundingClientRect().width <= e.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)-5;
              measure.remove();return fits;}""")
            assert page.locator("#masterScope").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            page.locator("#randomScore").click()
            expect(page.locator("#notice")).not_to_be_empty()
            assert page.locator("#notice").evaluate("e=>Math.abs(e.getBoundingClientRect().top-document.querySelector('#topTools').getBoundingClientRect().bottom-10)<1")
            page.screenshot(path=str(screenshots/"04-phone.png"))
            page.locator(".panels button").nth(0).click()
            page.locator(".trace-trigger").nth(5).click()
            page.locator(".panels button").nth(3).click()

            expect(page.locator("#traceControls")).to_be_visible()
            assert page.evaluate("document.querySelector('#dock').scrollWidth <= document.querySelector('#dock').clientWidth+2")
            expect(page.locator("#autoScore")).to_have_attribute("aria-pressed","true")
            page.screenshot(path=str(screenshots/"12-phone-trace.png"))
            page.locator("#masterScope").click()
            page.locator("#finish").click()
            expect(page.locator("#dock")).to_be_hidden()
            expect(page.locator("#app")).not_to_have_class("entered")
            expect(page.locator("#world")).to_have_attribute("data-built","0")
            expect(page.locator("#world")).to_have_attribute("data-intro","true")
            page.screenshot(path=str(screenshots/"08-return.png"))
            # The logo restarts the instrument after an explicit ending.
            page.locator(".brand").click()
            expect(page.locator("#dock")).to_be_visible()
            expect(page.locator("#count")).to_have_text("6/6")
            page.reload(wait_until="domcontentloaded",timeout=90000)
            expect(page.locator("#dock")).to_be_visible()
            expect(page.locator("#count")).to_have_text("6/6")
            expect(page.locator(".trace .remove")).to_have_count(6)
            page.evaluate("localStorage.setItem('proxemica.session.v2', String(Date.now()-3600001))")
            # Verify actual normal-motion flight and shader rendering, not only reduced-motion.
            page.set_viewport_size({"width":1280,"height":800})
            page.emulate_media(reduced_motion="no-preference")
            page.reload(wait_until="domcontentloaded",timeout=90000)
            expect(page.locator("#world")).to_have_attribute("data-intro","true")
            before=page.screenshot(path=str(screenshots/"09-vortex.png"))
            page.wait_for_timeout(650)
            assert before!=page.screenshot(), "Intro vortex must visibly move in normal-motion mode"
            expect(page.locator("#dock")).to_be_visible()
            expect(page.locator("#count")).to_have_text("0/6")
            expect(page.locator("#localScope")).to_be_disabled()
            if page.locator("#playAll").get_attribute("aria-pressed") != "true":
                page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            page.locator("#file").set_input_files(sample_file)
            expect(page.locator("#captureDialog")).to_be_visible()
            expect(page.locator("#label")).to_have_count(0)
            page.locator("#save").click()
            expect(page.locator("#count")).to_have_text("1/6")
            page.wait_for_function("() => Number(document.querySelector('#world').dataset.flight) > .34",timeout=60000)
            page.screenshot(path=str(screenshots/"05-flight.png"))
            expect(page.locator("#world")).to_have_attribute("data-built","1",timeout=60000)
            page.screenshot(path=str(screenshots/"06-wall.png"))
            page.locator('.trace[data-trace="0"] .trace-label').click()
            page.wait_for_function("() => Number(document.querySelector('#world').dataset.traceActivity.split(',')[0]) < .02")
            expect(page.locator("#world")).to_have_attribute("data-built","1")
            page.screenshot(path=str(screenshots/"11-wall-muted.png"))
            page.locator('.trace[data-trace="0"] .trace-label').click()
            page.wait_for_function("() => Number(document.querySelector('#world').dataset.traceActivity.split(',')[0]) > .98")
            expect(page.locator("#world")).to_have_attribute("data-built","1")
            # Expire the current live session without touching the transport
            # clock. Visibility and the real 15s timer must both defer cleanup.
            page.locator("#tempo").fill("92")
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            old_timestamp=page.evaluate("localStorage.getItem('proxemica.session.v2')")
            page.evaluate("window.__sessionClockOffset=3600001; document.dispatchEvent(new Event('visibilitychange'))")
            page.wait_for_timeout(16000)
            expect(page.locator("#count")).to_have_text("1/6")
            expect(page.locator("#world")).to_have_attribute("data-built","1")
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            position=page.locator("#position").inner_text()
            page.wait_for_function("(old)=>document.querySelector('#position').textContent!==old",arg=position,timeout=5000)
            page.locator("#autoScore").click()
            assert page.evaluate("localStorage.getItem('proxemica.session.v2')")==old_timestamp,"An expired session may not be renewed by a late interaction"
            page.wait_for_function("""async()=>{let db=await new Promise(ok=>{let r=indexedDB.open('proxemica');r.onsuccess=()=>ok(r.result)});let n=await new Promise(ok=>{let r=db.transaction('samples').objectStore('samples').count();r.onsuccess=()=>ok(r.result)});db.close();return n===1}""")
            page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","false")
            expect(page.locator("#count")).to_have_text("0/6")
            expect(page.locator("#world")).to_have_attribute("data-built","0",timeout=60000)
            page.wait_for_function("""async()=>{let db=await new Promise(ok=>{let r=indexedDB.open('proxemica');r.onsuccess=()=>ok(r.result)});let n=await new Promise(ok=>{let r=db.transaction('samples').objectStore('samples').count();r.onsuccess=()=>ok(r.result)});db.close();return n===0 && localStorage.getItem('proxemica.live.v1')===null}""")
            assert int(page.evaluate("localStorage.getItem('proxemica.session.v2')"))>int(old_timestamp)
            print("PASS live TTL: timer and visibility do not interrupt score; stop clears database, settings and scene",flush=True)
            # A fresh recording must be possible immediately after expiry.
            page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
            page.locator("#file").set_input_files(sample_file)
            expect(page.locator("#captureDialog")).to_be_visible()
            page.locator("#save").click()
            expect(page.locator("#count")).to_have_text("1/6")
            # 'Finish' is a second stop route, and must also clear expired data.
            expect(page.locator("#save")).to_be_enabled()
            page.evaluate("window.__sessionClockOffset+=3600001")
            page.locator("#finish").click()
            expect(page.locator("#dock")).to_be_hidden()
            expect(page.locator("#app")).not_to_have_class("entered")
            expect(page.locator("#count")).to_have_text("0/6")
            print("PASS new session after expiry, explicit finish clears expired traces",flush=True)
            # Settings-only sessions expire too, even with no saved sounds.
            page.locator(".brand").click()
            expect(page.locator("#dock")).to_be_visible()
            if page.locator("#playAll").get_attribute("aria-pressed") == "true":
                page.locator("#playAll").click()
            expect(page.locator("#playAll")).to_have_attribute("aria-pressed","false")
            page.locator("#tempo").fill("88")
            assert page.evaluate("localStorage.getItem('proxemica.live.v1')!==null")
            page.evaluate("window.__sessionClockOffset+=3600001; document.dispatchEvent(new Event('visibilitychange'))")
            page.wait_for_function("()=>localStorage.getItem('proxemica.live.v1')===null")
            expect(page.locator("#count")).to_have_text("0/6")
            print("PASS expired settings-only session is cleared without a recording",flush=True)
            assert not errors,errors
            assert not shader_errors,shader_errors
            print("PASS reload, expiration, no stale records, no runtime errors",flush=True)
        finally:
            ctx.close()
            browser.close()

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    (root/"proxemica").symlink_to(ROOT/"dist",target_is_directory=True)
    file=root/"test.wav"
    audio_fixture(file)
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=temp))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        run(f"http://127.0.0.1:{server.server_port}/proxemica/",file)
    finally:
        server.shutdown()
