import { createElement } from "react";
import { createRoot } from "react-dom/client";
import SampleList from "./SampleList.jsx";
import QuickEffects from "./QuickEffects.jsx";
import PerformancePanel from "./PerformancePanel.jsx";
import { defaultLiveSettings, loadLiveSettings, saveLiveSettings, normalizeLiveSettings, togglePatternStep, TRACK_IDS } from "./live-settings.js";
import { generateProfile } from "./performance.js";
import { presetSettings, stateFor } from "./themes.js";
import { World, PARTS } from "./scene.js";
import { SoundEngine } from "./audio.js";
import { createComposition } from "./composition.js";
import { createCapture } from "./capture.js";
import { assignPart, restoreSamples, normalizeSequence, randomizeTrace, defaults } from "./sample-data.js";
import * as db from "./store.js";
import { MAX_TRACES, createSession } from "./session.js";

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
let globalAuto = false, globalPending = false, repeat = false;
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
const sampleRoot = createRoot($("samples"));
const performanceRoot = createRoot($("performancePanel"));
let world;
let hoveredTrace = null, recordingState = "idle";
let lastFrame = null;
let leaving = false;
const effectsRoot = createRoot($("effects"));
const notify = (text) => {
  $("notice").textContent = text;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => ($("notice").textContent = ""), 6500);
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
  $("randomScore").toggleAttribute("data-pending", scope === "global" && globalPending);
  $("randomScore").disabled = scope === "local" && !selected;
  $("autoScore").disabled = scope === "local" && !selected;
  $("autoScore").setAttribute("aria-pressed", String(scope === "local" ? Boolean(selected?.auto) : globalAuto));
  $("scope").value = scope;
  $("scope").querySelector('option[value="local"]').disabled = !selected;
  $("resetScope").disabled = scope === "local" && !selected;
  $("openEditor").disabled = scope!=="local" || !selected;
  $("scope").querySelector('option[value="local"]').textContent=selected?'След '+String(selected.part+1).padStart(2,"0"):"След";
  renderEffects();
  $("repeat").setAttribute("aria-pressed", String(repeat));
}
async function clearSession() {
  if (expiring) return;
  expiring = true;
  try {
    capture.cancel(); clearPreview(); stopScore(false);
    await db.clear();
    for (const sample of samples) engine?.delete(sample.id);
    samples = []; selected = null; scope = "global"; exterior = false;
    globalAuto = globalPending = repeat = false;
    session.clear(); liveSettings = defaultLiveSettings();
    for (const id of TRACK_IDS) channelMutes[id] = false;
    engine?.setMaster(liveSettings.master);
    world?.wide(false);
    toggleEditor(false); togglePerformance(false);
    syncScene(); syncTransport(); render();
    notify("Сессия истекла. Следы очищены.");
  } catch (error) { notify("Не удалось очистить локальное хранилище."); console.error(error); }
  finally { expiring = false; render(); }
}
async function checkSession({ force = false } = {}) {
  if (!session.expired) return true;
  if (!force && (composition || starting || saving || capture.state !== "idle" || pending)) return false;
  await clearSession(); return false;
}
function touch() {
  if (!session.expired) session.touch();
  else if (!samples.length && !expiring) session.restart();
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
  if (composition || starting) return;
  const request = ++playbackRequest;
  starting = true;
  syncTransport();
  try {
    await engine.ready();
    if (request !== playbackRequest) return;
    engine.setSamplesTrim(liveSettings.trims.samples);
    engine.beginScore();
    engine.setMaster(liveSettings.master);
    composition = createComposition(engine.input, {
      auto: globalAuto, randomPending: globalPending, repeat, exterior, parts: occupiedParts().length, live: liveSettings,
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
    engine.stop();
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
  renderPerformance();
  if (check && samples.length) void checkSession();
}

$("enter").onclick = async () => {
  if (entered || expiring || leaving) return;
  $("enter").disabled = true;
  try {
    engine ??= new SoundEngine();
    await engine.ready();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(track => track.stop());
    if (session.expired) { await checkSession({force:true}); session.restart(); }
    else session.touch();
    entered = true; $("app").classList.add("entered");
    $("intro").classList.add("hidden"); $("dock").classList.remove("hidden"); $("topTools").classList.remove("hidden");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) await new Promise(resolve=>setTimeout(resolve,560));
    if(leaving||!entered)return;
    initWorld(); syncScene();
    await play();
  } catch { notify("Нужен доступ к микрофону. Нажми ещё раз, чтобы повторить."); }
  finally { $("enter").disabled = entered; }
};
function queueRandom() {
  if (scope === "local") {
    if (!selected) return;
    Object.assign(selected, randomizeTrace(selected)); engine.update(selected); persist(selected); select(selected, {open: !$("editor").classList.contains("hidden")});
    notify("Вариация выбранного следа");
  } else {
    globalPending = true; composition?.randomize();
    notify(composition ? "Вариация со следующего цикла" : "Вариация при запуске");
  }
  syncTransport(); renderPerformance();
}
function toggleAuto() {
  if (scope === "local") {
    if (!selected) return;
    selected.auto = !selected.auto; engine.update(selected); persist(selected);
  } else { globalAuto = !globalAuto; composition?.setAuto(globalAuto); }
  syncTransport(); renderPerformance();
}
$("randomScore").onclick = queueRandom;
$("autoScore").onclick = toggleAuto;
$("playAll").onclick = () => composition ? stopScore() : play();
$("scope").onchange = () => { scope = $("scope").value; if(scope==="global")toggleEditor(false); syncTransport(); };
$("repeat").onclick = () => { repeat = !repeat; composition?.setRepeat(repeat); syncTransport(); };
$("resetScope").onclick = () => {
  if (scope === "local" && selected) {
    selected.controls = defaults(); selected.sequence = normalizeSequence(); selected.auto = false;
    engine.update(selected); persist(selected); select(selected, {open: !$("editor").classList.contains("hidden")});
  } else if (scope === "global") {
    globalAuto = globalPending = repeat = false; composition?.setAuto(false); composition?.setRepeat(false); composition?.resetVariation();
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
  toggleEditor(false);togglePerformance(false);world?.leave();
  $("dock").classList.add("hidden");$("topTools").classList.add("hidden");
  await new Promise(resolve=>setTimeout(resolve,matchMedia("(prefers-reduced-motion: reduce)").matches?30:2200));
  entered=false;leaving=false;exterior=false;world?.wide(false);
  $("app").classList.remove("entered");$("intro").classList.remove("hidden");$("enter").disabled=false;
};
function setChannelMute(id, value) {
  if (!TRACK_IDS.includes(id)) return;
  channelMutes[id] = Boolean(value);
  if (id === "samples") engine.muteSamples(value);
  else composition?.mute(id, value);
  renderVoiceControls();
  renderPerformance();
}
function renderVoiceControls(){
  const snapshot=composition?.snapshot();
  for(const button of document.querySelectorAll(".voice-button")){
    const id=button.dataset.voice,muted=channelMutes[id];
    button.setAttribute("aria-pressed",String(!muted));
    button.setAttribute("aria-label",(muted?"Включить":"Выключить")+" голос: "+button.querySelector("span").textContent);
    button.querySelector(".voice-state").textContent=muted?"выкл":"вкл";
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
  syncTopControls(); renderEffects(); renderPerformance();
}
function resetLiveSettings() {
  setLiveSettings(defaultLiveSettings());
  for (const id of TRACK_IDS) setChannelMute(id, false);
}
function togglePerformance(force) {
  const panel=$("performancePanel");
  const next=force??panel.classList.contains("hidden");
  panel.classList.toggle("hidden",!next);
  $("openPerformance").setAttribute("aria-expanded",String(next));
  if(next){toggleEditor(false);renderPerformance();}
}
function toggleEditor(force) {
  const panel=$("editor"),next=Boolean(selected)&&(force??panel.classList.contains("hidden"));
  panel.classList.toggle("hidden",!next);$("openEditor").setAttribute("aria-expanded",String(next));
  if(next){togglePerformance(false);renderEditor(selected);}
}
function setSetting(id,value) {
  setLiveSettings(id==="preset"?presetSettings(liveSettings,value):{...liveSettings,[id]:value});
}
function syncTopControls(){
  $("theme").value=liveSettings.preset;$("themeHint").textContent=stateFor(liveSettings.preset).hint;$("tempo").value=liveSettings.bpm;$("tempoValue").value=liveSettings.bpm+" уд/мин";
}
$("theme").onchange=()=>setSetting("preset",$("theme").value);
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
function renderPerformance() {
  if ($("performancePanel").classList.contains("hidden")) return;
  const frame = composition?.snapshot().frame ?? null;
  performanceRoot.render(createElement(PerformancePanel, {
    settings: liveSettings, frame, generatedFallback, playing: Boolean(composition), metrics: engine.levels(),
    mutes: channelMutes, autoRandom: false, onClose: () => togglePerformance(false),
    onPatternStep: (id, step, base) => setLiveSettings({
      ...liveSettings, patterns: { ...liveSettings.patterns, [id]: togglePatternStep(liveSettings.patterns[id], base, step) },
    }),
    onPatternReset: (id) => setLiveSettings({
      ...liveSettings, patterns: { ...liveSettings.patterns, [id]: null },
    }),
    onSetting: setSetting,
    onDepth: (id, value) => setLiveSettings({ ...liveSettings, depths: { ...liveSettings.depths, [id]: value } }),
    onTrim: (id, value) => setLiveSettings({ ...liveSettings, trims: { ...liveSettings.trims, [id]: value } }),
    onMute: setChannelMute, onResetAll: resetLiveSettings,
  }));
}
$("openPerformance").onclick = () => togglePerformance();
$("openEditor").onclick=()=>{if(selected){scope="local";syncTransport();toggleEditor(true);}};
$("deleteSelected").onclick=()=>{if(selected)void deleteSample(selected);};

window.addEventListener("keydown", (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !entered) return;
  if (document.querySelector("dialog[open]") || (event.target instanceof HTMLElement &&
    event.target.closest("input, textarea, select, [contenteditable]"))) return;
  if (event.code === "Space") { event.preventDefault(); $("playAll").click(); }
  if (event.code === "KeyR") { event.preventDefault(); $("record").click(); }
  if (event.code === "KeyV") { event.preventDefault(); queueRandom(); }
  if (event.code === "KeyA") { event.preventDefault(); toggleAuto(); }
  if (event.code === "KeyS") { event.preventDefault(); togglePerformance(); }
  if (/^Digit[1-6]$/.test(event.code)) {
    event.preventDefault();
    const trace = samples.find(sample => sample.part === Number(event.code.at(-1)) - 1);
    if (trace) toggleTrace(trace);
  }
  if (event.code === "Escape") { event.preventDefault(); togglePerformance(false); toggleEditor(false); setWide(true); }
  if (event.code !== "Escape") touch();
});

function isTraceSounding(sample) {
  return Boolean(composition&&!engine?.muted&&!channelMutes.samples&&sample.enabled!==false&&lastFrame?.plan?.some(e=>e.id===sample.id&&lastFrame.step>=e.step&&(lastFrame.step-e.step)*60/liveSettings.bpm/2<e.seconds));
}
function renderSamples() {
  sampleRoot.render(createElement(SampleList,{
    samples,selectedId:selected?.id,hovered:hoveredTrace,recording:recordingState==="recording",
    isPlaying:id=>samples.find(s=>s.id===id)?.enabled!==false,
    getLevel:id=>engine?.traceLevel(id)??-90,
    isSounding:isTraceSounding,
    onSelect:sample=>select(sample),onToggle:toggleTrace,
    onHover:part=>{hoveredTrace=part;world?.setHover(part);renderSamples();}
  }));
}
function render() {
  $("count").textContent=samples.length+"/6";
  captureUI(capture.state);
  syncTopControls();syncTransport();renderSamples();renderVoiceControls();renderPerformance();
  world?.setSelection(selected?.part,samples.filter(s=>s.enabled!==false).map(s=>s.part));
}

async function deleteSample(sample) {
  if (deleting.has(sample.id)) return;
  deleting.add(sample.id);
  try {
    await db.remove(sample.id);
    engine.delete(sample.id);
    samples = samples.filter((item) => item.id !== sample.id);
    syncScene();
    if (selected?.id === sample.id) {
      selected = null; scope = "global";
      toggleEditor(false);
    }
    render();
  } catch {
    notify("не удалось удалить запись");
  } finally { deleting.delete(sample.id); }
}

const params = [
  ["volume", "Громкость", -36, 0, 1, "дБ"],
  ["rate", "Скорость", 0.25, 2, 0.05, "×"],
  ["fade", "Затухание", 0.01, 2, 0.01, "с"],
  ["pitch", "Высота", -12, 12, 1, "полутонов"],
  ["offset", "Начало фрагмента", 0, 0.8, 0.05, ""],
];
function persist(sample) {
  if (!expiring && !deleting.has(sample.id) && samples.includes(sample))
    db.update(sample).catch(() => notify("не удалось сохранить настройку"));
}
function select(sample,{open=false}={}) {
  if(deleting.has(sample.id)||!samples.includes(sample))return;
  selected=sample;scope="local";syncTransport();
  if(open||!$("editor").classList.contains("hidden"))toggleEditor(true);
  render();
}
function renderEditor(sample){
  $("selectedName").textContent = sample.label;
  $("parameters").replaceChildren();
  for (const [key, title, min, max, step, unit] of params) {
    const label = document.createElement("label");
    label.className = "param";
    label.append(title);
    const out = document.createElement("span");
    out.textContent = sample.controls[key] + " " + unit;
    const input = document.createElement("input");
    input.type = "range";
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = sample.controls[key];
    input.setAttribute("aria-label", title);input.dataset.control=key;input.dataset.unit=unit;
    input.oninput = () => {
      sample.controls[key] = Number(input.value);
      out.textContent = input.value + " " + unit;
      engine.update(sample);renderEffects();
    };
    input.onchange = () => persist(sample);
    label.append(out, input);
    $("parameters").append(label);
  }
  for (const [key, title] of [["loop","Повторять запись"],["grain","Гранулярная обработка"],["reverse","Обратное воспроизведение"],["pitchOn","Изменение высоты"]]) {
    const label = document.createElement("label"); label.className = "param";
    const input = document.createElement("input"); input.type = "checkbox"; input.checked = sample.controls[key];input.dataset.control=key;
    input.onchange = () => { sample.controls[key] = input.checked; engine.update(sample); persist(sample);renderEffects(); };
    label.append(input, " " + title); $("parameters").append(label);
  }
  const stepLabel=document.createElement("label");stepLabel.className="param";stepLabel.textContent="Шаг";
  const stepSelect=document.createElement("select");stepSelect.setAttribute("aria-label","Шаг следа");
  for(let n=-1;n<16;n++){const option=document.createElement("option");option.value=n;option.textContent=n===-1?"Автоматически":"Шаг "+(n+1);stepSelect.append(option);}
  stepSelect.value=String(sample.sequence.step);stepSelect.onchange=()=>{sample.sequence.step=Number(stepSelect.value);persist(sample)};
  stepLabel.append(stepSelect);$("parameters").append(stepLabel);
  for (const [key,title,min,max,step] of [["probability","Вероятность",0,1,.05],["density","Плотность",0,1,.05],["duration","Длительность",.15,2.4,.05],["note","Высота темы",-12,12,1],["octave","Октава",-1,1,1]]) {
    const label = document.createElement("label"); label.className="param";
    const out=document.createElement("span"); out.textContent=sample.sequence[key];
    const input=document.createElement("input"); input.type="range"; Object.assign(input,{min,max,step,value:sample.sequence[key]});
    input.setAttribute("aria-label",title);
    input.oninput=()=>{sample.sequence[key]=Number(input.value);out.textContent=input.value;};
    input.onchange=()=>persist(sample);
    label.append(title,out,input); $("parameters").append(label);
  }
}
$("closeEditor").onclick = () => toggleEditor(false);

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
  $("import").disabled = importing || expiring || samples.length >= MAX_TRACES || state !== "idle";
  $("record").querySelector("span").textContent =
    state === "recording" ? "Завершить запись · " + seconds + " с" :
    state === "permission" ? "Доступ к микрофону…" :
    state === "processing" ? "Обработка…" : samples.length >= MAX_TRACES ? "Все следы собраны" : "Принести звук";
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
  if (capture.state === "idle" && session.expired) { if (composition) { notify("Сессия истекла. Останови исполнение для новой записи."); return; } await checkSession({force:true}); session.restart(); }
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
  if (session.expired) { if (composition) return notify("Останови исполнение для новой записи."); await checkSession({force:true}); session.restart(); }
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
$("discard").onclick = () => { if (!saving) clearPreview(); };
$("captureDialog").addEventListener("cancel", (event) => {
  event.preventDefault();
  if (!saving) clearPreview();
});
$("save").onclick = async () => {
  if (!pending || saving || expiring || samples.length >= MAX_TRACES) return;
  if (session.expired && samples.length) { notify("Сессия истекла. Заверши исполнение."); return; }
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
  if (session.expired) { await db.clear(); session.clear(); liveSettings = defaultLiveSettings(); }
  const records = await db.all();
  samples = restoreSamples(records);
  if (samples.length < records.length) { await db.clear(); for (const sample of samples) await db.put(sample); }
} catch {
  notify("локальное хранилище недоступно. разреши хранение данных для этого сайта");
} finally {
  initWorld(false);
  syncScene();
  render();
  $("enter").disabled = false;
}
function renderBeat(frame){
  const length=frame?.length??liveSettings.length,strip=$("sequenceStrip");
  if(strip.childElementCount!==length){
    strip.replaceChildren(...Array.from({length},()=>document.createElement("i")));
  }
  Array.from(strip.children).forEach((el,i)=>el.classList.toggle("current",Boolean(frame&&frame.step===i)));
  $("position").textContent=frame?"Такт "+(Math.floor(frame.step/8)+1)+" · шаг "+(frame.step+1):"Остановлено";
}
const sampleTimer=setInterval(renderSamples,600);
const debugTimer=setInterval(()=>{
  lastFrame=composition?.snapshot().frame??null;renderBeat(lastFrame);renderVoiceControls();renderPerformance();renderSamples();
  world?.setSignal(composition?engine?.levels():null,samples.filter(isTraceSounding).map(s=>s.part));
},150);
const expiryTimer=setInterval(()=>{if(samples.length) void checkSession();},15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden) void checkSession();});
document.addEventListener("click",event=>{if(entered && event.isTrusted && event.target.closest("button") && !event.target.closest("#view")) touch();});
document.addEventListener("change",event=>{if(entered && event.isTrusted) touch();});
window.addEventListener("pagehide", (event) => {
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
  if (event.persisted) void checkSession();
  if (event.persisted && world) {
    world.clock.getDelta();
    world.animate();
  }
});
