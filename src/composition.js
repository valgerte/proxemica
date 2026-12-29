import * as Tone from "tone";

import {
  createPerformance,
  PULSE_SECONDS,
  PULSES_PER_PHRASE,
} from "./performance.js";
import { CONTROL_SECONDS } from "./conductor.js";
import { clamp } from "./modulation.js";
import { planSamples, reentryEvent } from "./sample-sequence.js";
import { stateFor } from "./themes.js";
import { createChannel } from "./mixer.js";
// Piano voicing, open string, and two breaths for each architectural phrase.
const phrases = [
  [["F4", "A4", "E5"], "C4", "G4", "A4"],
  [["E4", "G4", "C5"], "G3", "G4", "E4"],
  [["D4", "F4", "C5"], "A3", "A4", "G4"],
  [["F4", "A4", "D5"], "C4", "G4", "F4"],
  [["E4", "A4", "B4"], "E4", "C5", "B4"],
  [["F4", "A4", "C5"], "C4", "A4", "G4"],
  [["D4", "G4", "B4"], "G3", "G4", "F4"],
  [["E4", "G4", "D5"], "C4", "E4", "G4"],
];

// A damped mineral resonance: a warm fundamental, faint uneven upper modes.
export function createMineralLayer(output) {
  const bed = new Tone.Filter({
    type: "lowpass",
    frequency: 2350,
    Q: 0.4,
  }).connect(output);

  const pan = new Tone.Panner(0.13).connect(bed);

  const modes = [0, -12, -22].map((volume, i) =>
    new Tone.Synth({
      oscillator: { type: "sine" },
      volume: volume - 11,
      envelope: {
        attack: 0.016,
        decay: 0.21,
        sustain: 0.32,
        release: [1.32, 0.62, 0.24][i],
      },
    }).connect(pan),
  );
  const stone = new Tone.Filter({
    type: "bandpass",
    frequency: 1340,
    Q: 0.9,
  }).connect(pan);
  const grain = new Tone.NoiseSynth({
    noise: { type: "white" },
    volume: -15,
    envelope: { attack: 0.002, decay: 0.014, sustain: 0.03, release: 0.012 },
  }).connect(stone);
  return {
    hit(time, note, velocity, accent) {
      const hz = Tone.Frequency(note).toFrequency();
      modes.forEach((voice, i) => voice.triggerAttackRelease(hz * [1, 1.54, 2.37][i], 0.22, time, velocity));
      grain.triggerAttackRelease(0.012, time + 0.067, velocity * 0.7);
    },
    setColor(frequency, time) {
      bed.frequency.setTargetAtTime(frequency, time, 0.18);
    },
    dispose() {
      [bed, ...modes, grain, stone, pan].forEach((node) =>
        node.dispose(),
      );
    },
  };
}

export function createComposition(
  output,
  { onSampleStep, onSampleModulation, onVariation, getSamples = () => [],
    auto = false, autoRandom = false, randomPending = false, repeat = false, exterior = false, parts = 0, live, random = Math.random } = {},
) {
  const mix = new Tone.Volume(-8).connect(output);
  const echo = new Tone.FeedbackDelay({ delayTime: 0.81, feedback: 0.27, wet: 1 });
  const reflected = new Tone.Filter(2200, "lowpass");
  echo.chain(reflected, mix);
  const halo = new Tone.Freeverb({ roomSize: 0.84, dampening: 2050, wet: 1 }).connect(mix);
  const channels = {
    keys: createChannel(mix, echo, halo, -0.22),
    string: createChannel(mix, echo, halo, 0.24),
    breath: createChannel(mix, echo, halo, 0.02),
    mineral: createChannel(mix, echo, halo, 0.12),
  };
  const pianoFilter = new Tone.Filter(2850, "lowpass").connect(channels.keys.input);
  const piano = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "custom", partials: [1, 0.4, 0.16, 0.065, 0.025] },
    envelope: { attack: 0.055, decay: 1.15, sustain: 0.2, release: 3.2 },
    volume: -4,
  }).connect(pianoFilter);
  const chorus=new Tone.Chorus({frequency:.5,delayTime:3.1,depth:.3,wet:.18}).connect(channels.string.input).start();
  const stringFilter = new Tone.Filter(1650, "lowpass").connect(chorus);
  const pad = new Tone.PolySynth(Tone.Synth,{oscillator:{type:"sine"},volume:-22,envelope:{attack:.6,decay:1,sustain:.35,release:2}}).connect(stringFilter);
  const guqin = new Tone.PluckSynth({
    attackNoise: 0.55, dampening: 2050, resonance: 0.83, release: 0.9, volume: -8,
  }).connect(stringFilter);
  const fluteFilter = new Tone.Filter(3600, "lowpass").connect(channels.breath.input);
  const flute = new Tone.Synth({
    oscillator: { type: "custom", partials: [1, 0.09, 0.045] },
    envelope: { attack: 0.65, decay: 1.05, sustain: 0.54, release: 1.35 },
    volume: -8,
  }).connect(fluteFilter);
  const breathFilter = new Tone.Filter({ type: "bandpass", frequency: 1350, Q: 0.65 })
    .connect(channels.breath.input);
  const air=new Tone.Noise({type:"pink",volume:-38,fadeIn:1.4}).connect(breathFilter).start();
  const breath = new Tone.NoiseSynth({
    noise: { type: "white" }, volume: -28,
    envelope: { attack: 0.22, decay: 0.4, sustain: 0.25, release: 0.32 },
  }).connect(breathFilter);
  const mineral = createMineralLayer(channels.mineral.input);
  const transport = Tone.getTransport();
  let requestedBpm = live?.bpm ?? 66;
  transport.bpm.value = requestedBpm;
  transport.position = 0;
  const performance = createPerformance(phrases.length, random, { auto, autoRandom, randomPending, repeat, exterior, parts, live });
  let tick = 0;
  let playing = true;
  let plan = [];
  let frames = [];
  const reentryTraces=new Set(),reentryVoices=new Set();
  const events = { keys: 0, string: 0, breath: 0, mineral: 0, samples: 0 };

  function move(frame, time) {
    const { form, mod, profile } = frame;
    const spread = 1 - form.distance * 0.35;
    const pan = mod.panOffset + profile.pan;
    const character=stateFor(frame.live.preset).character;
    const bright = form.brightness * profile.brightness * mod.filterRatio * character.brightness;
    const echo = clamp(character.echo+(profile.echo-.21)*.35 + mod.spaceOffset * 0.4, 0.02, 0.48);
    const space = clamp(character.halo+(profile.halo-.30)*.35 + form.space * 0.18 + mod.spaceOffset, 0.10, 0.68);
    const set = (id, p, sendFactor) => channels[id].set({
      pan: clamp(p * spread + pan * (id === "string" ? -1 : 1), -0.85, 0.85),
      volume: clamp(form.levels[id] + frame.live.trims[id] + frame.mod.amount*(frame.mod.drift-.5)*4, -60, 0),
      echo: echo * sendFactor, halo: space * sendFactor,
    }, time);
    set("keys", -0.28, 0.82);
    set("string", 0.30, 0.65);
    set("breath", 0.02, 0.94);
    set("mineral", 0.12, 0.44);
    const keysHz = clamp(2850 * bright, 800, 6000);
    const stringHz = clamp(1650 * bright, 500, 4000);
    pianoFilter.frequency.setTargetAtTime(keysHz, time, 0.15);
    stringFilter.frequency.setTargetAtTime(stringHz, time, 0.15);
    fluteFilter.frequency.setTargetAtTime(clamp(3600 * bright, 900, 6500), time, 0.18);
    mineral.setColor(clamp(2350 * bright, 600, 4500), time);
    reflected.frequency.setTargetAtTime(clamp(2200 * bright, 600, 4200), time, 0.18);
    onSampleModulation?.(frame, time);
    return { keysHz, stringHz, echo, space, pan };
  }

  const event = transport.scheduleRepeat((time) => {
    if (!playing) return;
    const frame = performance.tick(tick++);
    if (frame.boundary) {
      plan = planSamples(getSamples(), frame.phraseNumber, frame.profile, frame.form, frame.length, 30/frame.live.bpm);
      if (frame.randomSource === "manual") onVariation?.(frame);
    }
    const targets = move(frame, time);
    const [keys, string, first, answer] = phrases[frame.phraseIndex];
    if (frame.onPulse) {
      const { step, profile, form } = frame;
      const stepSeconds=30/frame.live.bpm;
      const velocity = (0.46 + form.energy * 0.24)*profile.velocity;
      const shift=frame.live.pitch+(profile.noteShift??0);
      const note=n=>Tone.Frequency(n).transpose(shift).toFrequency();
      const permit=()=>frame.live.probability>=1 || random()<frame.live.probability;
      const voiceEvent=(id,steps)=>{
        const reentry=reentryVoices.delete(id);
        return !channels[id].muted&&(reentry||(steps.includes(step)&&permit()));
      };
      if (voiceEvent("keys",profile.keys)) {
        const notes = step === 0 ? [keys[0], keys[2]] : [keys[1],keys[2]];
        const nextStep = profile.keys.find((s) => s > step) ?? frame.length;
        const duration = Math.min(1.85 + frame.mod.amount*(frame.mod.drift-.5)*.4, (nextStep - step) * stepSeconds * frame.live.duration - 0.08);
        notes.forEach((note, i) => piano.triggerAttackRelease(Tone.Frequency(note).transpose(shift).toFrequency(), Math.max(.03,duration), time + i * 0.12, velocity * (i ? 0.8 : 1)));
        events.keys += notes.length;
      }
      if (voiceEvent("string",profile.strings)) {
        const nextStep = profile.strings.find((s) => s > step) ?? frame.length;
        const duration = Math.min(1.05, (nextStep - step) * stepSeconds * frame.live.duration - 0.04);
        guqin.triggerAttackRelease(note(string), Math.max(.03,duration), time, velocity);
        pad.triggerAttackRelease([note(keys[0]),note(keys[1])],Math.max(.25,Math.min(1.7,duration*1.6)),time+.04,.52);
        // The plucked voice answers in a lower register.
        if(duration>.3)guqin.triggerAttackRelease(note(keys[0]),Math.max(.06,duration*.38),time+.18,velocity*.58);
        events.string++;
      }
      if (voiceEvent("breath",profile.breaths)) {
        const nextStep = profile.breaths.find((s) => s > step) ?? frame.length;
        const duration = Math.min(profile.duration, (nextStep - step) * stepSeconds * frame.live.duration - 0.04);
        flute.triggerAttackRelease(note(step === profile.breaths[0] ? first : answer), Math.max(.03,duration), time, velocity);
        breath.triggerAttackRelease(Math.max(.03,duration), time, velocity);
        events.breath++;
      }
      if (voiceEvent("mineral",profile.mineral)) {
        mineral.hit(time, note(keys[0]), velocity, frame.phraseNumber % 4 === 2 && step === profile.mineral[0]);
        events.mineral++;
      }
      // Merge the requested re-entry into the already scheduled cycle. Do not
      // trigger twice if the trace already has an event on this same step.
      for(const id of reentryTraces){
        const enabled=getSamples(),sample=enabled.find(s=>s.id===id);
        if(sample&&!plan.some(e=>e.id===id&&e.step===step)){
          const event=reentryEvent(sample,step,frame.length,stepSeconds,enabled.length);
          if(event){
            // The audible re-entry takes priority over a later overlapping
            // event of this same trace, but leaves every other trace intact.
            plan=plan.filter(e=>e.id!==id||e.step<=step||e.step>=step+Math.ceil(event.seconds/stepSeconds));
            plan=[...plan,event].sort((a,b)=>a.step-b.step);
          }
        }
      }
      reentryTraces.clear();
      for (const sample of plan.filter((item) => item.step === step)) {
        if (onSampleStep?.(sample, frame, time)) events.samples++;
      }
    }
    frames.push({ ...frame, time, targets, plan, events: { ...events } });
    if (frames.length > 40) frames.shift();
  }, "16i", "16i");

  transport.start("+0.06");
  return {
    randomize: () => performance.randomize(),
    setAuto: (value) => performance.setAuto(value),
    setAutoRandom: (value) => performance.setAutoRandom(value),
    setContext: (context) => performance.setContext(context),
    setLiveSettings: (settings) => {
      performance.setLiveSettings(settings);
      // TickParam tempo ramps can invalidate the transport tick timeline when
      // several unrelated UI controls update together. Only write a new BPM
      // when it really changes, as a single future timestamped event.
      if(settings.bpm!==requestedBpm){requestedBpm=settings.bpm;transport.bpm.setValueAtTime(requestedBpm,Tone.now()+.05);}
    },
    setRepeat: value=>performance.setRepeat(value),
    resetVariation: ()=>performance.resetVariation(),
    mute(id,value){
      const ch=channels[id];if(!ch)return;
      if(ch.muted&&!value)reentryVoices.add(id);
      if(value)reentryVoices.delete(id);
      ch.mute(value);
    },
    reenterTrace(id){reentryTraces.add(id);},
    cancelTrace(id){reentryTraces.delete(id);},
    snapshot() {
      const now = Tone.immediate();
      const frame = frames.findLast((entry) => entry.time <= now) ?? null;
      return {
        frame, levels: Object.fromEntries(Object.entries(channels).map(([id, ch]) => [id, ch.level()])),
        muted: Object.fromEntries(Object.entries(channels).map(([id, ch]) => [id, ch.muted])),
      };
    },
    stop() {
      if (!playing) return;
      playing = false;
      transport.clear(event);
      transport.stop();
      transport.position = 0;
      frames = [];
      mineral.dispose();
      [piano, pianoFilter, pad, guqin, stringFilter, chorus, flute, fluteFilter, breath, air, breathFilter,
        echo, reflected, halo, mix].forEach((node) => node.dispose());
      Object.values(channels).forEach((channel) => channel.dispose());
    },
  };
}
