import * as Tone from 'tone';
export class SoundEngine{
 constructor(){this.voices=new Map();this.master=new Tone.Volume(-6).toDestination();this.limiter=new Tone.Limiter(-2).connect(this.master);this.muted=false}
 async ready(){await Tone.start()}
 async add(s){if(this.voices.has(s.id))return;const bytes=await s.blob.arrayBuffer();const buffer=await Tone.getContext().rawContext.decodeAudioData(bytes);const player=new Tone.Player(buffer);const filter=new Tone.Filter(s.controls.filter,'lowpass');const delay=new Tone.FeedbackDelay('8n',.25);const reverb=new Tone.Reverb({decay:3,wet:s.controls.reverb});const pan=new Tone.Panner(s.controls.pan);const volume=new Tone.Volume(s.controls.volume);player.chain(filter,delay,reverb,pan,volume,this.limiter);this.voices.set(s.id,{player,filter,delay,reverb,pan,volume,duration:buffer.duration});this.update(s);return buffer.duration}
 update(s){const v=this.voices.get(s.id);if(!v)return;const c=s.controls;v.player.playbackRate=c.rate;v.player.loop=c.loop;v.player.fadeIn=c.fade;v.player.fadeOut=c.fade;v.filter.frequency.rampTo(c.filter,.1);v.delay.wet.rampTo(c.delay,.1);v.reverb.wet.rampTo(c.reverb,.1);v.pan.pan.rampTo(c.pan,.1);v.volume.volume.rampTo(c.volume,.1)}
 async toggle(s){await this.ready();await this.add(s);const v=this.voices.get(s.id);if(v.player.state==='started')v.player.stop();else v.player.start();}
 playAt(id, time) {  const voice = this.voices.get(id);  if (!voice || voice.player.state === 'started') return false;  voice.player.start(time);  return true; } async playAll(samples, isCurrent = () => true) {
  await this.ready();
  for (const sample of samples) {
    if (!isCurrent()) return;
    await this.add(sample);
    if (!isCurrent()) return;
    const player = this.voices.get(sample.id).player;
    if (player.state !== 'started') player.start();
  }
 }
 stopVoice(id) {
  const player = this.voices.get(id)?.player;
  if (player?.state === 'started') player.stop();
 }
 stop(){for(const v of this.voices.values())if(v.player.state==='started')v.player.stop()}
 playing(id){return this.voices.get(id)?.player.state==='started'}
 delete(id){const v=this.voices.get(id);if(v){Object.values(v).forEach(n=>n?.dispose?.());this.voices.delete(id)}}
 mute(){this.muted=!this.muted;this.master.mute=this.muted;return this.muted}
}
