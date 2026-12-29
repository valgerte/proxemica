import * as Tone from "tone";
import { sampleWindow } from "./performance.js";
import { sampleMix } from "./sample-sequence.js";
import { levelOf } from "./mixer.js";
import { TRACE_THEMES, traceMotif } from "./themes.js";

class SampleChannel {
  constructor(buffer, output, space, controls, measure=false) {
    this.player = new Tone.Player(buffer);
    this.filter = new Tone.Filter({frequency:controls.filter,type:"lowpass",Q:controls.resonance??.7});
    this.delay = new Tone.FeedbackDelay(0.45, 0.25);
    this.dry = new Tone.Gain(1 - controls.reverb).connect(output);
    this.space = new Tone.Gain(controls.reverb).connect(space);
    this.pan = new Tone.Panner(controls.pan);
    this.volume = new Tone.Volume(controls.volume);
    this.player.chain(this.filter, this.delay, this.pan, this.volume);
    this.grains = new Tone.GrainPlayer({url:buffer,grainSize:.16,overlap:.04}).connect(this.filter);
    this.theme = new Tone.PolySynth({voice:Tone.Synth,maxPolyphony:4,options:{oscillator:{type:"sine"},volume:-10,envelope:{attack:.025,decay:.19,sustain:.3,release:.22}}}).connect(this.filter);
    this.gate = new Tone.Gain(1); this.volume.connect(this.gate); this.gate.fan(this.dry,this.space);
    if(measure){this.meter=new Tone.Meter({channelCount:2,smoothing:.5});this.gate.connect(this.meter);}
    this.player.playbackRate = controls.rate;
    this.player.loop = controls.loop;
    this.delay.wet.value = controls.delay;
  }
  setMix(c, time = Tone.now()) {
    this.filter.frequency.setTargetAtTime(c.filterOn===false?18000:c.filter, time, 0.09);
    this.filter.Q.setTargetAtTime(c.resonanceOn===false?.1:(c.resonance??.7),time,.12);
    this.delay.wet.setTargetAtTime(c.delayOn===false?0:c.delay, time, 0.12);
    this.dry.gain.setTargetAtTime(1 - (c.reverbOn===false?0:c.reverb), time, 0.12);
    this.space.gain.setTargetAtTime(c.reverbOn===false?0:c.reverb, time, 0.12);
    this.pan.pan.setTargetAtTime(c.panOn===false?0:c.pan, time, 0.08);
    this.volume.volume.setTargetAtTime(c.volume, time, 0.09);
  }
  dispose() {
    [this.theme, this.grains, this.player, this.filter, this.delay, this.pan, this.volume, this.gate, this.dry, this.space,this.meter].forEach((node) => node?.dispose());
  }
}

export class SoundEngine {
  constructor() {
    this.voices = new Map();
    this.loading = new Map();
    this.epoch = 0;
    this.playbackGate=new Tone.Gain(0).toDestination();
    this.master = new Tone.Volume(-5).connect(this.playbackGate);
    this.limiter = new Tone.Limiter(-2).connect(this.master);
    this.compressor = new Tone.Compressor({threshold:-14,ratio:2,attack:.02,release:.25}).connect(this.limiter);
    this.masterPan = new Tone.Panner(0).connect(this.compressor);
    this.masterReverb = new Tone.Freeverb({roomSize:.75,dampening:2800,wet:0}).connect(this.masterPan);
    this.masterDelay = new Tone.FeedbackDelay({delayTime:.45,feedback:.22,wet:0}).connect(this.masterReverb);
    this.input = new Tone.Filter({frequency:18000,type:"lowpass",Q:.7}).connect(this.masterDelay);
    this.fft = new Tone.FFT(256); this.playbackGate.connect(this.fft);
    this.scoreBus = new Tone.Gain(0).connect(this.input);
    this.previewBus = new Tone.Gain(0).connect(this.input);
    // Two shared reverbs, with independent per-take send levels. The effect
    // tails remain isolated between preview and score, while CPU use does
    // not grow by a full stereo reverb for every recording.
    this.scoreSpace = new Tone.Freeverb({ roomSize: 0.78, dampening: 2800, wet: 1 }).connect(this.scoreBus);
    this.previewSpace = new Tone.Freeverb({ roomSize: 0.78, dampening: 2800, wet: 1 }).connect(this.previewBus);
    this.masterMeter = new Tone.Meter({ channelCount: 2, smoothing: 0.65 });
    this.sampleMeter = new Tone.Meter({ channelCount: 2, smoothing: 0.65 });
    this.playbackGate.connect(this.masterMeter);
    this.scoreBus.connect(this.sampleMeter);
    this.muted = false;
    this.samplesMuted = false;
    this.samplesTrim = 0;
    this.scoreRunning = false;
    this.active = new Map();
  }

  canAutoplay() { return Tone.getContext().state === "running"; }
  async ready() { await Tone.start(); }

  async decode(blob) {
    return Tone.getContext().rawContext.decodeAudioData(await blob.arrayBuffer());
  }

  async add(sample, decodedBuffer = null) {
    const existing = this.voices.get(sample.id);
    if (existing) return existing.duration;
    const inflight = this.loading.get(sample.id);
    if (inflight) {
      inflight.sample = sample;
      return inflight.task;
    }
    const token = { sample, decodedBuffer, task: null };
    this.loading.set(sample.id, token);
    token.task = this.createVoice(sample.id, token);
    try {
      return await token.task;
    } finally {
      if (this.loading.get(sample.id) === token) this.loading.delete(sample.id);
    }
  }

  async createVoice(id, token) {
    const buffer = token.decodedBuffer ?? await this.decode(token.sample.blob);
    // Deletion during decoding must never resurrect a removed voice.
    if (this.loading.get(id) !== token) return null;
    const controls = { ...token.sample.controls };
    const preview = new SampleChannel(buffer, this.previewBus, this.previewSpace, controls);
    let score;
    try {
      score = new SampleChannel(buffer, this.scoreBus, this.scoreSpace, controls,true);
    } catch (error) {
      preview.dispose();
      throw error;
    }
    const voice = { preview, score, duration: buffer.duration, controls, buffer, enabled: token.sample.enabled !== false, auto: Boolean(token.sample.auto) };
    score.theme.set({oscillator:{type:TRACE_THEMES[token.sample.part]?.wave??"sine"},envelope:{attack:.018 + token.sample.part*.008}});
    this.voices.set(id, voice);
    this.update(token.sample);
    return buffer.duration;
  }

  has(id) { return this.voices.has(id); }

  update(sample) {
    const inflight = this.loading.get(sample.id);
    if (inflight) inflight.sample = sample;
    const voice = this.voices.get(sample.id);
    if (!voice) return;
    const c = voice.controls = { ...sample.controls };
    voice.auto=Boolean(sample.auto); voice.enabled=sample.enabled!==false;
    voice.score.gate.gain.rampTo(voice.enabled?1:0,.04);
    const player = voice.preview.player;
    player.playbackRate = c.rate;
    player.loop = c.loop;
    const fade = Math.max(0, Math.min(c.fade, (voice.duration / c.rate) * 0.2));
    player.fadeIn = fade;
    player.fadeOut = fade;
    voice.preview.setMix(c);
    // Score rate/loop are changed only for the next event, never mid-slot.
    if (!this.active.has(sample.id)) voice.score.setMix(c);
  }

  async toggle(sample) {
    const epoch = this.epoch;
    await this.ready();
    // Stop or delete invalidates any queued preview.
    if (epoch !== this.epoch) return false;
    await this.add(sample);
    const voice = this.voices.get(sample.id);
    if (epoch !== this.epoch || !voice) return false;
    const { player } = voice.preview;
    this.previewBus.gain.rampTo(1, 0.025);
    if (player.state === "started") player.stop();
    else player.start();
    return true;
  }

  cancelPreview() {
    this.epoch++;
    this.previewBus.gain.rampTo(0, 0.025);
    for (const voice of this.voices.values()) voice.preview.player.stop();
  }

  beginScore() {
    this.scoreRunning = true; this.playbackGate.gain.rampTo(1,.05);
    this.updateScoreGain(0.04);
  }

  playAt(event, frame, time) {
    const voice = this.voices.get(event.id);
    if (!voice || !voice.enabled || !this.scoreRunning) return false;
    const c=voice.controls;
    const granular = c.grain || (c.pitchOn!==false && c.pitch !== 0);
    const player = granular ? voice.score.grains : voice.score.player;
    const direction = Boolean(c.reverse);
    if (voice.score.direction !== direction) {
      // Copy before reversal: original and preview always retain the original buffer.
      const source=voice.buffer;
      const data=Tone.getContext().rawContext.createBuffer(source.numberOfChannels,source.length,source.sampleRate);
      for(let i=0;i<source.numberOfChannels;i++) {
        const channel=Float32Array.from(source.getChannelData(i));
        if(direction) channel.reverse(); data.copyToChannel(channel,i);
      }
      voice.score.player.buffer.set(data); voice.score.grains.buffer.set(data); voice.score.direction=direction;
    }
    const window = sampleWindow(voice.duration, voice.controls, event.seconds);
    if (window.sourceSeconds <= 0) return false;
    player.playbackRate = voice.controls.rate;
    player.loop = voice.controls.loop;
    if (granular) { player.detune=(c.pitchOn===false?0:c.pitch)*100; player.grainSize=.14; }
    else { player.fadeIn=window.fade; player.fadeOut=window.fade; }
    voice.score.setMix(sampleMix(c, event, frame, voice.auto), time);
    const offset=Math.min(voice.duration*.8,Math.max(0,voice.duration*c.offset));
    const duration=Math.min(window.sourceSeconds, c.loop?window.sourceSeconds:Math.max(.001,voice.duration-offset));
    player.start(time,offset,granular?duration/c.rate:duration);
    const motif=traceMotif(event.part,event.seq,frame.live.pitch+(frame.profile.noteShift??0),event.seconds);
    // The sample and original motif share this trace's own effect chain and
    // mute gate. No other trace is affected by its switch.
    for(const n of motif)voice.score.theme.triggerAttackRelease(Tone.Frequency(n.midi,"midi").toFrequency(),n.duration,time+n.onset,n.velocity);
    this.active.set(event.id, { event, until: time + Math.max(window.audibleSeconds,event.seconds) });
    return true;
  }

  modulate(frame, time) {
    for (const [id, active] of this.active) {
      const voice = this.voices.get(id);
      if (!voice || active.until <= time) {
        this.active.delete(id);
        continue;
      }
      voice.score.setMix(sampleMix(voice.controls, active.event, frame, voice.auto), time);
    }
  }

  stop() {
    this.epoch++;
    this.scoreRunning = false;
    this.playbackGate.gain.rampTo(0,.05);
    this.scoreBus.gain.rampTo(0, 0.025);
    this.previewBus.gain.rampTo(0, 0.025);
    this.active.clear();
    for (const voice of this.voices.values()) {
      voice.preview.player.stop();
      voice.score.player.stop(); voice.score.grains.stop(); voice.score.theme.releaseAll();
    }
  }

  setTraceEnabled(id,value) {
    const voice=this.voices.get(id); if(!voice)return;
    voice.enabled=Boolean(value);
    voice.score.gate.gain.rampTo(value?1:0,.04);
    if(!value){const at=Tone.now()+.05;voice.score.player.stop(at);voice.score.grains.stop(at);voice.score.theme.releaseAll(at);this.active.delete(id);}
  }
  setMaster(c) {
    if(!c) return;
    this.input.frequency.rampTo(c.filterOn===false?18000:c.filter,.12); this.input.Q.rampTo(c.resonanceOn===false?.1:c.resonance,.12);
    this.masterPan.pan.rampTo(c.panOn===false?0:c.pan,.12); this.masterDelay.wet.rampTo(c.delayOn===false?0:c.delay,.12);
    this.masterReverb.wet.rampTo(c.reverbOn===false?0:c.reverb,.12); this.master.volume.rampTo(c.volume,.12);
  }
  playing(id) { return this.voices.get(id)?.preview.player.state === "started"; }
  traceLevel(id){
    const voice=this.voices.get(id);
    return voice?.enabled&&voice.score.meter&&!this.muted&&!this.samplesMuted&&this.scoreRunning?levelOf(voice.score.meter):-90;
  }

  delete(id) {
    // Includes the case where a pending decode has not created a voice yet.
    this.loading.delete(id);
    this.active.delete(id);
    this.epoch++;
    const voice = this.voices.get(id);
    if (!voice) return;
    voice.preview.dispose();
    voice.score.dispose();
    this.voices.delete(id);
  }

  setMuted(value) {
    this.muted = Boolean(value);
    this.master.mute = this.muted;
  }

  muteSamples(value) {
    this.samplesMuted = Boolean(value);
    this.updateScoreGain(0.03);
  }

  setSamplesTrim(value) {
    this.samplesTrim = Number.isFinite(value) ? Math.min(0, Math.max(-24, value)) : 0;
    this.updateScoreGain(0.08);
  }

  updateScoreGain(seconds) {
    this.scoreBus.gain.rampTo(this.scoreRunning && !this.samplesMuted ? Tone.dbToGain(this.samplesTrim) : 0, seconds);
  }

  levels() {
    const spectrum=Array.from(this.fft.getValue());
    const band=(a,b)=>{const values=spectrum.slice(a,b).filter(Number.isFinite);return values.length?Math.max(-90,values.reduce((sum,n)=>sum+n,0)/values.length):-90};
    return {master:levelOf(this.masterMeter),samples:levelOf(this.sampleMeter),bass:band(0,8),mid:band(8,70),high:band(70,256)};
  }

  closeForNavigation() {
    this.epoch++; this.scoreRunning=false; this.loading.clear();
    // Closing the audio context releases native processing without blocking
    // pagehide on individual scheduled sources.
    try { Promise.resolve(Tone.getContext().close()).catch(()=>{}); } catch { /* document teardown owns the context */ }
  }
  dispose() {
    this.stop();
    this.loading.clear();
    for (const id of [...this.voices.keys()]) this.delete(id);
    [this.scoreSpace, this.previewSpace, this.scoreBus, this.previewBus, this.sampleMeter, this.masterMeter, this.fft,this.input,this.masterDelay,this.masterReverb,this.masterPan,this.compressor,this.limiter, this.master,this.playbackGate].forEach((node) => node.dispose());
  }
}
