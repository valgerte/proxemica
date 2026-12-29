import assert from "node:assert/strict";
import { createPerformance, generateProfile, sampleStep, sampleWindow, PULSES_PER_PHRASE } from "../src/performance.js";
import { createConductor, formAt, CONTROL_DIVISION, CYCLE_PULSES } from "../src/conductor.js";
import { createModulation, lfo, smoothRandom, sampleHold } from "../src/modulation.js";
import { planSamples, sampleMix, reentryEvent } from "../src/sample-sequence.js";
import { assignPart, restoreSamples, normalizeControls, defaults } from "../src/sample-data.js";
import { STATES, traceMotif, presetSettings } from "../src/themes.js";

const random = () => 0.32;
const score = createPerformance(8, random);
const phraseTicks = PULSES_PER_PHRASE * CONTROL_DIVISION;
const frames = [];
for (let i = 0; i < 10 * phraseTicks; i++) {
  const f = score.tick(i);
  if (f.boundary) frames.push(f);
}
assert.deepEqual(frames.map(f => f.phraseIndex), [0,1,2,3,4,5,6,7,0,1]);
assert.deepEqual(frames.slice(0,8).map(f=>f.form.phase.id),
  ["presence","presence","approach","approach","contact","contact","release","release"]);
assert.deepEqual(formAt(CYCLE_PULSES).phase, formAt(0).phase);
assert.ok(Math.abs(formAt(CYCLE_PULSES-0.001).arc-formAt(0).arc)<1e-5);

const manual = createPerformance(8, random);
const first = manual.tick(0);
manual.randomize();
for(let i=1;i<phraseTicks;i++) {
  const f=manual.tick(i);
  assert.equal(f.phraseIndex,first.phraseIndex);
  assert.equal(f.wasRandom,false);
  assert.equal(f.pending,true);
}
const altered=manual.tick(phraseTicks);
assert.notEqual(altered.phraseIndex, first.phraseIndex);
assert.equal(altered.wasRandom,true);
assert.equal(altered.pending,false);
assert.notDeepEqual(altered.profile.sampleSlots, first.profile.sampleSlots);
const follow=manual.tick(2*phraseTicks);
assert.equal(follow.profile.serial, altered.profile.serial,"manual character persists");
assert.equal(follow.phraseIndex,(altered.phraseIndex+1)%8);

const auto = createPerformance(8, random, {auto:true,live:{autoRhythm:true}});
const af=[];
for(let i=0;i<5*phraseTicks;i++){
  const f=auto.tick(i);
  if(f.boundary) af.push(f);
}
assert.equal(af[0].profile.serial,af[1].profile.serial);
assert.notEqual(af[1].profile.serial,af[2].profile.serial);
assert.equal(af[2].mod.hold,af[3].mod.hold);
assert.notEqual(af[0].mod.hold,af[2].mod.hold);
auto.setAuto(false);
let last;
for(let i=5*phraseTicks;i<6*phraseTicks;i++) last=auto.tick(i);
assert.equal(last.mod.amount,0);
assert.equal(last.mod.panOffset,0);
assert.equal(last.mod.filterRatio,1);
assert.equal(last.mod.spaceOffset,0);

// Random makes a fresh draw only on request; Auto follows an authored clock.
let draws = 0;
const controlled = createPerformance(8, () => [0.12, 0.43, 0.91][draws++], {auto:true});
const reference = createPerformance(8, () => { throw Error("Auto must not draw"); }, {auto:true});
for(let i=0;i<phraseTicks;i++) assert.deepEqual(controlled.tick(i).mod,reference.tick(i).mod);
assert.equal(draws,0);
controlled.randomize();
assert.equal(draws,1);
controlled.randomize();
assert.equal(draws,2,"Each explicit press draws once; latest queued variation wins");
const randomOne=controlled.tick(phraseTicks);
assert.equal(randomOne.wasRandom,true);
assert.deepEqual(randomOne.mod,reference.tick(phraseTicks).mod);
controlled.randomize();
assert.equal(draws,3);
const randomTwo=controlled.tick(2*phraseTicks);
assert.notEqual(randomOne.seed,randomTwo.seed);
assert.deepEqual(randomTwo.mod,reference.tick(2*phraseTicks).mod);
assert.equal(reference.tick(3*phraseTicks).profileIndex,0,"Auto does not randomize sequences by default");
const scheduledA=createPerformance(8,()=>0.1,{auto:true,live:{autoRhythm:true}});
const scheduledB=createPerformance(8,()=>0.9,{auto:true,live:{autoRhythm:true}});
for(let i=0;i<5*phraseTicks;i++) {
  const a=scheduledA.tick(i), b=scheduledB.tick(i);
  assert.deepEqual(a.profile,b.profile);
  assert.deepEqual(a.mod,b.mod);
}

const conductor=createConductor({parts:0, exterior:false});
let inside=conductor.compute(64);
conductor.setContext({exterior:true,parts:9});
let outside;
for(let i=0;i<200;i++) outside=conductor.compute(64);
assert.ok(outside.distance>0.999 && outside.occupancy>0.999);
assert.ok(outside.brightness<inside.brightness && outside.space>inside.space);
assert.ok(outside.density>inside.density);
assert.ok(outside.levels.keys < inside.levels.keys);

assert.ok(Math.abs(lfo(0,29)-lfo(29,29))<1e-10);
assert.ok(Math.abs(smoothRandom(19-1e-5,19,23)-smoothRandom(19+1e-5,19,23))<1e-6);
assert.equal(sampleHold(10,32,x=>x),0);
assert.equal(sampleHold(31.99,32,x=>x),0);
assert.equal(sampleHold(32,32,x=>x),32);
const mod=createModulation(123);
mod.setAuto(true);
const depth=mod.compute(0).amount;
assert.ok(depth>0 && depth<1);
for(let i=1;i<150;i++) mod.compute(i/6);
mod.setAuto(false);
assert.ok(mod.compute(25).amount>0 && mod.compute(25).amount<1);

const records=Array.from({length:6},(_,i)=>({id:String(i),part:i%6,controls:defaults()}));
const visited=new Set();
for(let phrase=0;phrase<120;phrase++){
  const density=phrase%13/12;
  const profile=generateProfile(123,phrase,density,true);
  const slots=Array.from({length:6},(_,i)=>sampleStep(i, profile));
  assert.equal(new Set(slots).size,6);
  assert.ok(slots.every(s=>s>=0 && s<16));
  const plan=planSamples(records,phrase,profile,{density});
  assert.equal(new Set(plan.map(e=>e.step)).size,plan.length);
  assert.equal(plan.filter(e=>!e.repeat).length,6);
  for(const event of plan){
    visited.add(event.id);
    assert.ok(event.seconds>0&&event.seconds<=2.4);
    assert.ok(event.step*0.6+event.seconds<=9.6+1e-8);
    const next=plan.find(e=>e.id===event.id&&e.step>event.step);
    if(next)assert.ok(event.step*0.6+event.seconds<=next.step*0.6+1e-8);
    const value=sampleMix(defaults(),event,{form:outside,mod:last.mod,profile});
    assert.ok(value.volume<=0&&value.pan>=-1&&value.pan<=1&&value.filter>=100&&value.filter<=18000);
  }
}
assert.equal(visited.size,6,"Every take over six parts is eventually selected");
assert.deepEqual(planSamples([],0,altered.profile,altered.form),[]);
assert.equal(sampleStep(6,altered.profile),-1);
for(const rate of [0.25,0.5,1,2]){
  for(const loop of [true,false]){
    for(const duration of [0.08,1.3,100]){
      const w=sampleWindow(duration,{rate,loop,fade:2},0.6);
      assert.ok(w.audibleSeconds<=0.6+1e-9);
      assert.ok(w.fade<=w.audibleSeconds*0.2+1e-9);
      if(!loop)assert.ok(w.sourceSeconds<=duration);
    }
  }
}
assert.equal(sampleWindow(0,{rate:1,loop:true,fade:.1}).sourceSeconds,0);
assert.equal(assignPart([]),0);
assert.equal(assignPart(records.slice(0,6)),-1);
assert.equal(assignPart(records.slice(0,5)),5);
assert.equal(normalizeControls({rate:50,volume:-100,loop:false}).rate,2);
assert.equal(normalizeControls({rate:NaN}).rate,1);
const restored=restoreSamples([
  {id:"ok",label:" ",timestamp:1,part:999,blob:new Blob(["x"]),controls:{pan:80}},
  {id:"bad",part:0,blob:new Blob([])}, {id:"ok",timestamp:2,blob:new Blob(["x"])},
]);
assert.equal(restored.length,1);
assert.equal(restored[0].part,0);
assert.equal(restored[0].controls.pan,1);
assert.notEqual(restored[0].label," ");
console.log("PASS: 4-phase conductor, 8-phrase form, live distance/density, quantized Random, independent Random draws, scheduled Auto and optional deterministic Sample & Hold, 120 sample plans, six traces, bounds and restore");

const motifs=Array.from({length:6},(_,part)=>traceMotif(part,{},0,1.4));
assert.equal(new Set(motifs.map(m=>JSON.stringify(m.map(n=>n.midi)))).size,6);
for(const motif of motifs){assert.ok(motif.length>=3);assert.ok(motif.every(n=>n.onset+n.duration<=1.4));}
const reentry=reentryEvent(records[0],5,8,.35,6);
assert.equal(reentry.step,5);assert.equal(reentry.reentry,true);assert.ok(reentry.seconds<=1.05+1e-8);
assert.equal(reentryEvent({...records[0],enabled:false},5,8,.35),null);
const stateProfiles=[];
const stateScore=createPerformance(8,random);
stateScore.tick(0);
let t=0;
for(const [id,state] of Object.entries(STATES)) {
  const settings=presetSettings({master:{volume:-4},trims:{samples:-3},patterns:{keys:null}},id);
  stateScore.setLiveSettings(settings);
  const f=stateScore.tick(t+=CONTROL_DIVISION);
  assert.equal(f.appliedPreset,id,"State changes on nearest musical step");
  assert.equal(f.live.bpm,state.settings.bpm);
  assert.equal(f.live.master.delay,state.settings.master.delay);
  assert.equal(f.live.trims.samples,-3);
  assert.equal(f.live.master.volume,-4);
  stateProfiles.push(JSON.stringify([f.profile.keys,f.profile.strings,f.profile.breaths,f.profile.mineral]));
}
assert.equal(new Set(stateProfiles).size,5);
console.log("PASS six unique motifs, five distinctive states, scoped presets and next-step reentry");
