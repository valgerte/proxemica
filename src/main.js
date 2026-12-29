import { createElement } from "react";
import { createRoot } from "react-dom/client";
import SampleList from "./SampleList.jsx";
import DebugPanel from "./DebugPanel.jsx";
import PerformancePanel from "./PerformancePanel.jsx";
import { defaultLiveSettings, loadLiveSettings, saveLiveSettings, normalizeLiveSettings, togglePatternStep, TRACK_IDS } from "./live-settings.js";
import { generateProfile } from "./performance.js";
import { World, PARTS } from "./scene.js";
import { SoundEngine } from "./audio.js";
import { createComposition } from "./composition.js";
import { createTransportModes } from "./transport-modes.js";
import { createCapture } from "./capture.js";
import { assignPart, restoreSamples } from "./sample-data.js";
import * as db from "./store.js";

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
const modes = createTransportModes();
const deleting = new Set();
const channelMutes = Object.fromEntries(TRACK_IDS.map((id) => [id, false]));
let liveSettings;
try { liveSettings = loadLiveSettings(window.localStorage); }
catch { liveSettings = defaultLiveSettings(); }
const generatedFallback = generateProfile(0, 0, 0.35, false);

const engine = new SoundEngine();
const sampleRoot = createRoot($("samples"));
const debugRoot = createRoot($("debugPanel"));
const performanceRoot = createRoot($("performancePanel"));
let world;
const notify = (text) => {
  $("notice").textContent = text;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => ($("notice").textContent = ""), 6500);
};
try {
  world = new World($("world"), (part) => {
    const sample = samples.find((item) => item.part === part);
    if (sample) select(sample);
  });
} catch (error) {
  $("webglFallback").hidden = false;
  console.warn("WebGL unavailable", error.message);
}

const occupiedParts = () => [...new Set(samples.map((sample) => sample.part))];

function syncScene() {
  const parts = occupiedParts();
  // This is the only path to architectural change. Musical time never calls it.
  world?.setParts(parts);
  $("stageNumber").textContent = String(parts.length).padStart(2, "0");
  $("stageTitle").textContent = samples.length ? PARTS[samples.at(-1).part].toLowerCase() : "тишина";
  composition?.setContext({ parts: parts.length, exterior });
  $("view").textContent = exterior ? "приблизиться" : "отдалиться";
}

function syncTransport() {
  $("playAll").setAttribute("aria-pressed", String(Boolean(composition)));
  $("playAll").disabled = starting;
  const { auto, recurring, pending } = modes.state;
  const randomButton = $("randomScore");
  randomButton.toggleAttribute("data-pending", pending);
  if (pending) randomButton.dataset.pending = "true";
  if (auto) {
    randomButton.setAttribute("aria-pressed", String(recurring));
    randomButton.title = recurring ? "Выключить автоматический рандом (R)" : "Случайная вариация в каждой секвенции (R)";
    randomButton.setAttribute("aria-label", "Автоматический рандом");
  } else {
    randomButton.removeAttribute("aria-pressed");
    randomButton.title = "Новая вариация с начала следующей секвенции (R)";
    randomButton.setAttribute("aria-label", "Случайная вариация");
  }
  $("autoScore").setAttribute("aria-pressed", String(auto));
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
    const { auto, recurring, pending } = modes.state;
    composition = createComposition(engine.limiter, {
      auto, autoRandom: recurring, randomPending: pending, exterior, parts: occupiedParts().length, live: liveSettings,
      getSamples: () => samples.filter((sample) => !deleting.has(sample.id) && engine.has(sample.id)),
      onVariation: () => { modes.applied(); syncTransport(); },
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

function stopScore() {
  playbackRequest++;
  starting = false;
  composition?.stop();
  composition = undefined;
  engine.stop();
  syncTransport();
  renderPerformance();
}

$("enter").onclick = () => {
  if (entered || !window.confirm("разрешить сайту воспроизводить звук? он нужен для работы синтезатора.")) return;
  entered = true;
  world?.enter();
  syncScene();
  $("intro").classList.add("hidden");
  $("dock").classList.remove("hidden");
  play();
};

function queueRandom() {
  const action = modes.pressRandom();
  if (action.type === "none") return;
  if (action.type === "once") {
    composition?.randomize();
    notify(composition ? "вариация с первого шага следующей секвенции" : "вариация при запуске");
  } else {
    composition?.setAutoRandom(action.enabled);
    notify(action.enabled ? "рандом + авто · новая вариация каждые 16 шагов" : "автоматический рандом выключен");
  }
  syncTransport();
  renderPerformance();
}
function toggleAuto() {
  const { auto, recurring } = modes.pressAuto();
  composition?.setAuto(auto);
  composition?.setAutoRandom(recurring);
  syncTransport();
  renderPerformance();
  if (recurring) notify("рандом + авто · новая вариация каждые 16 шагов");
}
$("randomScore").onclick = queueRandom;
$("autoScore").onclick = toggleAuto;
$("playAll").onclick = play;
$("stopAll").onclick = () => { stopScore(); render(); };
$("view").onclick = () => {
  exterior = !exterior;
  world?.wide(exterior);
  composition?.setContext({ exterior });
  $("view").textContent = exterior ? "приблизиться" : "отдалиться";
};

function toggleDebug(force) {
  const next = force ?? $("debugPanel").classList.contains("hidden");
  if (next) togglePerformance(false);
  $("debugPanel").classList.toggle("hidden", !next);
  if (next) renderDebug();
}
function renderDebug() {
  if ($("debugPanel").classList.contains("hidden")) return;
  const snapshot = composition?.snapshot() ?? { frame: null, levels: {}, muted: channelMutes };
  const levels = { ...snapshot.levels, ...engine.levels() };
  debugRoot.render(createElement(DebugPanel, {
    snapshot: { ...snapshot, levels, muted: channelMutes },
    onClose: () => toggleDebug(false),
    onMute: setChannelMute,
    playing: Boolean(composition), loading: starting, ...modes.state,
    total: samples.length, parts: occupiedParts().length, exterior, capture: capture.state,
  }));
}

function setChannelMute(id, value) {
  if (!TRACK_IDS.includes(id)) return;
  channelMutes[id] = Boolean(value);
  if (id === "samples") engine.muteSamples(value);
  else composition?.mute(id, value);
  renderDebug();
  renderPerformance();
}

function setLiveSettings(next) {
  liveSettings = normalizeLiveSettings(next);
  composition?.setLiveSettings(liveSettings);
  engine.setSamplesTrim(liveSettings.trims.samples);
  try { saveLiveSettings(window.localStorage, liveSettings); } catch { /* session controls still work */ }
  renderPerformance();
}
function resetLiveSettings() {
  setLiveSettings(defaultLiveSettings());
  for (const id of TRACK_IDS) setChannelMute(id, false);
}
function togglePerformance(force) {
  const panel = $("performancePanel");
  const next = force ?? panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !next);
  $("openPerformance").setAttribute("aria-expanded", String(next));
  if (next) {
    toggleDebug(false);
    $("library").classList.add("hidden");
    $("editor").classList.add("hidden");
    renderPerformance();
  }
}
function renderPerformance() {
  if ($("performancePanel").classList.contains("hidden")) return;
  const frame = composition?.snapshot().frame ?? null;
  performanceRoot.render(createElement(PerformancePanel, {
    settings: liveSettings, frame, generatedFallback, playing: Boolean(composition),
    mutes: channelMutes, autoRandom: modes.state.recurring, onClose: () => togglePerformance(false),
    onPatternStep: (id, step, base) => setLiveSettings({
      ...liveSettings, patterns: { ...liveSettings.patterns, [id]: togglePatternStep(liveSettings.patterns[id], base, step) },
    }),
    onPatternReset: (id) => setLiveSettings({
      ...liveSettings, patterns: { ...liveSettings.patterns, [id]: null },
    }),
    onSetting: (id, value) => setLiveSettings({ ...liveSettings, [id]: value }),
    onDepth: (id, value) => setLiveSettings({ ...liveSettings, depths: { ...liveSettings.depths, [id]: value } }),
    onTrim: (id, value) => setLiveSettings({ ...liveSettings, trims: { ...liveSettings.trims, [id]: value } }),
    onMute: setChannelMute, onResetAll: resetLiveSettings,
  }));
}
$("openPerformance").onclick = () => togglePerformance();

window.addEventListener("keydown", (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !entered) return;
  if (document.querySelector("dialog[open]") || (event.target instanceof HTMLElement &&
    event.target.closest("input, textarea, select, [contenteditable]"))) return;
  if (event.code === "KeyR") { event.preventDefault(); queueRandom(); }
  if (event.code === "KeyA") { event.preventDefault(); toggleAuto(); }
  if (event.code === "KeyD") { event.preventDefault(); toggleDebug(); }
  if (event.code === "KeyS") { event.preventDefault(); togglePerformance(); }
  if (/^Digit[1-5]$/.test(event.code)) {
    event.preventDefault();
    const id = TRACK_IDS[Number(event.code.at(-1)) - 1];
    setChannelMute(id, !channelMutes[id]);
  }
  if (event.code === "Escape" && !$("performancePanel").classList.contains("hidden")) {
    event.preventDefault(); togglePerformance(false);
  }
  if (event.code === "Escape" && !$("debugPanel").classList.contains("hidden")) {
    event.preventDefault(); toggleDebug(false);
  }
});

const narrowLayout = () => matchMedia("(max-width: 800px)").matches;
$("openLibrary").onclick = () => {
  togglePerformance(false);
  if (narrowLayout() && !$("editor").classList.contains("hidden")) {
    $("editor").classList.add("hidden");
    $("library").classList.remove("hidden");
    return;
  }
  $("library").classList.toggle("hidden");
};
function renderSamples() {
  sampleRoot.render(createElement(SampleList, {
    samples, selectedId: selected?.id, personal: true,
    isPlaying: (id) => engine.playing(id),
    onSelect: select,
    onToggle: (sample) => {
      if (deleting.has(sample.id) || capture.state !== "idle") return;
      engine.toggle(sample).then(render).catch(() => notify("не удалось воспроизвести этот файл"));
    },
    onDelete: deleteSample,
  }));
}
function render() {
  $("empty").hidden = samples.length > 0;
  $("count").textContent = String(samples.length).padStart(2, "0");
  renderSamples();
  renderDebug();
  renderPerformance();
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
      selected = null;
      $("editor").classList.add("hidden");
    }
    render();
  } catch {
    notify("не удалось удалить запись");
  } finally { deleting.delete(sample.id); }
}

const params = [
  ["volume", "Громкость", -36, 0, 1, "дБ"],
  ["pan", "Панорама", -1, 1, 0.05, ""],
  ["rate", "Скорость", 0.25, 2, 0.05, "×"],
  ["filter", "Срез частот", 100, 18000, 100, "Гц"],
  ["reverb", "Пространство", 0, 0.8, 0.01, ""],
  ["delay", "Эхо", 0, 0.65, 0.01, ""],
  ["fade", "Мягкость входа", 0.01, 2, 0.01, "с"],
];
function persist(sample) {
  if (!deleting.has(sample.id) && samples.includes(sample))
    db.put(sample).catch(() => notify("не удалось сохранить настройку"));
}
function select(sample) {
  if (deleting.has(sample.id) || !samples.includes(sample)) return;
  togglePerformance(false);
  selected = sample;
  if (narrowLayout()) $("library").classList.add("hidden");
  $("editor").classList.remove("hidden");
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
    input.setAttribute("aria-label", title);
    input.oninput = () => {
      sample.controls[key] = Number(input.value);
      out.textContent = input.value + " " + unit;
      engine.update(sample);
    };
    input.onchange = () => persist(sample);
    label.append(out, input);
    $("parameters").append(label);
  }
  const label = document.createElement("label");
  label.className = "param";
  const loop = document.createElement("input");
  loop.type = "checkbox";
  loop.checked = sample.controls.loop;
  loop.onchange = () => { sample.controls.loop = loop.checked; engine.update(sample); persist(sample); };
  label.append(loop, " Повторять звук");
  $("parameters").append(label);
  render();
}
$("closeEditor").onclick = () => $("editor").classList.add("hidden");
$("help").onclick = () => $("helpDialog").showModal();
$("closeHelp").onclick = () => $("helpDialog").close();

async function preview(blob, name) {
  if (!blob.size) throw new Error("empty file");
  const request = ++previewEpoch;
  const buffer = await engine.decode(blob);
  if (request !== previewEpoch) return;
  if (!(buffer.duration > 0)) throw new Error("empty audio");
  pending = { blob, duration: buffer.duration, buffer };
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = URL.createObjectURL(blob);
  $("preview").src = previewURL;
  $("label").value = name || "";
  if (!$("captureDialog").open) $("captureDialog").showModal();
}

function captureUI(state, seconds = 0) {
  $("record").classList.toggle("recording", state === "recording");
  $("record").disabled = importing || state === "permission" || state === "processing";
  $("import").disabled = importing || state !== "idle";
  $("record").querySelector("span").textContent =
    state === "recording" ? "Стоп · " + seconds + " с" :
    state === "permission" ? "Доступ к микрофону…" :
    state === "processing" ? "Обработка…" : "Оставить звук";
}

const capture = createCapture({
  getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
  Recorder: globalThis.MediaRecorder,
  getMuted: () => engine.muted,
  setMuted: (value) => engine.setMuted(value),
  onState: captureUI,
  onBlob: (blob) => preview(blob, ""),
  onError: (error) => {
    console.warn("recording:", error.message);
    notify("не удалось записать звук. проверь доступ к микрофону или импортируй аудиофайл");
  },
});
$("record").onclick = () => {
  if (importing || pending) return;
  if (capture.state === "recording") capture.stop();
  else if (capture.state === "idle") { engine.cancelPreview(); capture.start(); }
};
$("import").onclick = () => {
  if (!importing && capture.state === "idle" && !pending) $("file").click();
};
$("file").onchange = async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file || importing || capture.state !== "idle" || pending) return;
  importing = true;
  captureUI(capture.state);
  try {
    if (file.size > 50 * 1024 * 1024) throw new Error("Файл больше 50 МБ");
    await preview(file, file.name.replace(/\.[^.]+$/, ""));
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
  if (!pending || saving) return;
  saving = true;
  $("save").disabled = $("discard").disabled = true;
  try {
    const { blob, duration, buffer } = pending;
    const sample = {
      id: crypto.randomUUID(), timestamp: Date.now(),
      label: $("label").value.trim().slice(0, 60) || "Звук " + (samples.length + 1),
      blob, duration, part: assignPart(samples), controls: db.defaults(),
    };
    await db.put(sample);
    samples.push(sample);
    syncScene();
    clearPreview();
    render();
    select(sample);
    try {
      await engine.add(sample, buffer);
      notify("звук сохранён · вступит в следующей секвенции");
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
  const records = await db.all();
  samples = restoreSamples(records);
  if (samples.length < records.length) notify("часть повреждённых записей скрыта");
} catch {
  notify("локальное хранилище недоступно. разреши хранение данных для этого сайта");
} finally {
  syncScene();
  render();
  $("enter").disabled = false;
}
const sampleTimer = setInterval(renderSamples, 600);
const debugTimer = setInterval(() => { renderDebug(); renderPerformance(); }, 150);
window.addEventListener("pagehide", (event) => {
  if (world) cancelAnimationFrame(world.frame);
  capture.cancel();
  stopScore();
  clearPreview();
  if (!event.persisted) {
    clearInterval(sampleTimer);
    clearInterval(debugTimer);
    engine.dispose();
  }
});

window.addEventListener("pageshow", (event) => {
  if (event.persisted && world) {
    world.clock.getDelta();
    world.animate();
  }
});
