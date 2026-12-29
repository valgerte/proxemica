// Scheduling/lifecycle test with an instrumented Tone API double.
// This is not a substitute for running WebAudio in a real browser.
import assert from "node:assert/strict";
import {mock} from "node:test";
const nodes=[];let now=0;
class Param{
 constructor(value=0){this.value=value;this.events=[];}
 setTargetAtTime(value,time){assert.ok(Number.isFinite(value)&&Number.isFinite(time));this.value=value;this.events.push([time,value]);return this;}
 setValueAtTime(value,time){return this.setTargetAtTime(value,time);}
 rampTo(value,seconds){return this.setTargetAtTime(value,now+seconds);}
}
class Node{
 constructor(options={}){this.options=options;this.links=[];this.calls=[];this.disposed=false;this.state="stopped";
  for(const key of ["volume","gain","frequency","Q","pan","wet","delayTime"])this[key]=new Param(typeof options==="number"?options:options[key]??0);
  this.buffer={set:x=>{this.buffer.data=x;}};nodes.push(this);
 }
 connect(target){assert.ok(target);this.links.push(target);return this;}
 chain(...others){let at=this;for(const o of others){at.connect(o);at=o;}return this;}
 fan(...others){for(const o of others)this.connect(o);return this;}
 toDestination(){return this;}
 set(){return this;}
 start(...args){this.state="started";this.calls.push(["start",...args]);return this;}
 stop(...args){this.state="stopped";this.calls.push(["stop",...args]);return this;}
 triggerAttackRelease(...args){this.calls.push(["note",...args]);return this;}
 releaseAll(...args){this.calls.push(["release",...args]);return this;}
 getValue(){return [-16,-18];}
 dispose(){assert.equal(this.disposed,false,"double disposal");this.disposed=true;return this;}
}
const transport={bpm:new Param(64),position:0,events:new Map(),start(){this.running=true},stop(){this.running=false},scheduleRepeat(fn){const id=Symbol();this.events.set(id,fn);return id;},clear(id){this.events.delete(id);}};
function buffer(n=32000){let a=Float32Array.from({length:n},(_,i)=>.1*Math.sin(i*.05));return {numberOfChannels:1,sampleRate:32000,length:n,duration:n/32000,getChannelData:()=>a,copyToChannel:data=>a.set(data)};}
const raw={createBuffer:(ch,n)=>buffer(n),decodeAudioData:async()=>buffer()};
mock.module("tone",{namedExports:{
 ...Object.fromEntries(["Filter","Panner","Synth","NoiseSynth","Volume","FeedbackDelay","PingPongDelay","Freeverb","PolySynth","Chorus","PluckSynth","Gain","Meter","Player","GrainPlayer","Limiter","Compressor","FFT"].map(k=>[k,Node])),
 start:async()=>{},getTransport:()=>transport,now:()=>now,immediate:()=>now,
 Frequency:(n)=>({toFrequency:()=>440*2**((n-69)/12)}),dbToGain:d=>10**(d/20),
 getContext:()=>({rawContext:raw,state:"running",close:async()=>{}}),
}});
const {SoundEngine}=await import("../src/audio.js");
const {createComposition}=await import("../src/composition.js");
const {defaults,normalizeSequence}=await import("../src/sample-data.js");
const {normalizeLiveSettings}=await import("../src/live-settings.js");
const engine=new SoundEngine();
assert.equal(engine.masterPan.options.channelCount,2,"Master panner must preserve the stereo signal");
const samples=Array.from({length:6},(_,part)=>({id:String(part),part,enabled:true,controls:{...defaults(),loop:false},sequence:normalizeSequence({density:.9}),blob:new Blob(["x"])}));
for(const s of samples)assert.equal(await engine.add(s,buffer()),1);
assert.equal(engine.voices.size,6);
assert.ok([...engine.voices.values()].every(v=>v.score.pan.options.channelCount===2&&v.preview.pan.options.channelCount===2));
assert.equal(await engine.toggle(samples[0]),true);
assert.equal(engine.playbackGate.gain.value,1,"preview must work without score");
assert.equal(engine.playing("0"),true);
engine.cancelPreview();assert.equal(engine.playing("0"),false);
let played=0,variations=0;
function start(){
 engine.beginScore();return createComposition(engine.input,{auto:true,live:normalizeLiveSettings(),getSamples:()=>samples.filter(s=>engine.has(s.id)&&s.enabled),
 onSampleStep:(e,f,t)=>{const ok=engine.playAt(e,f,t);if(ok)played++;return ok;},onSampleModulation:(f,t)=>engine.modulate(f,t),onVariation:()=>variations++});
}
function tick(n){for(let i=0;i<n;i++){now+=5/transport.bpm.value;for(const cb of transport.events.values())cb(now);}}
let score=start();assert.equal(transport.events.size,1);tick(100);
assert.ok(played>=6);
const before=score.snapshot().frame.events;
score.mute("keys",true);score.randomize();tick(100);
assert.equal(score.snapshot().frame.events.keys,before.keys);
assert.equal(variations,1);
score.mute("keys",false);tick(6);assert.ok(score.snapshot().frame.events.keys>before.keys);
engine.setMuted(true);assert.equal(engine.recordingGate.gain.value,0);engine.setMuted(false);
samples[0].enabled=false;engine.setTraceEnabled("0",false);
assert.equal(engine.traceLevel("0"),-90);
samples[0].enabled=true;engine.setTraceEnabled("0",true);score.reenterTrace("0");tick(6);
const s=samples[1];s.controls={...s.controls,reverse:true,grain:true,pitch:3};engine.update(s);
score.reenterTrace(s.id);tick(6);assert.ok(engine.voices.get(s.id).reverseBuffer);
score.setLiveSettings(normalizeLiveSettings({bpm:120,length:8,patterns:{keys:[0,3]}}));tick(150);
assert.equal(score.snapshot().frame.length,8);assert.equal(transport.bpm.value,120);
const race=engine.add({id:"race",part:0,controls:defaults(),blob:new Blob(["x"])});engine.delete("race");assert.equal(await race,null);assert.equal(engine.has("race"),false);
score.stop();engine.stop();assert.equal(transport.events.size,0);
score=start();assert.equal(transport.events.size,1);tick(20);score.stop();engine.dispose();
await new Promise(r=>setTimeout(r,110));
assert.equal(transport.events.size,0);assert.ok(nodes.every(n=>n.disposed),"all graph nodes released across restart");
console.log("PASS mock Tone contract: six channels, preview, recording mute, random, reentry, reverse/grains, tempo, deletion race, restart and disposal");
