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
  const echo = new Tone.FeedbackDelay({ delayTime: 0.81, feedback: 0.29, wet: 1 });
  const reflected = new Tone.Filter(1830, 'lowpass');
  const send = new Tone.Gain(0.29).connect(echo);
  echo.chain(reflected, mix);
  const halo = new Tone.Freeverb({ roomSize: 0.84, dampening: 2050, wet: 1 });
  const distance = new Tone.Gain(0.34).connect(halo);
  halo.connect(mix);
  const place = pan => new Tone.Panner(pan).fan(mix, send, distance);
  const left = place(-0.19), center = place(0.02), right = place(0.17);

  const piano = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'custom', partials: [1, 0.4, 0.16, 0.065, 0.025] },
    envelope: { attack: 0.055, decay: 1.15, sustain: 0.20, release: 3.2 },
    volume: -4,
  }).connect(left);
  const stringFilter = new Tone.Filter(1650, 'lowpass').connect(right);
  const guqin = new Tone.PluckSynth({
    attackNoise: 0.55, dampening: 2050, resonance: 0.83, release: 0.9, volume: -8,
  }).connect(stringFilter);
  const flute = new Tone.Synth({
    oscillator: { type: 'custom', partials: [1, 0.09, 0.045] },
    envelope: { attack: 0.85, decay: 1.05, sustain: 0.54, release: 1.75 },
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
    if (offset === 0 || (bar % 3 === 1 && offset === 9)) {
      const pair = offset === 0 ? [keys[0], keys[2]] : [keys[1]];
      pair.forEach((note, i) => piano.triggerAttackRelease(note, 1.85, time + i * 0.18, i ? 0.38 : 0.48));
    }
    if (offset === (bar % 2 === 0 ? 8 : 13)) {
      guqin.triggerAttackRelease(string, 1.05, time);
    }
    if (offset === (bar % 2 === 0 ? 3 : 5)) {
      const duration = bar % 2 === 0 ? 2.85 : 2.22;
      flute.triggerAttackRelease(bar % 2 === 0 ? first : answer, duration, time, 0.48);
      breath.triggerAttackRelease(duration, time, 0.45);
    }
  }, beat, transport.seconds + 0.12);

  if (transport.state !== 'started') transport.start();
  return () => {
    playing = false;
    transport.clear(event);
    transport.stop();
    [piano, guqin, flute, breath, breathFilter, stringFilter, left, center, right, distance, halo, send, echo, reflected, mix].forEach(node => node.dispose());
  };
}
