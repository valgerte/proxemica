import { PULSES_PER_PHRASE, PULSE_SECONDS, sampleStep } from "./performance.js";
import { clamp } from "./modulation.js";

// Only metadata enters the scheduler. No Blob, decoding or DOM access here.
// Nine architectural parts each own a grid position. Additional takes rotate
// fairly within a part, instead of piling onto the same pulse.
export function planSamples(samples, phraseNumber, profile, form) {
  const groups = Array.from({ length: 9 }, () => []);
  for (const sample of samples) {
    if (Number.isInteger(sample.part) && groups[sample.part]) groups[sample.part].push(sample);
  }
  const events = groups.flatMap((group, part) => {
    if (!group.length) return [];
    const sample = group[phraseNumber % group.length];
    return [{ id: sample.id, part, step: sampleStep(part, profile), repeat: false }];
  });
  const primary = [...events];
  const occupied = new Set(events.map((e) => e.step));
  // Optional echoes are musical events, not extra architectural parts.
  const density = Number.isFinite(profile.rhythmDensity) ? profile.rhythmDensity : form.density;
  const echoes = Math.min(primary.length, Math.max(0, Math.floor((density - 0.48) * 7)));
  for (let n = 0; n < echoes; n++) {
    const item = primary[(phraseNumber + n) % primary.length];
    const free = Array.from({ length: PULSES_PER_PHRASE }, (_, i) => i)
      .filter((i) => !occupied.has(i) && Math.abs(i - item.step) >= 4);
    if (!free.length) continue;
    const step = free[(profile.serial + phraseNumber + n) % free.length];
    occupied.add(step);
    events.push({ ...item, step, repeat: true });
  }
  events.sort((a, b) => a.step - b.step);
  return events.map((e, index) => {
    const next = events.slice(index + 1).find((other) => other.id === e.id);
    const available = ((next?.step ?? PULSES_PER_PHRASE) - e.step) * PULSE_SECONDS;
    return {
      ...e,
      seconds: Math.min(2.4, available, 1.35 + density * 1.05),
      gain: -Math.max(0, primary.length - 1) * 0.70 - (e.repeat ? 4 : 0),
    };
  });
}

// Score-only treatment; audition always uses the unchanged saved settings.
export function sampleMix(controls, event, frame) {
  const spatial = (event.part / 8 - 0.5) * 0.36;
  return {
    volume: clamp(controls.volume + event.gain + frame.form.levels.samples, -60, 0),
    pan: clamp(controls.pan + spatial + frame.profile.pan + frame.mod.panOffset, -1, 1),
    filter: clamp(controls.filter * frame.form.brightness * frame.profile.brightness * frame.mod.filterRatio, 100, 18000),
    delay: clamp(controls.delay + frame.profile.echo * 0.12, 0, 0.65),
    reverb: clamp(controls.reverb + frame.form.space * 0.20 + (frame.profile.halo - 0.30) * 0.35 + frame.mod.spaceOffset, 0, 0.8),
  };
}
