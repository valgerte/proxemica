import * as Tone from 'tone';

const beat = 0.6;
// Piano voicing, open string, and two breaths for each architectural phrase.
const phrases = [
  [['F4','A4','E5'], 'C4', 'G4', 'A4'],
  [['E4','G4','C5'], 'G3', 'G4', 'E4'],
  [['D4','F4','C5'], 'A3', 'A4', 'G4'],
  [['F4','A4','D5'], 'C4', 'G4', 'F4'],
  [['E4','A4','B4'], 'E4', 'C5', 'B4'],
  [['F4','A4','C5'], 'C4', 'A4', 'G4'],
  [['D4','G4','B4'], 'G3', 'G4', 'F4'],
  [['E4','G4','D5'], 'C4', 'E4', 'G4'],
];

export function createComposition(output, onStage, initialStage = 1) {
  const mix = new Tone.Volume(-12).connect(output);
  const echo = new Tone.FeedbackDelay({ delayTime: 0.58, feedback: 0.19, wet: 1 });
  const reflected = new Tone.Filter(1650, 'lowpass');
  const send = new Tone.Gain(0.20).connect(echo);
  echo.chain(reflected, mix);
  const place = pan => new Tone.Panner(pan).fan(mix, send);
  const left = place(-0.19), center = place(0.02), right = place(0.17);

  const piano = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'custom', partials: [1, 0.4, 0.16, 0.065, 0.025] },
    envelope: { attack: 0.018, decay: 0.78, sustain: 0.16, release: 1.65 },
    volume: -4,
  }).connect(left);
  const stringFilter = new Tone.Filter(1650, 'lowpass').connect(right);
  const guqin = new Tone.PluckSynth({
    attackNoise: 0.55, dampening: 2350, resonance: 0.83, release: 0.9, volume: -8,
  }).connect(stringFilter);
  const flute = new Tone.Synth({
    oscillator: { type: 'custom', partials: [1, 0.09, 0.045] },
    envelope: { attack: 0.38, decay: 0.55, sustain: 0.70, release: 0.72 },
    portamento: 0, volume: -8,
  }).connect(center);
  const breathFilter = new Tone.Filter({ type: 'bandpass', frequency: 1350, Q: 0.65 }).connect(center);
  const breath = new Tone.NoiseSynth({
    noise: { type: 'white' }, volume: -28,
    envelope: { attack: 0.22, decay: 0.4, sustain: 0.25, release: 0.32 },
  }).connect(breathFilter);

  const transport = Tone.getTransport();
  let pulse = (initialStage - 1) * 16;
  let phrase = phrases[initialStage - 1];
  let playing = true;
  const event = transport.scheduleRepeat(time => {
    const bar = Math.floor(pulse / 16);
    const offset = pulse++ % 16;
    if (offset === 0) {
      phrase = phrases[bar] ?? phrases[Math.floor(Math.random() * phrases.length)];
      if (bar < phrases.length && bar + 1 > initialStage) {
        Tone.getDraw().schedule(() => { if (playing) onStage(bar + 1); }, time);
      }
    }
    const [keys, string, first, answer] = phrase;
    if (offset === 0 || offset === 7) {
      const pair = offset === 0 ? [keys[0], keys[2]] : [keys[1]];
      pair.forEach((note, i) => piano.triggerAttackRelease(note, 1.3, time + i * 0.085, i ? 0.38 : 0.48));
    }
    if (offset === 2 || (bar % 2 === 1 && offset === 11)) {
      guqin.triggerAttackRelease(string, 1.05, time);
    }
    if (offset === 4 || (bar % 3 !== 1 && offset === 10)) {
      const duration = offset === 4 ? 1.65 : 1.08;
      flute.triggerAttackRelease(offset === 4 ? first : answer, duration, time, 0.48);
      breath.triggerAttackRelease(duration, time, 0.45);
    }
  }, beat, transport.seconds + 0.12);

  if (transport.state !== 'started') transport.start();
  return () => {
    playing = false;
    transport.clear(event);
    transport.stop();
    [piano, guqin, flute, breath, breathFilter, stringFilter, left, center, right, send, echo, reflected, mix].forEach(node => node.dispose());
  };
}
