import { clamp } from "./modulation.js";

export const defaults = () => ({
  volume: -12, pan: 0, rate: 1, filter: 12000,
  reverb: 0.22, delay: 0.08, fade: 0.15, loop: true,
});
const RANGES = {
  volume: [-36, 0], pan: [-1, 1], rate: [0.25, 2],
  filter: [100, 18000], reverb: [0, 0.8], delay: [0, 0.65], fade: [0.01, 2],
};
export function normalizeControls(input) {
  const clean = defaults();
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (typeof input?.[key] === "number" && Number.isFinite(input[key]))
      clean[key] = clamp(input[key], min, max);
  }
  if (typeof input?.loop === "boolean") clean.loop = input.loop;
  return clean;
}

export function assignPart(samples) {
  const counts = Array(9).fill(0);
  for (const sample of samples) if (Number.isInteger(sample.part) && counts[sample.part] !== undefined) counts[sample.part]++;
  return counts.indexOf(Math.min(...counts));
}

export function restoreSamples(records) {
  const samples = [];
  const seen = new Set();
  for (const record of [...records].sort((a, b) => (a?.timestamp || 0) - (b?.timestamp || 0))) {
    if (!record || typeof record.id !== "string" || seen.has(record.id) || !(record.blob instanceof Blob) || !record.blob.size) continue;
    seen.add(record.id);
    samples.push({
      ...record,
      timestamp: Number.isFinite(record.timestamp) ? record.timestamp : 0,
      label: typeof record.label === "string" && record.label.trim() ? record.label.trim().slice(0, 60) : "звук",
      duration: Number.isFinite(record.duration) ? Math.max(0, record.duration) : 0,
      part: Number.isInteger(record.part) && record.part >= 0 && record.part < 9 ? record.part : assignPart(samples),
      controls: normalizeControls(record.controls),
    });
  }
  return samples;
}
