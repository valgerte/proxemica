// Pure, transport-synchronised control signals. No random calls in audio/UI loops.
export const clamp = (value, min = 0, max = 1) =>
  Math.max(min, Math.min(max, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));

export function hashUnit(seed, index) {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

export function lfo(pulse, period, phase = 0) {
  return 0.5 + 0.5 * Math.sin(2 * Math.PI * (pulse / period + phase));
}

export function smoothRandom(pulse, period, seed) {
  const x = pulse / period;
  const i = Math.floor(x);
  return mix(hashUnit(seed, i), hashUnit(seed, i + 1), ease(x - i));
}

export function sampleHold(pulse, interval, source) {
  return source(Math.floor(pulse / interval) * interval);
}

// A separate automation envelope lets Auto turn off without a jump.
export function createModulation(seed, auto = false, initialDepths = {}) {
  let amount = auto ? 1 : 0;
  let enabled = auto;
  const target = Object.fromEntries(["pan", "filter", "drift"].map((id) => [id, Number.isFinite(initialDepths[id]) ? clamp(initialDepths[id]) : 1]));
  const depths = { ...target };
  return {
    setAuto(value) { enabled = Boolean(value); },
    setDepths(values = {}) {
      for (const id of Object.keys(target)) if (Number.isFinite(values[id])) target[id] = clamp(values[id]);
    },
    compute(pulse) {
      amount = mix(amount, enabled ? 1 : 0, 0.12);
      if (Math.abs(amount - Number(enabled)) < 0.001) amount = Number(enabled);
      for (const id of Object.keys(depths)) {
        depths[id] = mix(depths[id], target[id], 0.12);
        if (Math.abs(depths[id] - target[id]) < 0.001) depths[id] = target[id];
      }
      const pan = lfo(pulse, 29, 0.13);
      const filter = lfo(pulse, 43, 0.51);
      const drift = smoothRandom(pulse, 19, seed);
      const hold = sampleHold(pulse, 32, (p) => smoothRandom(p, 31, seed ^ 971));
      return {
        amount, pan, filter, drift, hold, depths: { ...depths },
        panOffset: amount ? (pan - 0.5) * 0.26 * amount * depths.pan : 0,
        filterRatio: 1 + (filter - 0.5) * 0.44 * amount * depths.filter,
        spaceOffset: amount ? (drift - 0.5) * 0.22 * amount * depths.drift : 0,
      };
    },
  };
}
