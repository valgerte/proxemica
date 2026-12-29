import { MAX_TRACES } from "./session.js";
import { clamp } from "./modulation.js";

export const defaults = () => ({
  volume: -12, pan: 0, rate: 1, filter: 12000,
  reverb: 0.22, delay: 0.08, fade: 0.15, loop: true, resonance: 0.7, pitch: 0, offset: 0, grain: false, reverse: false, filterOn:true, resonanceOn:true, delayOn:true, reverbOn:true, panOn:true, pitchOn:true,
});
const RANGES = {
  volume: [-36, 0], pan: [-1, 1], rate: [0.25, 2],
  filter: [100, 18000], reverb: [0, 0.8], delay: [0, 0.65], fade: [0.01, 2], resonance: [0.2, 8], pitch: [-12, 12], offset: [0, 0.8],
};
export function normalizeControls(input) {
  const clean = defaults();
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (typeof input?.[key] === "number" && Number.isFinite(input[key]))
      clean[key] = clamp(input[key], min, max);
  }
  for (const key of ["loop", "grain", "reverse","filterOn","resonanceOn","delayOn","reverbOn","panOn","pitchOn"]) if (typeof input?.[key] === "boolean") clean[key] = input[key];
  return clean;
}

export function assignPart(samples) {
  const used = new Set(samples.map(sample => sample.part));
  for (let part = 0; part < MAX_TRACES; part++) if (!used.has(part)) return part;
  return -1;
}

export function restoreSamples(records) {
  const samples = [];
  const seen = new Set();
  for (const record of [...records].sort((a, b) => (a?.timestamp || 0) - (b?.timestamp || 0))) {
    if (!record || typeof record.id !== "string" || seen.has(record.id) || !(record.blob instanceof Blob) || !record.blob.size) continue;
    if (samples.length >= MAX_TRACES) break;
    seen.add(record.id);
    samples.push({
      ...record,
      timestamp: Number.isFinite(record.timestamp) ? record.timestamp : 0,
      label: typeof record.label === "string" && record.label.trim() ? record.label.trim().slice(0, 60) : "звук",
      duration: Number.isFinite(record.duration) ? Math.max(0, record.duration) : 0,
      part: Number.isInteger(record.part) && record.part >= 0 && record.part < MAX_TRACES && !samples.some(s => s.part === record.part) ? record.part : assignPart(samples),
      enabled: record.enabled !== false,
      auto: Boolean(record.auto),
      sequence: normalizeSequence(record.sequence),
      controls: normalizeControls(record.controls),
    });
  }
  return samples;
}

export function normalizeSequence(value = {}) {
  const num = (key, min, max, fallback) => Number.isFinite(value?.[key]) ? clamp(value[key], min, max) : fallback;
  return { step: Math.round(num("step", -1, 15, -1)), density: num("density", 0, 1, 0.5),
    probability: num("probability", 0, 1, 1), duration: num("duration", 0.15, 2.4, 1.8),
    note: Math.round(num("note", -12, 12, 0)), octave: Math.round(num("octave", -1, 1, 0)) };
}
export function randomizeTrace(trace, random = Math.random) {
  const pick = (min, max) => min + random() * (max - min);
  const c = trace.controls;
  return { ...trace, controls: normalizeControls({ ...c, pan: pick(-0.75, 0.75),
    filter: pick(900, 8500), delay: pick(0.05, 0.4), reverb: pick(0.1, 0.55),
    offset: pick(0, 0.7), rate: pick(0.7, 1.3), pitch: [0, 3, 5, 7, 12][Math.floor(random()*5)] }),
    sequence: normalizeSequence({ step: Math.floor(random()*16), density: pick(0.25, 0.9),
      probability: pick(0.65, 1), duration: pick(0.4, 2.2), note: [0, 3, 5, 7, 10][Math.floor(random()*5)],
      octave: Math.floor(pick(-1, 2)) }) };
}
