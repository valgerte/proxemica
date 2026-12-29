import * as Tone from "tone";

import {
  createPerformance,
} from "./performance.js";
import { clamp } from "./modulation.js";
import { planSamples, reentryEvent } from "./sample-sequence.js";
import { createChannel } from "./mixer.js";
import { HARMONY, SOUND_DESIGN, planVoiceEvents, midiHz, mixTargets } from "./score.js";
// A damped mineral resonance: a warm fundamental, faint uneven upper modes.
export function createMineralLayer(output) {
  const bed = new Tone.Filter({
    type: "lowpass",
    frequency: 3300,
    Q: 0.4,
  }).connect(output);

  const pan = new Tone.Panner(0.13).connect(bed);

  const modes = [0, -12, -22].map((volume, i) =>
    new Tone.Synth({
      oscillator: { type: "sine" },
      volume: volume - 5,
      envelope: {
        attack: 0.003,
        decay: 0.11,
        sustain: 0.1,
        release: [0.26, 0.18, 0.12][i],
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
    volume: -12,
    envelope: { attack: 0.002, decay: 0.014, sustain: 0.03, release: 0.012 },
  }).connect(stone);
  return {
    hit(time, note, velocity, accent) {
      const hz = note;
      modes.forEach((voice, i) => voice.triggerAttackRelease(hz * [1, 1.54, 2.37][i], accent ? .16 : .08, time, velocity * (accent ? 1 : .72)));
      grain.triggerAttackRelease(accent ? .028 : .014, time + .008, velocity * (accent ? .8 : .58));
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
  const mix = new Tone.Volume(-2).connect(output);
  const echo = new Tone.PingPongDelay({ delayTime: 60/((live?.bpm??64)*2)*1.5, feedback: 0.23, wet: 1 });
  const reflected = new Tone.Filter(2200, "lowpass");
  echo.chain(reflected, mix);
  const halo = new Tone.Freeverb({ roomSize: 0.76, dampening: 2900, wet: 1 }).connect(mix);
  const channels = {
    keys: createChannel(mix, echo, halo, SOUND_DESIGN.keys.pan),
    string: createChannel(mix, echo, halo, SOUND_DESIGN.string.pan),
    breath: createChannel(mix, echo, halo, SOUND_DESIGN.breath.pan),
    mineral: createChannel(mix, echo, halo, SOUND_DESIGN.mineral.pan),
  };
  const design=SOUND_DESIGN;
  const pianoFilter = new Tone.Filter(design.keys.filter,"lowpass").connect(channels.keys.input);
  const piano = new Tone.PolySynth({voice:Tone.Synth,maxPolyphony:8,options:{
    oscillator:{type:"custom",partials:design.keys.partials},
    envelope:design.keys.envelope,volume:design.keys.level,
  }}).connect(pianoFilter);
  const chorus=new Tone.Chorus({frequency:.32,delayTime:2.4,depth:.20,wet:.12}).connect(channels.string.input).start();
  const stringFilter = new Tone.Filter(design.string.filter,"lowpass").connect(chorus);
  const bass = new Tone.Synth({
    oscillator:{type:"custom",partials:design.string.partials},
    envelope:design.string.envelope,volume:design.string.level,
  }).connect(stringFilter);
  const guqin = new Tone.PluckSynth({
    attackNoise:.42,dampening:1600,resonance:.78,release:.42,volume:-15,
  }).connect(stringFilter);
  const fluteFilter = new Tone.Filter(design.breath.filter,"lowpass").connect(channels.breath.input);
  const flute = new Tone.Synth({
    oscillator:{type:"custom",partials:design.breath.partials},
    envelope:design.breath.envelope,volume:design.breath.level,
  }).connect(fluteFilter);
  const breathFilter = new Tone.Filter({type:"bandpass",frequency:1650,Q:.72}).connect(channels.breath.input);
  const breath = new Tone.NoiseSynth({
    noise:{type:"pink"},volume:-25,
    envelope:{attack:.25,decay:.35,sustain:.16,release:.45},
  }).connect(breathFilter);
  const mineral = createMineralLayer(channels.mineral.input);
  const transport = Tone.getTransport();
  let requestedBpm = live?.bpm ?? 66;
  transport.bpm.value = requestedBpm;
  transport.position = 0;
  const performance = createPerformance(HARMONY.length, random, { auto, autoRandom, randomPending, repeat, exterior, parts, live });
  let tick = 0;
  let playing = true;
  let duckUntil=0;
  let plan = [];
  let frames = [];
  const reentryTraces=new Set(),reentryVoices=new Set();
  const events = { keys: 0, string: 0, breath: 0, mineral: 0, samples: 0 };

  function move(frame, time) {
    const targets=mixTargets(frame);
    mix.volume.setTargetAtTime(time<duckUntil?-4.5:-2,time,time<duckUntil?.045:.22);
    for(const [id,mix] of Object.entries(targets.channels))channels[id].set(mix,time);
    pianoFilter.frequency.setTargetAtTime(targets.channels.keys.filter,time,.15);
    stringFilter.frequency.setTargetAtTime(targets.channels.string.filter,time,.15);
    fluteFilter.frequency.setTargetAtTime(targets.channels.breath.filter,time,.18);
    mineral.setColor(targets.channels.mineral.filter,time);
    reflected.frequency.setTargetAtTime(targets.reflection,time,.18);
    onSampleModulation?.(frame,time);
    return targets;
  }

  const event = transport.scheduleRepeat((time) => {
    if (!playing) return;
    const frame = performance.tick(tick++);
    if (frame.boundary) {
      plan = planSamples(getSamples(), frame.phraseNumber, frame.profile, frame.form, frame.length, 30/frame.live.bpm, frame.mod.amount);
      if (frame.randomSource === "manual") onVariation?.(frame);
    }
    const targets = move(frame, time);
    if (frame.onPulse) {
      const { step } = frame;
      const stepSeconds=30/frame.live.bpm;
      const muted=Object.fromEntries(Object.entries(channels).map(([id,ch])=>[id,ch.muted]));
      for(const n of planVoiceEvents(frame,{muted,reentry:reentryVoices})){
        const at=time+n.onset, hz=midiHz(n.midi);
        if(n.id==="keys")piano.triggerAttackRelease(hz,n.duration,at,n.velocity);
        else if(n.id==="string"){
          if(n.kind==="pluck")guqin.triggerAttackRelease(hz,n.duration,at,n.velocity);
          else bass.triggerAttackRelease(hz,n.duration,at,n.velocity);
        }else if(n.id==="breath"){
          flute.triggerAttackRelease(hz,n.duration,at,n.velocity);
          breath.triggerAttackRelease(n.duration,at,n.velocity*.65);
        }else mineral.hit(at,hz,n.velocity,n.kind==="accent");
        events[n.id]++;
      }
      reentryVoices.clear();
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
        const next=plan.find(item=>item.id===sample.id&&item.step>step);
        const seconds=Math.min(sample.seconds,((next?.step??frame.length)-step)*stepSeconds);
        const result=onSampleStep?.({...sample,seconds},frame,time);
        if (result) {
          const audible=Number.isFinite(result.audibleSeconds)?Math.min(seconds,result.audibleSeconds):seconds;
          // Replace the planned duration with the actual audio duration, without
          // modifying the shared plan in earlier lookahead frames.
          plan=plan.map(e=>e===sample?{...e,seconds:audible}:e);
          events.samples++;
          duckUntil=Math.max(duckUntil,time+Math.min(audible,1.3));
          mix.volume.setTargetAtTime(-4.5,time,.045);
        }else{
          // A deleted, muted or not-yet-loaded trace is not a sounding event.
          plan=plan.filter(e=>e!==sample);
        }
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
      if(Number.isFinite(settings.bpm)&&settings.bpm!==requestedBpm){
        requestedBpm=clamp(settings.bpm,48,120);
        const at=Tone.now()+.05;
        transport.bpm.setValueAtTime(requestedBpm,at);
        echo.delayTime.setTargetAtTime(45/requestedBpm,at,.25);
      }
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
      mix.volume.rampTo(-90,.035);
      // Let the bus fade before destroying nodes; a new instance owns its
      // own channels, so this cleanup cannot touch the new score.
      setTimeout(()=>{
      mineral.dispose();
      [piano, pianoFilter, bass, guqin, stringFilter, chorus, flute, fluteFilter, breath, breathFilter,
        echo, reflected, halo, mix].forEach((node) => node.dispose());
      Object.values(channels).forEach((channel) => channel.dispose());
      },90);
    },
  };
}
