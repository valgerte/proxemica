import * as Tone from "tone";
import { SoundEngine } from "../src/audio.js";
import { createComposition } from "../src/composition.js";
import { defaults,normalizeSequence } from "../src/sample-data.js";
import { normalizeLiveSettings } from "../src/live-settings.js";

window.runAudioCheck=async()=>{
  let traceEvents=0,variationEvents=0;
  const output=await Tone.Offline(async context=>{
    const engine=new SoundEngine();
    const samples=Array.from({length:6},(_,part)=>{
      const length=22050;
      const buffer=context.rawContext.createBuffer(1,length,22050);
      const data=buffer.getChannelData(0);
      for(let i=0;i<length;i++)data[i]=.22*Math.sin(2*Math.PI*(170+part*49)*i/22050)*Math.exp(-5*i/length);
      return {id:"test"+part,part,enabled:true,controls:{...defaults(),loop:false,grain:part===2,reverse:part===3,pitch:part===2?3:0},sequence:normalizeSequence({density:.6}),buffer};
    });
    for(const s of samples)await engine.add(s,s.buffer);
    engine.beginScore();engine.setMaster(normalizeLiveSettings().master);
    const score=createComposition(engine.input,{auto:true,live:normalizeLiveSettings({length:8,bpm:96}),getSamples:()=>samples,
      onSampleStep:(e,f,t)=>{const played=engine.playAt(e,f,t);if(played)traceEvents++;return played;},
      onSampleModulation:(f,t)=>engine.modulate(f,t),onVariation:()=>variationEvents++});
    context.transport.scheduleOnce(()=>score.randomize(),3);
    context.transport.scheduleOnce(()=>score.mute("keys",true),7);
    context.transport.scheduleOnce(()=>score.mute("keys",false),10);
    context.transport.scheduleOnce(()=>score.setAuto(false),14);
  },20,2,32000);
  const a=output.getChannelData(0),b=output.getChannelData(1);
  let peak=0,sum=0,difference=0,invalid=0,clips=0;
  for(let i=0;i<a.length;i++){
    for(const x of [a[i],b[i]]){if(!Number.isFinite(x))invalid++;else{peak=Math.max(peak,Math.abs(x));sum+=x*x;if(Math.abs(x)>=1)clips++;}}
    difference+=Math.abs(a[i]-b[i]);
  }
  return {peak,rms:Math.sqrt(sum/(2*a.length)),stereoDifference:difference/a.length,invalid,clips,traceEvents,variationEvents};
};
