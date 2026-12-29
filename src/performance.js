import { clamp, hashUnit } from "./modulation.js";
import {
  PULSES_PER_PHRASE, PULSE_SECONDS, CONTROL_DIVISION, createConductor,
} from "./conductor.js";
import { createModulation } from "./modulation.js";
import { applyPatterns, normalizeLiveSettings } from "./live-settings.js";
import { shapeProfile } from "./themes.js";
export { PULSES_PER_PHRASE, PULSE_SECONDS } from "./conductor.js";

// Authored base grid. Variations maintain the pulse and a reliable downbeat.
const BASE_SLOTS = [0, 3, 6, 8, 11, 13];
// An authored automation timeline: independent of the performer's dice draws.
const AUTO_SEED = 0x5052584d;
const int = (random, min, max) => min + Math.floor(random() * (max - min + 1));

export function generateProfile(seed, serial, density, varied) {
  let draw = 0;
  const rand = () => hashUnit(seed ^ Math.imul(serial + 1, 0x5bd1e995), draw++);
  const slot = (min, max, fallback) => varied ? int(rand, min, max) : fallback;
  const shift = varied ? int(rand, 0, 15) : 0;
  const rhythmDensity = clamp(density + (varied ? (rand() - 0.5) * 0.24 : 0));
  const sampleSlots = BASE_SLOTS.map((step) => (step + shift) % PULSES_PER_PHRASE);
  // Swap occupied positions with free grid cells: all six slots remain unique.
  if (varied) {
    for (let i = 0; i < 3; i++) {
      const index = int(rand, 0, 5);
      const free = Array.from({ length: 16 }, (_, n) => n).filter((n) => !sampleSlots.includes(n));
      sampleSlots[index] = free[int(rand, 0, free.length - 1)];
    }
  }
  return {
    serial, shift, sampleSlots, rhythmDensity,
    keys: rhythmDensity > .67 ? [0,slot(3,5,4),slot(8,10,9),slot(12,14,13)] :
      rhythmDensity > .32 ? [0,slot(7,11,8)] : [0],
    strings: rhythmDensity > .55 ? [0,slot(6,10,8),slot(12,15,12)] : [0],
    breaths: rhythmDensity > .61 ? [slot(2,5,3),slot(10,13,11)] :
      rhythmDensity > .27 ? [slot(4,8,6)] : [],
    mineral: rhythmDensity > .68 ? [0,slot(3,5,4),slot(7,9,8),slot(11,14,12)] :
      rhythmDensity > .35 ? [slot(2,5,4),slot(9,13,12)] : [slot(6,10,8)],
    motifVariant: varied ? int(rand,0,3) : 0,
    duration: varied ? 1.35 + rand() * 1.15 : 2.15,
    echo: varied ? 0.12 + rand() * 0.20 : 0.21,
    halo: varied ? 0.22 + rand() * 0.22 : 0.30,
    pan: varied ? (rand() - 0.5) * 0.20 : 0,
    brightness: varied ? 0.82 + rand() * 0.36 : 1,
  };
}

export function createPerformance(phraseCount, random = Math.random, context = {}) {
  if (!Number.isInteger(phraseCount) || phraseCount < 2)
    throw new RangeError("Two or more phrases are required");
  const drawSeed = () => Math.floor(clamp(random(), 0, 0.999999999) * 4294967296) >>> 0;
  let live = normalizeLiveSettings(context.live);
  const conductor = createConductor({ ...context, density: live.density });
  const modulation = createModulation(AUTO_SEED, context.auto, live.depths);
  let phraseIndex = -1;
  let length = live.length, cycleStart = 0, phraseNumber = -1, repeat = Boolean(context.repeat);
  let auto = Boolean(context.auto);
  let autoRandom = auto && Boolean(context.autoRandom);
  let pendingSeed = context.randomPending ? drawSeed() : null;
  let serial = 0;
  let profileSeed = 0;
  let profileSerial = 0;
  let lastHoldSlot = -1;
  let resetPending = false;

  function next(form, mod, phraseNumber) {
    const randomSource = pendingSeed !== null ? "manual" : autoRandom ? "auto" : null;
    const wasRandom = randomSource !== null;
    const holdSlot = Math.floor(phraseNumber / 2);
    const changedHold = holdSlot !== lastHoldSlot;
    if (wasRandom) {
      // Draw a different harmonic cell, keeping the authored harmonic vocabulary.
      const selectedSeed = pendingSeed ?? drawSeed();
      const offset = 1 + Math.floor(hashUnit(selectedSeed, serial + 17) * (phraseCount - 1));
      phraseIndex = (Math.max(0, phraseIndex) + offset) % phraseCount;
      serial++;
      profileSeed = selectedSeed;
      profileSerial = serial;
    } else {
      if (!repeat || phraseIndex < 0) {
        const advance = live.preset==="refraction"?2:live.preset==="echoes"?3:live.preset==="silence"&&phraseNumber%2?0:1;
        phraseIndex = phraseIndex < 0 ? 0 : (phraseIndex + advance) % phraseCount;
      }
      if (auto && live.autoRhythm && changedHold && !repeat) {
        serial++;
        profileSeed = AUTO_SEED ^ Math.floor(mod.hold * 2147483647);
        profileSerial = holdSlot;
      }
    }
    // The chosen rhythmic character persists until Random or the next held Auto value.
    const baseProfile = repeat && variation && !wasRandom && !resetPending ? variation.baseProfile : generateProfile(profileSeed, profileSerial, form.density, serial > 0);
    const generatedProfile = shapeProfile(baseProfile,live.preset,length,mod.amount);
    resetPending = false;
    const currentProfile = applyPatterns(generatedProfile, live.patterns);
    for(const field of ["keys","strings","breaths","mineral"]) currentProfile[field] = currentProfile[field].filter(step=>step<length);
    currentProfile.noteShift = 0; // variation changes contour, not the common tonal centre

    pendingSeed = null;
    lastHoldSlot = holdSlot;
    return {
      phraseIndex, profile: currentProfile, generatedProfile, baseProfile, appliedPreset:live.preset, manualPatterns: live.patterns, profileIndex: serial,
      wasRandom, randomSource, auto, seed: profileSeed,
    };
  }
  let variation;
  return {
    randomize() { pendingSeed = drawSeed(); },
    setAuto(value) {
      auto = Boolean(value);
      modulation.setAuto(auto);
      if (!auto) autoRandom = false;
      if (auto) lastHoldSlot = -1;
    },
    setAutoRandom(value) { autoRandom = auto && Boolean(value); },
    setRepeat(value) { repeat = Boolean(value); },
    resetVariation() { pendingSeed=null; profileSeed=profileSerial=serial=0; resetPending=true; },
    setContext: conductor.setContext,
    setLiveSettings(value) {
      const next = normalizeLiveSettings(value);
      if (!live.autoRhythm && next.autoRhythm) { lastHoldSlot=-1; }
      live = next;
      conductor.setContext({ density: live.density });
      modulation.setDepths(live.depths);
    },
    // Called at 10 Hz from the same audio transport as musical events.
    tick(controlTick) {
      const position = controlTick / CONTROL_DIVISION;
      const pulse = Math.floor(position);
      const onPulse = controlTick % CONTROL_DIVISION === 0;
      const boundary = onPulse && (phraseNumber < 0 || pulse >= cycleStart + length);
      if (boundary) { phraseNumber++; cycleStart = pulse; length = live.length; }
      const step = pulse - cycleStart;
      const formPosition=(phraseNumber+(position-cycleStart)/length)*PULSES_PER_PHRASE;
      const mod = modulation.compute(formPosition);
      const base = conductor.compute(position,mod.amount,formPosition);
      const form = {...base,density:clamp(base.density+mod.amount*(mod.drift-.5)*.24)};
      if (boundary || !variation) variation = next(form, mod, phraseNumber);
      else if(onPulse && variation.appliedPreset!==live.preset){
        // State switches are audible on the next step, while manual sequence
        // edits still respect the existing cycle-boundary contract.
        const generatedProfile=shapeProfile(variation.baseProfile,live.preset,length,mod.amount);
        const profile=applyPatterns(generatedProfile,variation.manualPatterns);
        for(const field of ["keys","strings","breaths","mineral"])profile[field]=profile[field].filter(s=>s<length);
        variation={...variation,generatedProfile,profile:{...profile,noteShift:variation.profile.noteShift},appliedPreset:live.preset};
      }
      return {
        ...variation, form, mod, live, pulse, step, length, phraseNumber, onPulse, boundary,
        pending: pendingSeed !== null, auto, autoRandom,
        wasRandom: boundary && variation.wasRandom,
        randomSource: boundary ? variation.randomSource : null,
      };
    },
  };
}

export function sampleStep(part, profile) {
  return Number.isInteger(part) && part >= 0 && part < 6
    ? profile.sampleSlots[part] : -1;
}

export function sampleWindow(duration, controls, slotSeconds = 2.4) {
  const rate = clamp(Number(controls.rate) || 1, 0.25, 2);
  const time = clamp(Number(slotSeconds) || 0, 0, 2.4);
  const available = Math.max(0, Number(duration) || 0);
  const sourceSeconds = available > 0
    ? controls.loop ? time * rate : Math.min(available, time * rate) : 0;
  const audibleSeconds = sourceSeconds / rate;
  const fade = clamp(Number(controls.fade) || 0, 0, audibleSeconds * 0.2);
  return { sourceSeconds, audibleSeconds, fade };
}
