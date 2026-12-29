import * as Tone from "tone";
import { sampleWindow } from "./performance.js";

export class SoundEngine {
  constructor() {
    this.voices = new Map();
    this.loading = new Map();
    this.master = new Tone.Volume(-6).toDestination();
    this.limiter = new Tone.Limiter(-2).connect(this.master);
    this.muted = false;
  }

  async ready() {
    await Tone.start();
  }

  async add(sample) {
    if (this.voices.has(sample.id)) return this.voices.get(sample.id).duration;
    if (this.loading.has(sample.id)) return this.loading.get(sample.id);
    // Deduplicate decoding if the record is saved while the score is starting.
    const task = this.createVoice(sample);
    this.loading.set(sample.id, task);
    try {
      return await task;
    } finally {
      this.loading.delete(sample.id);
    }
  }

  async createVoice(sample) {
    const bytes = await sample.blob.arrayBuffer();
    const buffer = await Tone.getContext().rawContext.decodeAudioData(bytes);
    const player = new Tone.Player(buffer);
    const scorePlayer = new Tone.Player(buffer);
    const filter = new Tone.Filter(sample.controls.filter, "lowpass");
    const delay = new Tone.FeedbackDelay("8n", 0.25);
    const reverb = new Tone.Reverb({ decay: 3, wet: sample.controls.reverb });
    const pan = new Tone.Panner(sample.controls.pan);
    const volume = new Tone.Volume(sample.controls.volume);
    player.connect(filter);
    scorePlayer.connect(filter);
    filter.chain(delay, reverb, pan, volume, this.limiter);
    this.voices.set(sample.id, {
      player,
      scorePlayer,
      filter,
      delay,
      reverb,
      pan,
      volume,
      duration: buffer.duration,
    });
    this.update(sample);
    return buffer.duration;
  }

  update(sample) {
    const voice = this.voices.get(sample.id);
    if (!voice) return;
    const c = sample.controls;
    voice.controls = { ...c };
    for (const player of [voice.player, voice.scorePlayer]) {
      player.playbackRate = c.rate;
      player.loop = c.loop;
    }
    const previewFade = Math.max(
      0,
      Math.min(c.fade, (voice.duration / c.rate) * 0.2),
    );
    voice.player.fadeIn = previewFade;
    voice.player.fadeOut = previewFade;
    voice.filter.frequency.rampTo(c.filter, 0.1);
    voice.delay.wet.rampTo(c.delay, 0.1);
    voice.reverb.wet.rampTo(c.reverb, 0.1);
    voice.pan.pan.rampTo(c.pan, 0.1);
    voice.volume.volume.rampTo(c.volume, 0.1);
  }

  async toggle(sample) {
    await this.ready();
    await this.add(sample);
    const { player } = this.voices.get(sample.id);
    if (player.state === "started") player.stop();
    else player.start();
  }

  playAt(id, time, slotSeconds = 2.4) {
    const voice = this.voices.get(id);
    if (!voice) return false;
    const player = voice.scorePlayer;
    const window = sampleWindow(voice.duration, voice.controls, slotSeconds);
    if (window.sourceSeconds <= 0) return false;
    // Do not let a long take run freely over successive musical phrases.
    // Preview is independent, so auditioning a take never disrupts this grid.
    player.fadeIn = window.fade;
    player.fadeOut = window.fade;
    player.start(time, 0, window.sourceSeconds);
    return true;
  }

  stop() {
    for (const voice of this.voices.values()) {
      // Cancel scheduled starts too, not only currently audible sources.
      voice.player.stop();
      voice.scorePlayer.stop();
    }
  }

  playing(id) {
    return this.voices.get(id)?.player.state === "started";
  }

  delete(id) {
    const voice = this.voices.get(id);
    if (!voice) return;
    for (const node of Object.values(voice)) node?.dispose?.();
    this.voices.delete(id);
  }

  mute() {
    this.muted = !this.muted;
    this.master.mute = this.muted;
    return this.muted;
  }
}
