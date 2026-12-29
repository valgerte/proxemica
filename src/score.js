// Original score for Proxemica. Numeric pitches, rhythms and orchestration are
// independent of Tone.js so the scheduler, tests and listening sketch agree.
import { clamp, hashUnit } from "./modulation.js";
import { stateFor } from "./themes.js";

export const HARMONY = [
  { bass: 38, notes: [62, 65, 69, 72, 76], label:"Dm9" },
  { bass: 41, notes: [60, 65, 69, 72, 76], label:"Fmaj7" },
  { bass: 36, notes: [60, 64, 67, 74, 76], label:"Cadd9" },
  { bass: 45, notes: [60, 64, 67, 69, 71], label:"Am9" },
  { bass: 43, notes: [62, 65, 69, 71, 74], label:"G9" },
  { bass: 38, notes: [62, 65, 69, 72, 76], label:"Dm9" },
  { bass: 40, notes: [59, 62, 64, 67, 71], label:"Em7" },
  { bass: 45, notes: [60, 64, 67, 69, 74], label:"Am11" },
];
const FIELDS = {keys:"keys",string:"strings",breath:"breaths",mineral:"mineral"};
const PATTERNS = [
  [2,4,3,1,2,0,3,1],
  [4,2,1,3,2,4,0,2],
  [1,3,2,4,2,0,1,3],
  [3,1,4,2,0,2,3,1],
];
export const midiHz = midi => 440 * 2 ** ((midi-69)/12);
export const SOUND_DESIGN = Object.freeze({
  keys:{pan:-.48, level:-6, filter:4100, partials:[1,.34,.19,.075,.025], envelope:{attack:.008,decay:.35,sustain:.16,release:1.04}},
  string:{pan:.12,level:-8,filter:1800,partials:[1,.20,.075],envelope:{attack:.045,decay:.38,sustain:.42,release:.42}},
  breath:{pan:.42,level:-10,filter:2400,partials:[1,.17,.045],envelope:{attack:.42,decay:.66,sustain:.46,release:1.2}},
  mineral:{pan:.02,level:-5,filter:3300,partials:[1,.26,.08],envelope:{attack:.002,decay:.09,sustain:.03,release:.16}},
});

// All note onsets fit the current grid: a short offbeat, where used, never
// collides with the next step. Manual rows are sovereign even when empty.
export function planVoiceEvents(frame, {muted={}, reentry=new Set()}={}) {
  if(!frame.onPulse) return [];
  const {step, length, profile, form, live} = frame;
  const h=HARMONY[frame.phraseIndex % HARMONY.length];
  const stepSeconds=30/live.bpm;
  const seed=frame.seed??0;
  const variant=profile.motifVariant??0;
  const contour=PATTERNS[variant%PATTERNS.length];
  const result=[];
  const pitch=live.pitch??0;
  const velocity=clamp((.55+form.energy*.33)*(profile.velocity??.84),.1,.94);
  for(const [id,field] of Object.entries(FIELDS)){
    const row=profile[field];
    const enter=reentry.has(id)&&row.length>0;
    if(muted[id]||(!row.includes(step)&&!enter))continue;
    if(!enter&&hashUnit(seed^Math.imul(frame.phraseNumber+1, 0x5bd1e995),step*8+Object.keys(FIELDS).indexOf(id))>=live.probability)continue;
    const ordinal=Math.max(0,row.filter(s=>s<step).length);
    const space=(Math.max(1,(row.find(s=>s>step)??length)-step))*stepSeconds;
    const dur=(seconds,offset=0)=>Math.max(.018,Math.min(seconds*live.duration, Math.max(.018,space-offset-.025)));
    const note=(midi,seconds,gain=1,offset=0,kind="note")=>{
      const onset=Math.min(offset,Math.max(0,space-.05));
      result.push({id,kind,midi:midi+pitch,onset,duration:dur(seconds,onset),velocity:clamp(velocity*gain,.04,1)});
    };
    if(id==="keys"){
      // A repeated contour transposed into the current chord, a response
      // rather than the same two-note chord on every active step.
      const idx=contour[(ordinal+Math.floor(frame.phraseIndex/2))%contour.length];
      const midi=h.notes[idx]+(idx<3&&step>0?12:0);
      note(midi,Math.min(.62,profile.duration*.43),1);
      if(step===0&&form.energy>.49) note(h.notes[1],.46,.53,Math.min(.07,stepSeconds*.16));
    }else if(id==="string"){
      const bass=ordinal%3===2?h.bass+7:h.bass;
      note(bass,1.08,.94);
      if(form.energy>.52&&space>stepSeconds*1.25)note(h.notes[0]-12,.34,.40,stepSeconds*.64,"pluck");
    }else if(id==="breath"){
      const midi=h.notes[(ordinal+2+Math.floor(frame.phraseIndex/4))%h.notes.length];
      note(midi,Math.min(profile.duration,2.4),.84);
    }else{
      note(h.bass+12,.18,step===0||step===Math.floor(length/2)?1:.69,0,step===0||step===Math.floor(length/2)?"accent":"tap");
    }
  }
  return result;
}

// The same parameter plan drives Tone channels and the offline listening
// sketch. No calls to audio nodes or randomness in this function.
export function mixTargets(frame){
  const {form,mod,profile}=frame;
  const spread=1-form.distance*.35;
  const pan=mod.panOffset+profile.pan;
  const character=stateFor(frame.live.preset).character;
  const bright=form.brightness*profile.brightness*mod.filterRatio*character.brightness;
  const echo=clamp(character.echo+(profile.echo-.21)*.35+mod.spaceOffset*.40,.02,.48);
  const space=clamp(character.halo+(profile.halo-.30)*.35+form.space*.18+mod.spaceOffset,.10,.68);
  const descriptors={keys:[-.48,.86,800,6000],string:[.12,.19,500,4000],breath:[.46,1,700,6200],mineral:[.04,.38,600,4500]};
  const channels=Object.fromEntries(Object.entries(descriptors).map(([id,[p,sendFactor,min,max]])=>[id,{
    pan:clamp(p*spread+pan*(id==="string"?-1:1),-.85,.85),
    volume:clamp(form.levels[id]+frame.live.trims[id]+mod.amount*(mod.drift-.5)*4,-60,0),
    echo:echo*sendFactor,halo:space*sendFactor,filter:clamp(SOUND_DESIGN[id].filter*bright,min,max),
  }]));
  return {channels,keysHz:channels.keys.filter,stringHz:channels.string.filter,echo,space,pan,reflection:clamp(2200*bright,600,4200)};
}
