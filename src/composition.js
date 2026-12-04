import * as Tone from 'tone';

const beat = 0.6;
const phrases = [
  { start: 0, stage: 2, chords: [['D2', 'F3', 'A4'], ['Bb1', 'F3', 'C5']], cutoff: 560, level: -14, density: 4 },
  { start: 16, stage: 4, chords: [['G2', 'Bb3', 'D5'], ['Bb1', 'D4', 'F5'], ['C2', 'G3', 'E5']], cutoff: 1600, level: -9, density: 3 },
  { start: 40, stage: 7, chords: [['D2', 'A3', 'F5'], ['Bb1', 'F4', 'D5'], ['G2', 'D4', 'A5']], cutoff: 3300, level: -5, density: 2 },
  { start: 64, stage: 8, chords: [['F2', 'A3', 'C5'], ['A1', 'E3', 'G4']], cutoff: 910, level: -13, density: 4 },
  { start: 80, stage: 1, chords: [['D2', 'A3', 'D5']], cutoff: 430, level: -23, density: 8 },
];
const cycle = 88;

export function createComposition(output, onStage) {
  const filter = new Tone.Filter(560, 'lowpass');
  const volume = new Tone.Volume(-48);
  filter.chain(volume, output);

  const bass = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.45, decay: 0.5, sustain: 0.72, release: 1.15 },
  }).connect(filter);
  const harmony = new Tone.Synth({
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.8, decay: 0.5, sustain: 0.45, release: 1.35 },
    volume: -5,
  }).connect(filter);
  const crystal = new Tone.FMSynth({
    harmonicity: 2.01,
    modulationIndex: 2,
    envelope: { attack: 0.015, decay: 0.5, sustain: 0.06, release: 0.85 },
    volume: -8,
  }).connect(filter);

  const transport = Tone.getTransport();
  let pulse = 0;
  let playing = true;
  const event = transport.scheduleRepeat(time => {
    const position = pulse++ % cycle;
    const phrase = phrases.findLast(item => position >= item.start);
    const offset = position - phrase.start;
    const [root, middle, high] = phrase.chords[Math.floor(offset / 8) % phrase.chords.length];

    if (offset === 0) {
      filter.frequency.exponentialRampTo(phrase.cutoff, 2.4, time);
      volume.volume.rampTo(phrase.level, 2.4, time);
      Tone.getDraw().schedule(() => { if (playing) onStage(phrase.stage); }, time);
    }
    if (offset % 8 === 0) bass.triggerAttackRelease(root, 3.8, time, 0.58);
    if (offset % 8 === 2) harmony.triggerAttackRelease(middle, 2.6, time, 0.5);
    if ((offset + 1) % phrase.density === 0) crystal.triggerAttackRelease(high, 0.24, time, 0.37);
  }, beat, transport.seconds + 0.12);

  if (transport.state !== 'started') transport.start();
  return () => {
    playing = false;
    transport.clear(event);
    [bass, harmony, crystal, filter, volume].forEach(node => node.dispose());
  };
}
