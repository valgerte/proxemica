import { clamp, ease, mix } from "./modulation.js";
import { STEP_COUNT } from "./live-settings.js";

export const PULSES_PER_PHRASE = STEP_COUNT;
export const PULSE_SECONDS = 0.6;
export const CONTROL_DIVISION = 6;
export const CONTROL_SECONDS = PULSE_SECONDS / CONTROL_DIVISION;
export const PHRASES_PER_CYCLE = 8;
export const CYCLE_PULSES = PHRASES_PER_CYCLE * PULSES_PER_PHRASE;

export const PHASES = [
  { id: "presence", name: "присутствие", from: 0 },
  { id: "approach", name: "приближение", from: 2 },
  { id: "contact", name: "сближение", from: 4 },
  { id: "release", name: "отдаление", from: 6 },
];
// A continuous arch, not a random playlist. The end meets the next beginning.
const ENERGY = [0.20, 0.31, 0.48, 0.68, 0.88, 0.78, 0.51, 0.29, 0.20];

export function formAt(pulse) {
  const cycle = Math.floor(pulse / CYCLE_PULSES);
  const local = ((pulse % CYCLE_PULSES) + CYCLE_PULSES) % CYCLE_PULSES;
  const phrase = Math.floor(local / PULSES_PER_PHRASE);
  const t = (local % PULSES_PER_PHRASE) / PULSES_PER_PHRASE;
  return {
    cycle, phrase, progress: local / CYCLE_PULSES,
    phase: PHASES[Math.floor(phrase / 2)],
    arc: mix(ENERGY[phrase], ENERGY[phrase + 1], ease(t)),
  };
}

export function createConductor(context = {}) {
  let targetDistance = context.exterior ? 1 : 0;
  let targetParts = clamp((context.parts || 0) / 6);
  let densityTarget = Number.isFinite(context.density) ? clamp(context.density) : 0.5;
  let densityControl = densityTarget;
  let distance = targetDistance;
  let occupancy = targetParts;
  return {
    setContext({ exterior, parts, density } = {}) {
      if (exterior !== undefined) targetDistance = exterior ? 1 : 0;
      if (Number.isFinite(parts)) targetParts = clamp(parts / 6);
      if (Number.isFinite(density)) densityTarget = clamp(density);
    },
    compute(pulse, automation = 1, formPosition = pulse) {
      distance = mix(distance, targetDistance, 0.055);
      occupancy = mix(occupancy, targetParts, 0.055);
      densityControl = mix(densityControl, densityTarget, 0.08);
      const form = formAt(formPosition);
      const energy = clamp(mix(0.42, form.arc, automation) * 0.78 + occupancy * 0.16 + (1 - distance) * 0.06);
      return {
        ...form, energy, distance, occupancy,
        // Perspective affects timbre and presence; only saved records affect architecture.
        density: clamp(0.18 + energy * 0.70 + occupancy * 0.12 + (densityControl - 0.5) * 0.8),
        densityControl,
        brightness: mix(1.12, 0.62, distance) * mix(0.84, 1.15, energy),
        space: clamp(0.22 + distance * 0.40 + (1 - energy) * 0.12),
        levels: {
          keys: -5 + energy * 5 - distance * 4,
          string: -6 + energy * 5 - distance * 3,
          breath: -10 + energy * 10 - distance * 3,
          mineral: -11 + energy * 11 - distance * 3,
          samples: 0 - distance * 2,
        },
      };
    },
  };
}
