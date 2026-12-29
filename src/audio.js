import * as Tone from "tone";
import { sampleWindow } from "./performance.js";
import { sampleMix } from "./sample-sequence.js";
import { levelOf } from "./mixer.js";

class SampleChannel {
  constructor(buffer, output, space, controls) {
    this.player = new Tone.Player(buffer);
    this.filter = new Tone.Filter(controls.filter, "lowpass");
    this.delay = new Tone.FeedbackDelay(0.45, 0.25);
    this.dry = new Tone.Gain(1 - controls.reverb).connect(output);
    this.space = new Tone.Gain(controls.reverb).connect(space);
    this.pan = new Tone.Panner(controls.pan);
    this.volume = new Tone.Volume(controls.volume);
    this.player.chain(this.filter, this.delay, this.pan, this.volume);
    this.volume.fan(this.dry, this.space);
    this.player.playbackRate = controls.rate;
    this.player.loop = controls.loop;
    this.delay.wet.value = controls.delay;
  }
  setMix(c, time = Tone.now()) {
    this.filter.frequency.setTargetAtTime(c.filter, time, 0.09);
    this.delay.wet.setTargetAtTime(c.delay, time, 0.12);
    this.dry.gain.setTargetAtTime(1 - c.reverb, time, 0.12);
    this.space.gain.setTargetAtTime(c.reverb, time, 0.12);
    this.pan.pan.setTargetAtTime(c.pan, time, 0.08);
    this.volume.volume.setTargetAtTime(c.volume, time, 0.09);
  }
  dispose() {
    [this.player, this.filter, this.delay, this.pan, this.volume, this.dry, this.space].forEach((node) => node.dispose());
  }
}

export class SoundEngine {
  constructor() {
    this.voices = new Map();
    this.loading = new Map();
    this.epoch = 0;
    this.master = new Tone.Volume(-5).toDestination();
    this.limiter = new Tone.Limiter(-2).connect(this.master);
    this.scoreBus = new Tone.Gain(0).connect(this.limiter);
    this.previewBus = new Tone.Gain(0).connect(this.limiter);
    // Two shared reverbs, with independent per-take send levels. The effect
    // tails remain isolated between preview and score, while CPU use does
    // not grow by a full stereo reverb for every recording.
    this.scoreSpace = new Tone.Freeverb({ roomSize: 0.78, dampening: 2800, wet: 1 }).connect(this.scoreBus);
    this.previewSpace = new Tone.Freeverb({ roomSize: 0.78, dampening: 2800, wet: 1 }).connect(this.previewBus);
    this.masterMeter = new Tone.Meter({ channelCount: 2, smoothing: 0.65 });
    this.sampleMeter = new Tone.Meter({ channelCount: 2, smoothing: 0.65 });
    this.master.connect(this.masterMeter);
    this.scoreBus.connect(this.sampleMeter);
    this.muted = false;
    this.samplesMuted = false;
    this.samplesTrim = 0;
    this.scoreRunning = false;
    this.active = new Map();
  }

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
      score = new SampleChannel(buffer, this.scoreBus, this.scoreSpace, controls);
    } catch (error) {
      preview.dispose();
      throw error;
    }
    const voice = { preview, score, duration: buffer.duration, controls };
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
    this.scoreRunning = true;
    this.updateScoreGain(0.04);
  }

  playAt(event, frame, time) {
    const voice = this.voices.get(event.id);
    if (!voice || !this.scoreRunning) return false;
    const player = voice.score.player;
    const window = sampleWindow(voice.duration, voice.controls, event.seconds);
    if (window.sourceSeconds <= 0) return false;
    player.playbackRate = voice.controls.rate;
    player.loop = voice.controls.loop;
    player.fadeIn = window.fade;
    player.fadeOut = window.fade;
    voice.score.setMix(sampleMix(voice.controls, event, frame), time);
    player.start(time, 0, window.sourceSeconds);
    this.active.set(event.id, { event, until: time + window.audibleSeconds });
    return true;
  }

  modulate(frame, time) {
    for (const [id, active] of this.active) {
      const voice = this.voices.get(id);
      if (!voice || active.until <= time) {
        this.active.delete(id);
        continue;
      }
      voice.score.setMix(sampleMix(voice.controls, active.event, frame), time);
    }
  }

  stop() {
    this.epoch++;
    this.scoreRunning = false;
    this.scoreBus.gain.rampTo(0, 0.025);
    this.previewBus.gain.rampTo(0, 0.025);
    this.active.clear();
    for (const voice of this.voices.values()) {
      voice.preview.player.stop();
      voice.score.player.stop();
    }
  }

  playing(id) { return this.voices.get(id)?.preview.player.state === "started"; }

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
    return { master: levelOf(this.masterMeter), samples: levelOf(this.sampleMeter) };
  }

  dispose() {
    this.stop();
    this.loading.clear();
    for (const id of [...this.voices.keys()]) this.delete(id);
    [this.scoreSpace, this.previewSpace, this.scoreBus, this.previewBus, this.sampleMeter, this.masterMeter, this.limiter, this.master].forEach((node) => node.dispose());
  }
}
