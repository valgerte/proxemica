// One phrase spans sixteen pulses. All variations remain on this common grid.
export const PULSES_PER_PHRASE = 16;
export const PULSE_SECONDS = 0.6;
const SAMPLE_STEPS = [0, 3, 6, 8, 9, 11, 12, 13, 15];

const PROFILES = [
  {
    keysExtra: 9,
    strings: [8, 13],
    flute: [3, 5],
    length: [2.85, 2.22],
    shift: 0,
    echo: 0.29,
    halo: 0.34,
    pan: 0,
  },
  {
    keysExtra: 10,
    strings: [6, 11],
    flute: [4, 7],
    length: [2.2, 1.8],
    shift: 2,
    echo: 0.19,
    halo: 0.27,
    pan: 0.12,
  },
  {
    keysExtra: 12,
    strings: [10, 7],
    flute: [2, 5],
    length: [3.15, 2.5],
    shift: 4,
    echo: 0.36,
    halo: 0.42,
    pan: -0.09,
  },
  {
    keysExtra: 8,
    strings: [12, 9],
    flute: [5, 3],
    length: [1.95, 2.85],
    shift: 6,
    echo: 0.24,
    halo: 0.38,
    pan: 0.06,
  },
];

export function createPerformance(phraseCount, random = Math.random) {
  if (!Number.isInteger(phraseCount) || phraseCount < 2)
    throw new RangeError("Two or more phrases are required");
  let phraseIndex = -1;
  let profileIndex = 0;
  let pending = false;
  let auto = false;
  const chooseOther = (current, count) => {
    const pick = Math.floor(random() * (count - 1));
    return pick >= current ? pick + 1 : pick;
  };
  return {
    randomize() {
      pending = true;
    },
    setAuto(value) {
      auto = Boolean(value);
    },
    next() {
      const wasRandom = pending;
      const varied = pending || auto;
      phraseIndex =
        phraseIndex < 0
          ? varied
            ? Math.floor(random() * phraseCount)
            : 0
          : varied
            ? chooseOther(phraseIndex, phraseCount)
            : (phraseIndex + 1) % phraseCount;
      profileIndex = varied ? chooseOther(profileIndex, PROFILES.length) : 0;
      pending = false;
      return {
        phraseIndex,
        profile: PROFILES[profileIndex],
        profileIndex,
        wasRandom,
        auto,
      };
    },
  };
}

export function sampleStep(part, profile) {
  if (!Number.isInteger(part) || part < 0 || part >= SAMPLE_STEPS.length)
    return -1;
  return (SAMPLE_STEPS[part] + profile.shift) % PULSES_PER_PHRASE;
}

// Convert a slot length in real time into source-buffer seconds for Tone.Player.
export function sampleWindow(duration, controls, slotSeconds = 2.4) {
  const rate = Math.min(2, Math.max(0.25, Number(controls.rate) || 1));
  const maxSource = slotSeconds * rate;
  const sourceSeconds = controls.loop
    ? maxSource
    : Math.min(duration, maxSource);
  const audibleSeconds = sourceSeconds / rate;
  const fade = Math.max(
    0,
    Math.min(Number(controls.fade) || 0, audibleSeconds * 0.2),
  );
  return { sourceSeconds, audibleSeconds, fade };
}
