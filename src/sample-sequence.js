import { PULSES_PER_PHRASE, PULSE_SECONDS, sampleStep } from "./performance.js";
import { clamp, hashUnit, lfo, smoothRandom } from "./modulation.js";
import { normalizeSequence } from "./sample-data.js";
export function planSamples(samples, cycle, profile, form, length = PULSES_PER_PHRASE, stepSeconds = PULSE_SECONDS) {
  const events = [];
  const occupied = new Set();
  for (const sample of samples) {
    if (sample.enabled === false || sample.part < 0 || sample.part > 5) continue;
    const seq = normalizeSequence(sample.sequence);
    if(sample.auto) { const curve=lfo(cycle,7,sample.part/6); seq.density=clamp(seq.density+(curve-.5)*.5); seq.duration=clamp(seq.duration*(.8+curve*.4),.15,2.4); }
    if (hashUnit(sample.part+11, cycle) >= seq.probability) continue;
    let step = (seq.step < 0 ? sampleStep(sample.part,profile) : seq.step) % length;
    while (occupied.has(step) && occupied.size < length) step = (step + 1) % length;
    if (occupied.has(step)) continue;
    occupied.add(step);
    events.push({ id:sample.id, part:sample.part, step, repeat:false, seq, seconds:Math.min(seq.duration,(length-step)*stepSeconds) });
    if (seq.density > .6 && hashUnit(sample.part+41,cycle) < seq.density) {
      const extra=(step+Math.floor(length/2))%length;
      if (!occupied.has(extra)) { occupied.add(extra); events.push({id:sample.id,part:sample.part,step:extra,repeat:true,seq,seconds:Math.min(seq.duration,(length-extra)*stepSeconds)}); }
    }
  }
  events.sort((a,b)=>a.step-b.step);
  return events.map((e,i)=>{
    const next=events.slice(i+1).find(x=>x.id===e.id);
    return {...e, seconds:Math.min(e.seconds,((next?.step??length)-e.step)*stepSeconds),gain:-Math.max(0,samples.length-1)*.7-(e.repeat?4:0)};
  });
}
export function sampleMix(controls, event, frame, auto = false) {
  const pulse=frame.pulse??0, id=event.part+7;
  const local = auto ? lfo(pulse,19+id,id/7)-.5 : 0;
  const drift = auto ? smoothRandom(pulse,17,id)-.5 : 0;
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
