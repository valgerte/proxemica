import * as Tone from "tone";
export function levelOf(meter) {
  const values = meter.getValue();
  const level = Array.isArray(values) ? Math.max(...values) : values;
  return Number.isFinite(level) ? Math.max(-90, level) : -90;
}

// Each synthesised voice has individual level, pan, mute and effect sends.
// The dry path and sends share the mute gate (automation cannot unmute it).
export function createChannel(mix, echo, halo, initialPan = 0) {
  const pan = new Tone.Panner({pan:initialPan,channelCount:2});
  const volume = new Tone.Volume(-15);
  const gate = new Tone.Gain(1);
  const echoSend = new Tone.Gain(0.15).connect(echo);
  const haloSend = new Tone.Gain(0.2).connect(halo);
  const meter = new Tone.Meter({ channelCount: 2, smoothing: 0.65 });
  pan.chain(volume, gate);
  gate.fan(mix, echoSend, haloSend, meter);
  return {
    input: pan, muted: false,
    set(values, time) {
      pan.pan.setTargetAtTime(values.pan, time, 0.16);
      volume.volume.setTargetAtTime(values.volume, time, 0.16);
      echoSend.gain.setTargetAtTime(values.echo, time, 0.16);
      haloSend.gain.setTargetAtTime(values.halo, time, 0.20);
    },
    mute(value) {
      this.muted = value;
      gate.gain.rampTo(value ? 0 : 1, 0.03);
    },
    level: () => levelOf(meter),
    dispose() {
      [pan, volume, gate, echoSend, haloSend, meter].forEach((node) => node.dispose());
    },
  };
}
