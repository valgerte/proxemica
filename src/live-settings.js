// The interface and the score share one validated, serialisable control model.
// A null row belongs to the generator; an array (even empty) belongs to the player.
export const STEP_COUNT = 16;
export const MAX_MANUAL_STEPS = 8;
export const VOICE_IDS = ["keys", "string", "breath", "mineral"];
export const TRACK_IDS = [...VOICE_IDS, "samples"];
export const TRACK_LABELS = {
  keys: "клавиши", string: "струна", breath: "дыхание",
  mineral: "минералы", samples: "записи",
};
export const PROFILE_FIELDS = { keys: "keys", string: "strings", breath: "breaths", mineral: "mineral" };
const bounded = (value, min, max, fallback) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function normalizePattern(value) {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((step) => Number.isInteger(step) && step >= 0 && step < STEP_COUNT))]
    .sort((a, b) => a - b).slice(0, MAX_MANUAL_STEPS);
}
export function normalizeLiveSettings(value = {}) {
  const clean = value && typeof value === "object" ? value : {};
  return {
    density: bounded(clean.density, 0, 1, 0.5),
    depths: Object.fromEntries(["pan", "filter", "drift"].map((id) =>
      [id, bounded(clean.depths?.[id], 0, 1, 1)])),
    autoRhythm: typeof clean.autoRhythm === "boolean" ? clean.autoRhythm : false,
    trims: Object.fromEntries(TRACK_IDS.map((id) => [id, bounded(clean.trims?.[id], -24, 0, 0)])),
    patterns: Object.fromEntries(VOICE_IDS.map((id) => [id, normalizePattern(clean.patterns?.[id])])),
  };
}
export const defaultLiveSettings = () => normalizeLiveSettings();
export const samePattern = (a, b) => a === b ||
  (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((step, i) => step === b[i]));
export function togglePatternStep(pattern, generated, step) {
  if (!Number.isInteger(step) || step < 0 || step >= STEP_COUNT) return normalizePattern(pattern);
  const current = normalizePattern(pattern) ?? normalizePattern(generated) ?? [];
  if (current.includes(step)) return current.filter((value) => value !== step);
  if (current.length >= MAX_MANUAL_STEPS) return current;
  return [...current, step].sort((a, b) => a - b);
}
export function applyPatterns(profile, patterns) {
  const result = { ...profile };
  for (const id of VOICE_IDS) {
    const row = normalizePattern(patterns?.[id]);
    if (row !== null) result[PROFILE_FIELDS[id]] = row;
  }
  return result;
}
const STORAGE_KEY = "proxemica.live.v1";
export function loadLiveSettings(storage) {
  try { return normalizeLiveSettings(JSON.parse(storage.getItem(STORAGE_KEY))); }
  catch { return defaultLiveSettings(); }
}
export function saveLiveSettings(storage, settings) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(normalizeLiveSettings(settings))); return true; }
  catch { return false; }
}
