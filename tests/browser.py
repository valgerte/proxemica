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
        page.on("pageerror", lambda error: (errors.append(str(error)), print("PAGE ERROR:", error, flush=True)))
        page.on("console", lambda message: print("CONSOLE", message.type, message.text, flush=True)
                if message.type in ("error", "warning") else None)
        page.on("dialog", lambda dialog: dialog.accept())
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=90000)
            expect(page.locator("#enter")).to_be_enabled()
            expect(page.locator("#webglFallback")).to_be_hidden()
            page.locator("#enter").click()
            page.keyboard.press("d")
            expect(page.locator("#debugPanel")).to_be_visible()
            expect(page.locator("#debug-status")).to_contain_text("воспроизведение")
            expect(page.locator("#debug-phase")).to_have_text("присутствие")
            page.wait_for_function("() => Number(document.querySelector('meter[data-channel=master]')?.value) > -70")
            page.wait_for_function("() => ['keys','string','breath','mineral'].filter(id=>document.querySelector(`meter[data-channel=${id}]`)?.value > -70).length >= 2",timeout=25000)
            expect(page.locator("#stageNumber")).to_have_text("00")
            # One-shot Random without Auto.
            page.keyboard.press("r")
            expect(page.locator("#randomScore")).to_have_attribute("data-pending", "true")
            page.wait_for_function("() => !document.querySelector('#randomScore').hasAttribute('data-pending')", timeout=25000)
            expect(page.locator("#debug-variation")).not_to_have_text("0 · гармония 1")
            # Both transport buttons active: a new random profile on each sequence.
            page.keyboard.press("a")
            expect(page.locator("#autoScore")).to_have_attribute("aria-pressed", "true")
            page.keyboard.press("r")
            expect(page.locator("#randomScore")).to_have_attribute("aria-pressed", "true")
            expect(page.locator("#debug-status")).to_contain_text("рандом автоматический")
            previous = int(page.locator("#debug-variation").inner_text().split("·")[0].strip())
            page.wait_for_function("""previous => Number(document.querySelector('#debug-variation')?.textContent.split('·')[0]) >= previous + 2""", arg=previous, timeout=35000)
            print("PASS browser: two consecutive automatic Random variations without interaction", flush=True)
            expect(page.locator("#debug-mod")).to_contain_text("sample & hold")
            page.locator("#view").click()
            page.wait_for_function("() => { const s=document.querySelector('#debug-distance')?.textContent || ''; return s.includes('снаружи') && Number(s.split('·')[1])>0.85; }")
            expect(page.locator("#stageNumber")).to_have_text("00")
            page.wait_for_function("() => ['приближение', 'сближение', 'отдаление'].includes(document.querySelector('#debug-phase')?.textContent)",timeout=35000)
            print("PASS browser: WebGL, audible RMS, live form, Auto, Random, distance without construction", flush=True)
            page.keyboard.press("d")
            expect(page.locator("#debugPanel")).to_be_hidden()

            # Course criterion: a performer can edit active sequences instead of
            # merely selecting random presets. Manual rows are boundary-quantised.
            page.locator("#openPerformance").click()
            expect(page.locator("#performancePanel")).to_be_visible()
            row=page.locator('.live-row[data-track=keys]')
            step=row.locator('button[data-step="1"]')
            expect(step).to_have_attribute("aria-pressed","false")
            step.click()
            expect(step).to_have_attribute("aria-pressed","true")
            expect(row).to_have_attribute("data-mode","manual")
            page.wait_for_function("""() => {
                const row=document.querySelector('.live-row[data-track=keys]');
                return row?.dataset.pending === 'false' && row.dataset.sounding.split(',').includes('1');
            }""",timeout=35000)
            sounding=row.get_attribute("data-sounding")
            previous = int(page.locator("#live-sequence").get_attribute("data-variation"))
            page.wait_for_function("previous => Number(document.querySelector('#live-sequence')?.dataset.variation) > previous", arg=previous, timeout=35000)
            expect(row).to_have_attribute("data-sounding",sounding)
            page.get_by_role("button",name="звук",exact=True).click()
            expect(page.get_by_role("checkbox",name="Sample & Hold · смена ритма каждые 2 секвенции")).to_be_disabled()
            page.keyboard.press("r")
            expect(page.locator("#randomScore")).to_have_attribute("aria-pressed","false")
            assert page.locator("#live-expression").evaluate("(e) => getComputedStyle(e).gridTemplateColumns.split(' ').length === 2")
            hold = page.get_by_role("checkbox",name="Sample & Hold · смена ритма каждые 2 секвенции")
            expect(hold).not_to_be_checked()
            hold.check()
            expect(hold).to_be_checked()
            hold.uncheck()
            expect(hold).not_to_be_checked()
            page.get_by_role("slider",name="Плотность",exact=True).fill("0.8")
            page.get_by_role("slider",name="LFO панорамы").fill("0")
            page.get_by_role("slider",name="Уровень: клавиши").fill("-12")
            # Exercise actual audio mute by physical keyboard, not only CSS.
            page.get_by_role("button",name="мьют: струна").focus()
            page.keyboard.press("1")
            expect(page.get_by_role("button",name="мьют: клавиши")).to_have_attribute("aria-pressed","true")
            page.keyboard.press("d")
            expect(page.locator("#performancePanel")).to_be_hidden()
            expect(page.locator("button[aria-label='выключить канал клавиши']")).to_have_attribute("aria-pressed","true")
            page.wait_for_function("() => document.querySelector('meter[data-channel=keys]')?.value < -70")
            page.wait_for_function("() => document.querySelector('meter[data-channel=mineral]')?.value > -70", timeout=25000)
            page.wait_for_function("() => document.querySelector('#debug-depths')?.textContent === '0.00 / 1.00'",timeout=35000)
            page.keyboard.press("1")
            expect(page.locator("button[aria-label='выключить канал клавиши']")).to_have_attribute("aria-pressed","false")
            page.keyboard.press("d")
            expect(page.locator("#stageNumber")).to_have_text("00")
            print("PASS browser: editable 16-step sequencer, quantised commit, Random retains manual rows, independent modulation and keyboard mute", flush=True)

            for n in range(1,10):
                page.locator("#file").set_input_files(str(sample_file))
                expect(page.locator("#captureDialog")).to_be_visible()
                page.locator("#label").fill(f"test {n}")
                page.locator("#save").click()
                expect(page.locator("#captureDialog")).to_be_hidden()
                expect(page.locator("#stageNumber")).to_have_text(f"{n:02}")
                expect(page.locator("#count")).to_have_text(f"{n:02}")
                expect(page.locator("#save")).to_be_enabled()
                page.locator("#closeEditor").click()
            page.locator("#record").click()
            expect(page.locator("#record")).to_have_class("primary recording")
            page.wait_for_timeout(800)
            page.locator("#record").click()
            expect(page.locator("#captureDialog")).to_be_visible(timeout=30000)
            page.locator("#label").fill("fake microphone")
            page.locator("#save").click()
            expect(page.locator("#captureDialog")).to_be_hidden()
            expect(page.locator("#save")).to_be_enabled()
            expect(page.locator("#count")).to_have_text("10")
            expect(page.locator("#stageNumber")).to_have_text("09")
            page.locator("#closeEditor").click()
            page.keyboard.press("d")
            expect(page.locator("#debug-parts")).to_have_text("10 / 9")
            page.wait_for_function("() => { const text=document.querySelector('#debug-events')?.textContent||''; return /записи [1-9]/.test(text); }", timeout=30000)
            page.wait_for_function("() => document.querySelector('meter[data-channel=samples]')?.value > -70",timeout=30000)
            # Mute works independently of ongoing modulation.
            page.locator("button[aria-label='выключить канал записи']").click()
            expect(page.locator("button[aria-label='выключить канал записи']")).to_have_attribute("aria-pressed","true")
            page.wait_for_function("() => document.querySelector('meter[data-channel=samples]')?.value < -70")
            page.locator("button[aria-label='выключить канал записи']").click()
            page.keyboard.press("d")
            print("PASS browser: 9 parts, 10 independent takes, fake microphone, quantized sample events, mixer mute", flush=True)

            page.locator("#openLibrary").click()
            expect(page.locator("#samples .sample")).to_have_count(10)
            preview = page.locator("button[aria-label='Воспроизвести или остановить test 1']")
            preview.click()
            expect(preview).to_have_text("Ⅱ")
            page.locator("#stopAll").click()
            expect(preview).to_have_text("▷")
            for _ in range(3):
                page.locator("#playAll").click()
                expect(page.locator("#playAll")).to_have_attribute("aria-pressed","true")
                page.wait_for_timeout(500)
                page.locator("#stopAll").click()
                expect(page.locator("#playAll")).to_have_attribute("aria-pressed","false")
            page.keyboard.press("d")
            expect(page.locator("#debug-status")).to_contain_text("остановлено")
            page.wait_for_function("() => document.querySelector('meter[data-channel=master]')?.value < -70",timeout=20000)
            page.keyboard.press("d")
            page.locator("button.name").filter(has_text="test 1").click()
            slider=page.get_by_role("slider",name="Панорама")
            slider.fill("0.4")
            slider.dispatch_event("change")
            page.wait_for_function("""async () => {
                const db = await new Promise((resolve,reject) => {const r=indexedDB.open('proxemica',1); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);});
                try {
                    const records = await new Promise((resolve,reject) => {const r=db.transaction('samples').objectStore('samples').getAll(); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);});
                    return records.length === 10 && records.find(s=>s.label==='test 1')?.controls.pan === 0.4;
                } finally { db.close(); }
            }""")
            print("PASS browser: audition, stop/restart, mixer decay and committed IndexedDB settings", flush=True)
            page.reload(wait_until="domcontentloaded", timeout=90000)
            expect(page.locator("#enter")).to_be_enabled(timeout=90000)
            expect(page.locator("#count")).to_have_text("10",timeout=60000)
            page.locator("#enter").click()
            expect(page.locator("#stageNumber")).to_have_text("09")
            page.locator("#openLibrary").click()
            expect(page.locator("#samples .sample")).to_have_count(10)
            page.locator("button.name").filter(has_text="test 1").click()
            expect(page.get_by_role("slider",name="Панорама")).to_have_value("0.4")
            page.locator("#closeEditor").click()
            page.locator("button[aria-label='Удалить test 2']").click()
            expect(page.locator("#count")).to_have_text("09")
            expect(page.locator("#stageNumber")).to_have_text("08")
            page.locator("#stopAll").click()
            page.keyboard.press("s")
            expect(page.locator("#performancePanel")).to_be_visible()
            expect(page.locator('.live-row[data-track=keys] button[data-step="1"]')).to_have_attribute("aria-pressed","true")
            page.get_by_role("button",name="звук",exact=True).click()
            expect(page.get_by_role("slider",name="Плотность",exact=True)).to_have_value("0.8")
            expect(page.get_by_role("slider",name="LFO панорамы")).to_have_value("0")
            expect(page.get_by_role("slider",name="Уровень: клавиши")).to_have_value("-12")
            page.get_by_role("button",name="сбросить настройки исполнения").click()
            expect(page.get_by_role("slider",name="Плотность",exact=True)).to_have_value("0.5")
            expect(page.get_by_role("slider",name="LFO панорамы")).to_have_value("1")
            page.set_viewport_size({"width":390,"height":844})
            assert page.locator("#live-expression").evaluate("(e) => getComputedStyle(e).gridTemplateColumns.split(' ').length === 1")
            page.get_by_role("button",name="секвенсор",exact=True).click()
            expect(page.locator('.live-row[data-track=keys]')).to_have_attribute("data-mode","generator")
            panel=page.locator("#performancePanel")
            bounds=panel.bounding_box()
            assert bounds and bounds["x"]>=0 and bounds["x"]+bounds["width"]<=391
            assert panel.evaluate("(e) => e.scrollWidth <= e.clientWidth + 1")
            page.keyboard.press("Escape")
            expect(panel).to_be_hidden()
            print("PASS browser: live controls persist on reload, reset, mobile sequencer without horizontal overflow", flush=True)
            # Mobile: the normal interface and debug dialog stay in the viewport.
            page.set_viewport_size({"width":390,"height":844})
            page.keyboard.press("d")
            expect(page.locator("#debugPanel")).to_be_visible()
            bounds=page.locator("#debugPanel").bounding_box()
            assert bounds and bounds["x"]>=0 and bounds["x"]+bounds["width"]<=391
            assert not errors, errors
            print("PASS browser: independent audition, stop/restart, persistence, control restoration, isolated deletion and mobile layout", flush=True)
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
