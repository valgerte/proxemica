import Choice from "./Choice.jsx";
import { PRESETS } from "./App.jsx";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import SampleList from "./SampleList.jsx";
import QuickEffects from "./QuickEffects.jsx";
import SequenceControls from "./SequenceControls.jsx";
import TraceControls from "./TraceControls.jsx";
import { defaultLiveSettings, loadLiveSettings, saveLiveSettings, normalizeLiveSettings, togglePatternStep, TRACK_IDS } from "./live-settings.js";
import { generateProfile } from "./performance.js";
import { presetSettings, stateFor, shapeProfile } from "./themes.js";
import { World, PARTS } from "./scene.js";
import { SoundEngine } from "./audio.js";
import { createComposition } from "./composition.js";
import { createCapture } from "./capture.js";
import { randomizeTrace, assignPart, restoreSamples, normalizeSequence, defaults } from "./sample-data.js";
import * as db from "./store.js";
import { MAX_TRACES, createSession, expiryAction } from "./session.js";

const $ = (id) => document.getElementById(id);
let samples = [];
let selected = null;
let pending = null;
let previewURL = null;
let previewEpoch = 0;
let importing = false;
let saving = false;
let entered = false;
let exterior = false;
let composition;
let starting = false;
let playbackRequest = 0;
let globalAuto = false, globalPending = false;
let scope = "global";
let expiring = false;
let session;
try { session = createSession(window.localStorage); } catch { session = createSession({getItem:()=>null,setItem:()=>{},removeItem:()=>{},length:0}); }
const deleting = new Set();
const channelMutes = Object.fromEntries(TRACK_IDS.map((id) => [id, false]));
let liveSettings;
try { liveSettings = loadLiveSettings(window.localStorage); }
catch { liveSettings = defaultLiveSettings(); }
const generatedFallback = generateProfile(0, 0, 0.35, false);

let engine;
const themeRoot = createRoot($("themeChoice"));
const sampleRoot = createRoot($("samples"));
const sequenceRoot = createRoot($("sequenceControls"));
const traceRoot = createRoot($("traceControls"));
let world;
let hoveredTrace = null, recordingState = "idle";
let lastFrame = null;
let leaving = false, booted = false, introTimer = 0;
const effectsRoot = createRoot($("effects"));
const notify = (text) => {
  $("notice").textContent = text;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => ($("notice").textContent = ""), text.length>50 ? 5000 : 2100);
};
function initWorld(activate = true) {
  if(world) { if(activate)world.enter(); return; }
  try {
    world = new World($("world"), (part) => {
      const sample = samples.find(item => item.part === part);
      if(sample) { toggleTrace(sample); select(sample); }
    }, (part) => { hoveredTrace = part; renderSamples(); });
    if(activate)world.enter();
  } catch (error) {
    $("webglFallback").hidden = false;
    console.warn("WebGL unavailable", error.message);
  }
}

const occupiedParts = () => [...new Set(samples.map((sample) => sample.part))];

function syncScene() {
  const parts = occupiedParts();
  // This is the only path to architectural change. Musical time never calls it.
  world?.setParts(parts);
  world?.setSelection(selected?.part, samples.filter(s=>s.enabled!==false).map(s=>s.part));
  $("stageNumber").textContent = String(parts.length).padStart(2, "0");
  $("stageTitle").textContent = samples.length ? PARTS[samples.at(-1).part].toLowerCase() : "тишина";
  composition?.setContext({ parts: parts.length, exterior });
  $("view").textContent = exterior ? "приблизиться" : "отдалиться";
}

function syncTransport() {
  const running = Boolean(composition);
  $("playAll").setAttribute("aria-pressed", String(running));
  $("playAll").setAttribute("aria-label", running ? "Остановить" : "Воспроизвести");
  $("playAll").disabled = starting;
  const local = scope === "local" && selected;
  $("randomScore").toggleAttribute("data-pending", !local && globalPending);
  $("autoScore").setAttribute("aria-pressed", String(local ? selected.auto : globalAuto));
  $("masterScope").setAttribute("aria-pressed",String(!local));
  $("localScope").setAttribute("aria-pressed",String(Boolean(local)));
  $("localScope").disabled = !samples.length;
  const target = selected ?? samples.at(-1);
  $("localScope").textContent = target ? "след 0"+(target.part+1) : "след";
  renderEffects();
  renderTraceControls(); renderSequence();
}
async function clearSession(manual=false) {
  if (expiring) return false;
  expiring = true;
  try {
    capture.cancel(); clearPreview(); stopScore(false);
    await db.clear();
    for (const sample of samples) engine?.delete(sample.id);
    samples = []; selected = null; scope = "global"; exterior = false;
    globalAuto = globalPending = false;
    session.clear(); liveSettings = defaultLiveSettings();
    for (const id of TRACK_IDS) channelMutes[id] = false;
    engine?.setMaster(liveSettings.master);
    world?.wide(false);
    syncScene(); syncTransport(); render();
    session.restart();
    notify(manual?"следы очищены":"сессия истекла. следы очищены");
    return true;
  } catch (error) { notify("Не удалось очистить локальное хранилище."); console.error(error); return false; }
  finally { expiring = false; render(); }
}
async function checkSession() {
  if (expiring) return false;
  const action = expiryAction(session.expired, {
    playing: Boolean(composition),
    busy: starting || saving || importing || leaving || capture.state !== "idle" || Boolean(pending) || deleting.size > 0,
  });
  if (action === "keep") return true;
  if (action === "defer") return false;
  return clearSession();
}
function touch() {
  // A stale session cannot be renewed by a late click or a background process.
  if (!expiring) session.touch();
}
function toggleTrace(sample) {
  touch(); sample.enabled = sample.enabled === false;
  engine.setTraceEnabled(sample.id, sample.enabled);
  if(sample.enabled)composition?.reenterTrace(sample.id);
  else composition?.cancelTrace(sample.id);
  persist(sample); render();
  notify(sample.label+(sample.enabled?(composition?": включится на ближайшем шаге":": включён") : ": выключен"));
}
async function play() {
  if (composition || starting || expiring || leaving) return;
  if (session.expired && !(await checkSession())) return;
  if (composition || starting || expiring || leaving || !entered) return;
  const request = ++playbackRequest;
  starting = true;
  syncTransport();
  try {
    engine ??= new SoundEngine();
    await engine.ready();
    if (request !== playbackRequest) return;
    engine.setSamplesTrim(liveSettings.trims.samples);
    engine.beginScore();
    engine.setMaster(liveSettings.master);
    composition = createComposition(engine.input, {
      auto: globalAuto, randomPending: globalPending, exterior, parts: occupiedParts().length, live: liveSettings,
      getSamples: () => samples.filter((sample) => !deleting.has(sample.id) && sample.enabled !== false && engine.has(sample.id)),
      onVariation: () => { globalPending = false; syncTransport(); },
      onSampleStep: (event, frame, time) => engine.playAt(event, frame, time),
      onSampleModulation: (frame, time) => engine.modulate(frame, time),
    });
    for (const [id, value] of Object.entries(channelMutes)) {
      if (id === "samples") engine.muteSamples(value);
      else composition.mute(id, value);
    }
    // A slow or unreadable local recording must not hold up the instrument.
    Promise.allSettled(samples.map((sample) => engine.add(sample))).then((results) => {
      if (request === playbackRequest && results.some((result) => result.status === "rejected"))
        notify("некоторые записи не удалось прочитать. музыка остаётся доступна");
    });
  } catch (error) {
    if (request !== playbackRequest) return;
    engine?.stop();
    composition?.stop();
    composition = undefined;
    console.error("audio start failed", error);
    notify("не удалось включить звук. нажми воспроизведение, чтобы попробовать снова");
  } finally {
    if (request === playbackRequest) {
      starting = false;
      syncTransport();
      render();
    }
  }
}

function stopScore(check = true) {
  playbackRequest++;
  starting = false;
  composition?.stop();
  composition = undefined;
  engine?.stop();
  lastFrame=null;world?.setSignal(null);renderBeat(null);
  syncTransport();
  renderSequence();
  if (check) void checkSession();
}

function enterInstrument(gesture=false) {
  if (!booted || entered || expiring || leaving) return;
  clearTimeout(introTimer);
  try { engine ??= new SoundEngine(); } catch(error) {
    notify("аудиодвижок недоступен"); console.error(error);
  }
  entered = true;
  if(gesture)touch();
  $("app").classList.add("entered");
  document.querySelector(".brand").setAttribute("aria-label","проксемика: завершить исполнение");
  $("dock").classList.remove("hidden"); $("topTools").classList.remove("hidden");
  initWorld(); syncScene(); render();
  // Visual loading never depends on microphone permission or audio autoplay.
  // Only resume a suspended AudioContext from the ordinary play gesture.
  if(engine&&(gesture||engine.canAutoplay())) void play();
}
document.querySelector(".brand").onclick = event => {
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(entered){$("finish").click();}else enterInstrument(true);
};
function changeTrace(variation) {
  if(scope !== "local" || !selected) return false;
  if(variation) {
    const next = randomizeTrace(selected);
    next.sequence.step %= liveSettings.length;
    selected.controls = {...next.controls,pitchOn:true};
    selected.sequence = next.sequence;
  } else selected.auto = !selected.auto;
  engine.update(selected);
  persist(selected);
  render();
  return true;
}
function queueRandom() {
  if(changeTrace(true)) return;
  globalPending = true; composition?.randomize();
  notify(composition ? "вариация всей музыки со следующего цикла" : "вариация всей музыки при запуске");
  syncTransport();
}
function toggleAuto() {
  if(changeTrace(false)) return;
  globalAuto = !globalAuto; composition?.setAuto(globalAuto);
  notify(globalAuto?"авто: вся музыка развивается сама":"авто выключено");
  syncTransport();
}
$("randomScore").onclick = queueRandom;
$("autoScore").onclick = toggleAuto;
$("playAll").onclick = () => composition ? stopScore() : play();
$("masterScope").onclick = () => { scope="global"; render(); };
$("localScope").onclick = () => { if(samples.length) select(selected ?? samples.at(-1)); };
$("emptyAll").onclick = () => {
  if(samples.length) { $("clearDialog").returnValue=""; $("clearDialog").showModal(); }
};
$("clearDialog").onclose=()=>{
  if($("clearDialog").returnValue==="clear") void clearSession(true);
};
$("resetScope").onclick = () => {
  if (scope === "local" && selected) {
    selected.controls = defaults(); selected.sequence = normalizeSequence(); selected.auto = false;
    engine.update(selected); persist(selected); select(selected);
  } else if (scope === "global") {
    globalAuto = globalPending = false; composition?.setAuto(false); composition?.resetVariation();
    resetLiveSettings();
  }
  syncTransport();
};
function setWide(value) {
  exterior = value; world?.wide(value); composition?.setContext({ exterior });
  $("view").textContent = exterior ? "приблизиться" : "отдалиться";
}
$("view").onclick = () => setWide(!exterior);
$("finish").onclick = async () => {
  if(!entered||leaving)return;
  leaving=true; stopScore(false);capture.cancel();clearPreview();
  world?.leave();
  $("dock").classList.add("hidden");$("topTools").classList.add("hidden");
  await new Promise(resolve=>setTimeout(resolve,matchMedia("(prefers-reduced-motion: reduce)").matches?30:2200));
  entered=false;leaving=false;exterior=false;world?.wide(false);
  $("app").classList.remove("entered");document.querySelector(".brand").setAttribute("aria-label","проксемика: начать исполнение");
  void checkSession();
};
function setChannelMute(id, value) {
  if (!TRACK_IDS.includes(id)) return;
  channelMutes[id] = Boolean(value);
  if (id === "samples") engine.muteSamples(value);
  else composition?.mute(id, value);
  renderVoiceControls();
  renderSequence();
}
function renderVoiceControls(){
  const snapshot=composition?.snapshot();
  for(const button of document.querySelectorAll(".voice-button")){
    const id=button.dataset.voice,muted=channelMutes[id];
    button.setAttribute("aria-pressed",String(!muted));
    button.setAttribute("aria-label",(muted?"Включить":"Выключить")+" голос: "+button.querySelector("span").textContent);
    const db=muted?-60:Math.max(-60,snapshot?.levels[id]??-60);
    button.querySelector("meter").value=db;
    button.dataset.sounding=String(!muted&&db>-45);
    button.dataset.events=String(snapshot?.frame?.events?.[id]??0);
    $("dock").dataset.appliedPreset=snapshot?.frame?.appliedPreset??"";
  }
}
for(const button of document.querySelectorAll(".voice-button"))button.onclick=()=>setChannelMute(button.dataset.voice,!channelMutes[button.dataset.voice]);

function setLiveSettings(next) {
  liveSettings = normalizeLiveSettings(next);
  composition?.setLiveSettings(liveSettings);
  engine.setSamplesTrim(liveSettings.trims.samples);
  engine.setMaster(liveSettings.master);
  try { saveLiveSettings(window.localStorage, liveSettings); } catch { /* session controls still work */ }
  syncTopControls(); renderEffects(); renderSequence(); renderTraceControls();
}
function resetLiveSettings() {
  setLiveSettings(defaultLiveSettings());
  for (const id of TRACK_IDS) setChannelMute(id, false);
}
function setSetting(id,value) {
  setLiveSettings(id==="preset"?presetSettings(liveSettings,value):{...liveSettings,[id]:value});
}
function syncTopControls(){
  themeRoot.render(createElement(Choice,{id:"theme",label:"звучание",hint:true,value:liveSettings.preset,options:PRESETS,onChange:id=>setSetting("preset",id)}));
  $("themeHint").textContent=stateFor(liveSettings.preset).hint;$("tempo").value=liveSettings.bpm;$("tempoValue").value=liveSettings.bpm+" уд/мин";
}

$("tempo").oninput=()=>setSetting("bpm",Number($("tempo").value));
function renderEffects(){
  const local=scope==="local";
  const controls=local?(selected?.controls??defaults()):liveSettings.master;
  effectsRoot.render(createElement(QuickEffects,{controls,local,disabled:local&&!selected,onChange:(key,value)=>{
    if(local&&selected){
      selected.controls[key]=value;engine.update(selected);persist(selected);
      renderEffects();
    } else if(!local)setLiveSettings({...liveSettings,master:{...liveSettings.master,[key]:value}});
  }}));
}
function renderSequence() {
  const frame = composition?.snapshot().frame ?? null;
  const trace = scope === "local" ? selected : null;
  sequenceRoot.render(createElement(SequenceControls,{
    settings:liveSettings, frame, fallback:shapeProfile(generatedFallback,liveSettings.preset,liveSettings.length),
    trace, playing:Boolean(composition),
    onLength:value=>setSetting("length",value),
    onStep:(id,step,base)=>setLiveSettings({...liveSettings,patterns:{...liveSettings.patterns,[id]:togglePatternStep(liveSettings.patterns[id],base,step)}}),
    onReset:id=>setLiveSettings({...liveSettings,patterns:{...liveSettings.patterns,[id]:null}}),
    onTraceStep:step=>{if(trace){trace.sequence.step=step;persist(trace);renderSequence();}}
  }));
}
function renderTraceControls() {
  const trace=scope==="local"?selected:null;
   $("extras").hidden=!trace;
  traceRoot.render(trace?createElement(TraceControls,{trace,
    onControl:(key,value)=>{trace.controls[key]=value;if(key==="pitch")trace.controls.pitchOn=true;engine.update(trace);persist(trace);renderTraceControls();renderEffects();},

  }):null);
}

window.addEventListener("keydown", (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !entered) return;
  if (document.querySelector("dialog[open]") || (event.target instanceof HTMLElement &&
    event.target.closest("input, textarea, select, .choice, [contenteditable]"))) return;
  if (event.code === "Space") { event.preventDefault(); $("playAll").click(); }
  if (event.code === "KeyR") { event.preventDefault(); $("record").click(); }
  if (event.code === "KeyV") { event.preventDefault(); queueRandom(); }
  if (event.code === "KeyA") { event.preventDefault(); toggleAuto(); }
  if (/^Digit[1-6]$/.test(event.code)) {
    event.preventDefault();
    const trace = samples.find(sample => sample.part === Number(event.code.at(-1)) - 1);
    if (trace) toggleTrace(trace);
  }
  if (event.code === "Escape") { event.preventDefault(); setWide(true); }
  if (event.code !== "Escape") touch();
});

function isTraceSounding(sample) {
  return Boolean(composition&&!engine?.muted&&!channelMutes.samples&&sample.enabled!==false&&lastFrame?.plan?.some(e=>e.id===sample.id&&lastFrame.step>=e.step&&(lastFrame.step-e.step)*60/liveSettings.bpm/2<e.seconds));
}
function renderSamples() {
  sampleRoot.render(createElement(SampleList,{
    samples,selectedId:scope==="local"?selected?.id:null,hovered:hoveredTrace,recording:recordingState==="recording",
    isPlaying:id=>samples.find(s=>s.id===id)?.enabled!==false,
    getLevel:id=>engine?.traceLevel(id)??-90,
    isSounding:isTraceSounding,
    onDelete:sample=>void deleteSample(sample),onSelect:sample=>select(sample),onToggle:toggleTrace,
    onHover:part=>{hoveredTrace=part;world?.setHover(part);renderSamples();}
  }));
}
function render() {
  $("count").textContent=samples.length+"/6";
  captureUI(capture.state);
  syncTopControls();syncTransport();renderSamples();renderVoiceControls();renderSequence();
  world?.setSelection(selected?.part,samples.filter(s=>s.enabled!==false).map(s=>s.part));
}

async function deleteSample(sample) {
  if (deleting.has(sample.id)) return;
  deleting.add(sample.id);
  try {
    await db.remove(sample.id);
    composition?.cancelTrace(sample.id);
    engine.delete(sample.id);
    samples = samples.filter((item) => item.id !== sample.id);
    syncScene();
    if (selected?.id === sample.id) {
      selected = null; scope = "global";
    }
    render();
  } catch {
    notify("не удалось удалить запись");
  } finally { deleting.delete(sample.id); }
}

function persist(sample) {
  if (!expiring && !deleting.has(sample.id) && samples.includes(sample))
    db.update(sample).catch(() => notify("не удалось сохранить настройку"));
}
function select(sample) {
  if(deleting.has(sample.id)||!samples.includes(sample))return;
  selected=sample;scope="local";render();
}

async function preview(blob) {
  if (!blob.size) throw new Error("empty file");
  const request = ++previewEpoch;
  const buffer = await engine.decode(blob);
  if (request !== previewEpoch) return;
  if (!(buffer.duration > 0)) throw new Error("empty audio");
  pending = { blob, duration: buffer.duration, buffer };
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = URL.createObjectURL(blob);
  $("preview").src = previewURL;
  if (!$("captureDialog").open) $("captureDialog").showModal();
}

function captureUI(state, seconds = 0) {
  recordingState=state;renderSamples();
  $("record").classList.toggle("recording", state === "recording");
  $("record").disabled = importing || expiring || samples.length >= MAX_TRACES || state === "permission" || state === "processing";
  $("emptyAll").disabled = !samples.length || saving || importing || expiring || state !== "idle";
  $("import").disabled = importing || expiring || samples.length >= MAX_TRACES || state !== "idle";
  $("record").querySelector("span").textContent =
    state === "recording" ? "завершить запись · " + seconds + " с" :
    state === "permission" ? "доступ к микрофону…" :
    state === "processing" ? "обработка…" : samples.length >= MAX_TRACES ? "все следы собраны" : "принести звук";
}

const capture = createCapture({
  getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
  Recorder: globalThis.MediaRecorder,
  getMuted: () => engine.muted,
  setMuted: (value) => engine.setMuted(value),
  onState: captureUI,
  onBlob: (blob) => preview(blob),
  onError: (error) => {
    console.warn("recording:", error.message);
    notify("не удалось записать звук. проверь доступ к микрофону или импортируй аудиофайл");
  },
});
$("record").onclick = async () => {
  if (importing || pending || expiring || samples.length >= MAX_TRACES) return;
  if (capture.state === "idle" && session.expired) {
    if (composition) return notify("сессия истекла. останови исполнение для новой записи");
    if (!(await checkSession()) || !entered || leaving) return;
  }
  if (capture.state === "recording") capture.stop();
  else if (capture.state === "idle") { engine.cancelPreview(); capture.start(); }
};
$("import").onclick = () => {
  if (!importing && !expiring && samples.length < MAX_TRACES && capture.state === "idle" && !pending) $("file").click();
};
$("file").onchange = async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file || importing || expiring || samples.length >= MAX_TRACES || capture.state !== "idle" || pending) return;
  if (session.expired) {
    if (composition) return notify("сессия истекла. останови исполнение для новой записи");
    if (!(await checkSession()) || !entered || leaving) return;
  }
  importing = true;
  captureUI(capture.state);
  try {
    if (file.size > 50 * 1024 * 1024) throw new Error("Файл больше 50 МБ");
    await preview(file);
  } catch (error) {
    notify(error.message === "Файл больше 50 МБ" ? error.message : "этот аудиофайл не удалось прочитать");
  } finally {
    importing = false;
    captureUI(capture.state);
  }
};
function clearPreview() {
  previewEpoch++;
  if ($("preview").hasAttribute("src")) {
    $("preview").pause();
    $("preview").removeAttribute("src");
    $("preview").load();
  }
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = null;
  pending = null;
  $("captureDialog").close();
}
function discardPreview() {
  if (!saving) { clearPreview(); void checkSession(); }
}
$("discard").onclick = discardPreview;
$("captureDialog").addEventListener("cancel", (event) => {
  event.preventDefault();
  discardPreview();
});
$("save").onclick = async () => {
  if (!pending || saving || expiring || samples.length >= MAX_TRACES) return;
  if (session.expired) {
    clearPreview();
    if (composition) notify("сессия истекла. останови исполнение для новой записи");
    else void checkSession();
    return;
  }
  saving = true;
  $("save").disabled = $("discard").disabled = true;
  try {
    const { blob, duration, buffer } = pending;
    const part=assignPart(samples);
    const sample = {
      id: crypto.randomUUID(), timestamp: Date.now(),
      label: "След " + (part + 1),
      blob, duration, part, controls: db.defaults(), enabled: true, auto: false, sequence: normalizeSequence(),
    };
    await db.insert(sample, MAX_TRACES);
    samples.push(sample); touch();
    syncScene();
    clearPreview();
    render();
    select(sample);
    try {
      await engine.add(sample, buffer);
      composition?.reenterTrace(sample.id);
      notify(composition?"Звук сохранён · вступит на ближайшем шаге":"Звук сохранён");
    } catch (error) {
      console.warn("saved voice unavailable", error.message);
      notify("звук сохранён, но сейчас не воспроизводится");
    }
  } catch {
    notify("не удалось сохранить звук. проверь свободное место в браузере");
  } finally {
    saving = false;
    $("save").disabled = $("discard").disabled = false;
  }
};

try {
  if (session.expired) { await db.clear(); session.clear(); liveSettings = defaultLiveSettings(); session.restart(); }
  const records = await db.all();
  samples = restoreSamples(records);
  if (samples.length < records.length) { await db.clear(); for (const sample of samples) await db.put(sample); }

} catch {
  notify("локальное хранилище недоступно. разреши хранение данных для этого сайта");
} finally {
  initWorld(false);
  syncScene();
  render();
  booted=true;
  introTimer=setTimeout(()=>enterInstrument(),matchMedia("(prefers-reduced-motion: reduce)").matches?850:5450);
}
function renderBeat(frame){
  $("position").textContent=frame?"такт "+(Math.floor(frame.step/8)+1)+" · шаг "+(frame.step+1):"остановлено";
}
const sampleTimer=setInterval(renderSamples,600);
const debugTimer=setInterval(()=>{
  lastFrame=composition?.snapshot().frame??null;renderBeat(lastFrame);renderVoiceControls();renderSequence();renderSamples();
  world?.setSignal(composition?engine?.levels():null,samples.filter(isTraceSounding).map(s=>s.part));
},150);
const expiryTimer=setInterval(()=>{void checkSession();},15000);
document.addEventListener("visibilitychange",()=>{void checkSession();});
document.addEventListener("click",event=>{if(entered && event.isTrusted && event.target.closest("button") && !event.target.closest("#view")) touch();});
document.addEventListener("change",event=>{if(entered && event.isTrusted) touch();});
window.addEventListener("pagehide", (event) => {
  clearTimeout(introTimer);
  if (world) cancelAnimationFrame(world.frame);
  capture.cancel();
  if (event.persisted) {
    // BFCache retains this document: stop the instrument but keep reusable nodes.
    stopScore(false); clearPreview();
  } else {
    // The browser is destroying this document. Do not synchronously traverse
    // thousands of GPU resources or dispose granular clocks during navigation.
    // The document owns these resources; the browser reclaims them on teardown.
    clearInterval(sampleTimer); clearInterval(debugTimer); clearInterval(expiryTimer);
    engine?.closeForNavigation();
    if (previewURL) URL.revokeObjectURL(previewURL);
  }
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {void checkSession();if(!entered&&booted&&!leaving)introTimer=setTimeout(()=>enterInstrument(),850);}
  if (event.persisted && world) {
    world.clock.getDelta();
    world.animate();
  }
});
