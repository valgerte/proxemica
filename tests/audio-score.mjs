import assert from "node:assert/strict";
import {createPerformance} from "../src/performance.js";
import {CONTROL_DIVISION} from "../src/conductor.js";
import {HARMONY,planVoiceEvents,midiHz} from "../src/score.js";
import {planSamples,sampleMix} from "../src/sample-sequence.js";
import {defaults,normalizeSequence} from "../src/sample-data.js";
import {analyzeSample} from "../src/sample-level.js";
import {STATES} from "../src/themes.js";
import {VOICE_IDS} from "../src/live-settings.js";
const seed=()=>.43;
const count={keys:0,string:0,breath:0,mineral:0};
const samples=Array.from({length:6},(_,part)=>({part,id:"trace"+part,controls:defaults(),sequence:{density:1}}));
let combinations=0;
for(const preset of Object.keys(STATES))for(const length of [8,12,16])for(const bpm of [48,64,120])for(const auto of [false,true]){
  const perf=createPerformance(HARMONY.length,seed,{auto,live:{length,bpm,preset,density:.72}});
  const steps=length*CONTROL_DIVISION;
  const phases=[],energies=[];let pending=false;
  for(let i=0;i<8*steps;i++){
    if(i===steps+3){perf.randomize();pending=true;}
    const f=perf.tick(i);
    if(f.boundary){
      phases.push(f.form.phase.id);energies.push(f.form.energy);
      if(pending){assert.equal(f.wasRandom,true);pending=false;}
      const plan=planSamples(samples,f.phraseNumber,f.profile,f.form,f.length,30/bpm,f.mod.amount);
      assert.equal(plan.filter(e=>!e.repeat).length,6,"Six primaries cannot be starved by extra notes");
      assert.equal(new Set(plan.map(e=>e.step)).size,plan.length);
      for(const e of plan){assert.ok(Number.isInteger(e.step)&&e.step>=0&&e.step<length);assert.ok(e.seconds>0&&e.seconds<=(length-e.step)*30/bpm+1e-8);}
    }
    for(const n of planVoiceEvents(f)){
      count[n.id]++;
      assert.ok(Number.isFinite(midiHz(n.midi))&&n.midi>=20&&n.midi<=90);
      assert.ok(n.duration>.01&&n.onset>=0&&n.velocity<=1);
      const field={keys:"keys",string:"strings",breath:"breaths",mineral:"mineral"}[n.id];
      const next=f.profile[field].find(s=>s>f.step)??f.length;
      assert.ok(n.onset+n.duration<=(next-f.step)*30/bpm+1e-8);
      assert.ok(HARMONY[f.phraseIndex].notes.some(note=>(note-n.midi)%12===0)||n.id==="string"||n.id==="mineral","main voices use current harmony");
    }
    assert.equal(planVoiceEvents(f,{muted:Object.fromEntries(VOICE_IDS.map(id=>[id,true]))}).length,0);
  }
  assert.deepEqual(phases,["presence","presence","approach","approach","contact","contact","release","release"]);
  if(auto)assert.ok(energies[4]-energies[0]>.4);else assert.ok(Math.max(...energies)-Math.min(...energies)<1e-8);
  combinations++;
}
assert.ok(Object.values(count).every(n=>n>300));
const f=createPerformance(8,seed,{auto:true,live:{patterns:{keys:[],string:[0]}}}).tick(0);
assert.deepEqual(planVoiceEvents(f,{reentry:new Set(["keys"])}).filter(n=>n.id==="keys"),[]);
assert.equal(normalizeSequence({step:3.3}).step,3);
const synthetic=(amplitude)=>({sampleRate:1000,numberOfChannels:1,getChannelData:()=>Float32Array.from({length:1000},(_,i)=>amplitude*Math.sin(i*.22))});
for(const a of [0,.001,.04,.22,1]){
 const m=analyzeSample(synthetic(a));
 assert.ok(Number.isFinite(m.gain)&&m.db<=8&&m.db>=-18);
 assert.ok(m.peak*m.gain<=.81||a===0);
}
const p=createPerformance(8,seed,{auto:true,live:{length:8}});
let i=0;let previous=-1;
for(;i<8*6*3;i++){const f=p.tick(i);if(f.boundary){assert.ok(f.phraseNumber>previous);previous=f.phraseNumber;}}
p.setLiveSettings({length:12,bpm:120,patterns:{keys:[0,5],breath:[]}});
let got=false;for(;i<8*6*3+12*6*3;i++){const f=p.tick(i);if(f.boundary&&f.length===12){got=true;assert.deepEqual(f.profile.keys,[0,5]);assert.deepEqual(f.profile.breaths,[]);}}
assert.ok(got);
const frame=createPerformance(8,seed).tick(0);
const e={id:"trace",part:0,gain:0};
assert.notDeepEqual(sampleMix(defaults(),e,frame,true),sampleMix(defaults(),e,frame,false),"local Auto must change the selected voice even if global Auto is off");
const globalFrame=createPerformance(8,seed,{auto:true}).tick(0);
assert.deepEqual(sampleMix(defaults(),e,globalFrame,true),sampleMix(defaults(),e,globalFrame,false),"local and global Auto must not double the depth");
const disabled={...defaults(),filterOn:false,delayOn:false,reverbOn:false,panOn:false,resonanceOn:false};
const bypass=sampleMix(disabled,e,globalFrame,true);
assert.equal(bypass.filter,18000);assert.equal(bypass.delay,0);assert.equal(bypass.reverb,0);assert.equal(bypass.pan,0);assert.equal(bypass.resonance,.1);
const manualTrace={...samples[0],sequence:{step:13,duration:1.2,density:1}};
assert.equal(planSamples([manualTrace],0,frame.profile,frame.form,8,.5).find(e=>!e.repeat).step,5,"manual slot must match the clickable grid after shortening the cycle");
const durations=Array.from({length:7},(_,cycle)=>planSamples([{...manualTrace,auto:true}],cycle,frame.profile,frame.form,8,.5)[0].seq.duration);
assert.ok(Math.max(...durations)-Math.min(...durations)>.3,"local Auto must change sample duration across cycles");
const both=createPerformance(8,seed,{auto:true,live:{autoRhythm:true}});
both.tick(0);both.randomize();const randomized=both.tick(16*6);assert.equal(randomized.wasRandom,true);const held=both.tick(2*16*6);assert.notEqual(held.seed,randomized.seed,"scheduled Auto resumes after an explicit Random variation");
console.log("PASS",combinations,"preset × cycle × tempo × Auto combinations; events",count,"; live length, random, mute, primary slots, normalization");
