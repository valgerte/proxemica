import * as Tone from 'tone';

const beat = 0.6;
const phrases = [
  { chord: ['D2', 'F3', 'A4'], cutoff: 430, level: -20, density: 8 },
  { chord: ['Bb1', 'F3', 'C5'], cutoff: 620, level: -16, density: 6 },
  { chord: ['D2', 'A3', 'F5'], cutoff: 950, level: -14, density: 4 },
  { chord: ['G2', 'Bb3', 'D5'], cutoff: 1400, level: -12, density: 3 },
  { chord: ['Bb1', 'D4', 'F5'], cutoff: 1700, level: -11, density: 3 },
  { chord: ['C2', 'G3', 'E5'], cutoff: 2100, level: -10, density: 2 },
  { chord: ['D2', 'A3', 'F5'], cutoff: 2800, level: -9, density: 2 },
  { chord: ['F2', 'A3', 'C5'], cutoff: 1050, level: -14, density: 4 },
];

export function createComposition(output, onStage, initialStage = 1) {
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
  let pulse = (initialStage - 1) * 16;
  let phrase = phrases[initialStage - 1];
  let playing = true;
  const event = transport.scheduleRepeat(time => {
    const bar = Math.floor(pulse / 16);
    const offset = pulse++ % 16;
    if (offset === 0) {
      phrase = bar < phrases.length ? phrases[bar] : phrases[Math.floor(Math.random() * phrases.length)];
      if (bar < phrases.length && bar + 1 > initialStage) {
        Tone.getDraw().schedule(() => { if (playing) onStage(bar + 1); }, time);
      }
      filter.frequency.exponentialRampTo(phrase.cutoff, 2.4, time);
      volume.volume.rampTo(phrase.level, 2.4, time);

    }
    const [root, middle, high] = phrase.chord;
    if (offset % 8 === 0) bass.triggerAttackRelease(root, 3.8, time, 0.58);
    if (bar >= 1 && offset % 8 === 2) harmony.triggerAttackRelease(middle, 2.6, time, 0.5);
    if (bar >= 2 && offset < 14 && (offset + 1) % phrase.density === 0) crystal.triggerAttackRelease(high, 0.24, time, 0.37);
  }, beat, transport.seconds + 0.12);

  if (transport.state !== 'started') transport.start();
  return () => {
    playing = false;
    transport.clear(event);
    transport.stop();
    [bass, harmony, crystal, filter, volume].forEach(node => node.dispose());
  };
}
