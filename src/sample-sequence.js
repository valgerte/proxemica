import { PULSES_PER_PHRASE, PULSE_SECONDS, sampleStep } from "./performance.js";
import { clamp, hashUnit, lfo, smoothRandom } from "./modulation.js";
import { normalizeSequence } from "./sample-data.js";
export function planSamples(samples, cycle, profile, form, length = PULSES_PER_PHRASE, stepSeconds = PULSE_SECONDS, automation=0) {
  const events=[];
  const occupied=new Set();
  const active=samples.filter(s=>s.enabled!==false&&Number.isInteger(s.part)&&s.part>=0&&s.part<=5)
    .sort((a,b)=>a.part-b.part);
  // Reserve one primary event for each trace before allowing any echoes.
  // Random chooses generated locations; manually placed slots are honoured
  // whenever possible and get nearest free positions on a collision.
  const sorted=[...active].sort((a,b)=>Number(normalizeSequence(b.sequence).step>=0)-Number(normalizeSequence(a.sequence).step>=0));
  for(const sample of sorted){
    const seq=normalizeSequence(sample.sequence);
    if(sample.auto){
      const curve=lfo(cycle,7,sample.part/6);
      seq.density=clamp(seq.density+(curve-.5)*.5);
      seq.duration=clamp(seq.duration*(.8+curve*.4),.15,2.4);
    }
    if(hashUnit(sample.part+11,cycle)>=seq.probability)continue;
    const preferred=seq.step<0?Math.floor(sampleStep(sample.part,profile)*length/16):seq.step%length;
    let step=preferred;
    while(occupied.has(step)&&occupied.size<length)step=(step+1)%length;
    if(occupied.has(step))continue;
    occupied.add(step);
    events.push({id:sample.id,part:sample.part,step,repeat:false,seq,seconds:Math.min(seq.duration,(length-step)*stepSeconds)});
  }
  for(const event of [...events]){
    const density=clamp(event.seq.density+automation*((form.energy??.42)-.42)*.65);
    if(density<.65||hashUnit(event.part+41,cycle)>=density)continue;
    const extra=(event.step+Math.floor(length/2))%length;
    if(occupied.has(extra))continue;
    occupied.add(extra);
    events.push({...event,step:extra,repeat:true,seconds:Math.min(event.seq.duration,(length-extra)*stepSeconds)});
  }
  events.sort((a,b)=>a.step-b.step);
  return events.map((e,i)=>{
    const next=events.slice(i+1).find(x=>x.id===e.id);
    // Keep a little space around trace transients; avoid six simultaneous
    // boosted sources. Longer effects can decay into the next hit.
    return {...e,seconds:Math.min(e.seconds,((next?.step??length)-e.step)*stepSeconds),gain:-Math.max(0,active.length-1)*.38-(e.repeat?5:0)};
  });
}
export function sampleMix(controls, event, frame, auto = false) {
  const pulse=frame.pulse??0, id=event.part+7;
  // The same bounded curve is enabled by either the score or the trace.
  // Combining the two never doubles depth or overrides a manual effect bypass.
  const depth=Math.max(frame.mod?.amount??0,Number(Boolean(auto)));
  const local = depth*(lfo(pulse,19+id,id/7)-.5);
  const drift = depth*(smoothRandom(pulse,17,id)-.5);
  return {
    volume: clamp(controls.volume+event.gain+frame.form.levels.samples+local*4,-60,0),
    pan: controls.panOn===false?0:clamp(controls.pan+(event.part/5-.5)*.36+frame.profile.pan+frame.mod.panOffset+local*.5,-1,1),
    filter: controls.filterOn===false?18000:clamp(controls.filter*frame.form.brightness*frame.profile.brightness*frame.mod.filterRatio*(1+drift*.5),100,18000),
    delay: controls.delayOn===false?0:clamp(controls.delay+frame.profile.echo*.12+drift*.12,0,.65),
    reverb: controls.reverbOn===false?0:clamp(controls.reverb+frame.form.space*.2+(frame.profile.halo-.3)*.35+frame.mod.spaceOffset+local*.15,0,.8),
    resonance: controls.resonanceOn===false?.1:(controls.resonance??.7),
  };
}

// An explicit re-enable joins on the nearest musical step, never waits an
// entire cycle. It uses the same sequence and gain limits as an ordinary event.
export function reentryEvent(sample,step,length,stepSeconds,occupiedCount=1){
  if(!sample||sample.enabled===false||step<0||step>=length)return null;
  const seq=normalizeSequence(sample.sequence);
  return {id:sample.id,part:sample.part,step,repeat:false,seq,seconds:Math.min(seq.duration,(length-step)*stepSeconds,1.65),gain:-Math.max(0,occupiedCount-1)*.45,reentry:true};
}
