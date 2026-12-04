import * as Tone from 'tone';

const beat = 0.6;
// Eight 16-beat phrases follow the eight architectural stages.
const phrases = [
  ['E5', 'A4'], ['D5', 'B4', 'A4'], ['A4', 'E5'],
  ['G4', 'D5', 'E5'], ['B4', 'A4'], ['D5', 'G4', 'B4'],
  ['E5', 'B4', 'D5'], ['A4', 'D5'],
];
const entrances = [[0, 9], [1, 7, 12], [0, 10], [2, 8, 13]];

export function createComposition(output, onStage, initialStage = 1) {
  const volume = new Tone.Volume(-15).connect(output);
  const pan = new Tone.Panner(0).connect(volume);
  const glass = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.065, decay: 0.4, sustain: 0.48, release: 1.65 },
  }).connect(pan);
  // A faint octave catches the attack, then fades before the body of the note.
  const gleam = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.045, decay: 0.12, sustain: 0.08, release: 0.28 },
    volume: -19,
  }).connect(pan);
  const airBand = new Tone.Filter({ type: 'bandpass', frequency: 1400, Q: 0.55 }).connect(volume);
  const air = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.75, decay: 0.32, sustain: 0.15, release: 1.05 },
    volume: -20,
  }).connect(airBand);

  const transport = Tone.getTransport();
  let pulse = (initialStage - 1) * 16;
  let notes = phrases[initialStage - 1];
  let playing = true;
  const event = transport.scheduleRepeat(time => {
    const bar = Math.floor(pulse / 16);
    const offset = pulse++ % 16;
    if (offset === 0) {
      notes = phrases[bar] ?? phrases[Math.floor(Math.random() * phrases.length)];
      if (bar < phrases.length && bar + 1 > initialStage) {
        Tone.getDraw().schedule(() => { if (playing) onStage(bar + 1); }, time);
      }
    }
    const index = entrances[bar % entrances.length].indexOf(offset);
    if (index >= 0) {
      const note = notes[index % notes.length];
      pan.pan.rampTo([-.16, .15, .02][index], 0.18, time);
      glass.triggerAttackRelease(note, 0.46, time, index === 0 ? 0.56 : 0.42);
      gleam.triggerAttackRelease(Tone.Frequency(note).toFrequency() * 2, 0.15, time, 0.45);
    }
    if (offset === 4 && bar % 3 !== 2) air.triggerAttackRelease(0.96, time, 0.55);
  }, beat, transport.seconds + 0.12);

  if (transport.state !== 'started') transport.start();
  return () => {
    playing = false;
    transport.clear(event);
    transport.stop();
    [glass, gleam, air, airBand, pan, volume].forEach(node => node.dispose());
  };
}
