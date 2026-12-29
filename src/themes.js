// Original authored sound identities. State presets change arrangement and
// processing, not the underlying identity of the user's six recordings.
export const STATES = {
  silence:{label:"Тишина",hint:"Редкие звуки, мягкий фильтр",settings:{bpm:50,density:.12,duration:1.55,probability:.92,master:{filter:1600,delay:.03,reverb:.28},trims:{keys:-5,string:-18,breath:-12,mineral:-24}},character:{brightness:.56,echo:.06,halo:.36,velocity:.65},rows:{keys:[0],strings:[8],breaths:[4],mineral:[]}},
  refraction:{label:"Преломление",hint:"Быстрые переливы, короткие ноты",settings:{bpm:86,density:.67,duration:.55,probability:1,master:{filter:10000,delay:.13,reverb:.16},trims:{keys:-2,string:0,breath:-9,mineral:-8}},character:{brightness:1.55,echo:.16,halo:.18,velocity:.95},rows:{keys:[0,5,11],strings:[3,9,14],breaths:[7],mineral:[2,6,12]}},
  breathing:{label:"Дыхание",hint:"Плавные ноты, мягкое пространство",settings:{bpm:64,density:.42,duration:1.25,probability:1,master:{filter:8500,delay:.06,reverb:.22},trims:{keys:0,string:-3,breath:0,mineral:-6}},character:{brightness:1,echo:.21,halo:.30,velocity:.85},rows:null},
  echoes:{label:"Отголоски",hint:"Длинное эхо, дальнее звучание",settings:{bpm:58,density:.35,duration:.82,probability:1,master:{filter:4400,delay:.44,reverb:.48},trims:{keys:-3,string:-5,breath:-5,mineral:-10}},character:{brightness:.78,echo:.42,halo:.55,velocity:.82},rows:{keys:[0,8],strings:[4,12],breaths:[6],mineral:[12]}},
  crystallization:{label:"Кристаллизация",hint:"Яркие ноты, выразительный пульс",settings:{bpm:98,density:.85,duration:.62,probability:1,master:{filter:16000,delay:.05,reverb:.12},trims:{keys:0,string:-2,breath:-5,mineral:0}},character:{brightness:1.65,echo:.10,halo:.16,velocity:1},rows:{keys:[0,4,8,12],strings:[2,6,10,14],breaths:[3,11],mineral:[1,5,9,13]}},
};
export const stateFor = id => STATES[id]??STATES.breathing;
export function presetSettings(current,id){
  const s=stateFor(id).settings;
  const effectsOn={filterOn:true,delayOn:true,reverbOn:true};
  return {...current,...s,preset:id,master:{...current.master,...effectsOn,...s.master},trims:{keys:0,string:0,breath:0,mineral:0,samples:current.trims?.samples??0,...s.trims}};
}
export function shapeProfile(profile,preset,length,automation=0){
  const state=stateFor(preset);
  const out={...profile,velocity:state.character.velocity};
  const scale=slots=>[...new Set(slots.map(step=>Math.min(length-1,Math.floor(step*length/16))))].sort((a,b)=>a-b);
  for(const field of ["keys","strings","breaths","mineral"]){
    const original=state.rows?.[field]??profile[field];
    const shifted=state.rows&&profile.serial?original.map(step=>(step+profile.shift)%16):original;
    let row=scale(shifted);
    // Auto makes fixed preset patterns develop too; the base is restored at
    // the next cycle after disabling Auto. Never fill deliberately silent
    // preset rows, and never modify a user's manual row (applied afterwards).
    if(automation>.25&&row.length){
      const density=profile.rhythmDensity;
      if(density<.35&&row.length>1)row=row.filter((_,i)=>i%2===0);
      if(density>.60&&field!=="breaths"){
        for(const candidate of scale(profile[field]))if(!row.includes(candidate)&&row.length<5)row.push(candidate);
      }
    }
    out[field]=row.sort((a,b)=>a-b);
  }
  // Normalize recorded-trace locations to the same grid at the planner.
  return out;
}

// Six identifiable motifs in the same tonal vocabulary, not six copies of
// the same single note. Each recording retains its own instrument, contour
// and rhythm. MIDI numbers belong to an original C-major ambient vocabulary.
export const TRACE_THEMES=[
  {name:"Стены",root:48,intervals:[0,7,5],timing:[0,.34,.68],wave:"sine"},
  {name:"Фактура",root:64,intervals:[0,3,7,3],timing:[0,.24,.52,.76],wave:"triangle"},
  {name:"Своды",root:67,intervals:[0,5,9],timing:[0,.38,.72],wave:"sine"},
  {name:"Пол",root:45,intervals:[0,0,7],timing:[0,.27,.68],wave:"triangle"},
  {name:"Колонны",root:62,intervals:[0,7,3,0],timing:[0,.20,.55,.80],wave:"sine"},
  {name:"Скульптуры",root:65,intervals:[0,4,7,11],timing:[0,.18,.39,.70],wave:"triangle"},
];
export function traceMotif(part,sequence={},shift=0,seconds=1.2,chord=null){
  const theme=TRACE_THEMES[part]??TRACE_THEMES[0];
  const span=Math.min(1.65,Math.max(.15,seconds));
  const legal=[0,2,4,5,7,9,11];
  return theme.intervals.map((offset,i)=>{
    const midi=theme.root+offset+(sequence.note??0)+(sequence.octave??0)*12;
    let aligned=legal.includes((midi%12+12)%12)?midi:midi-1;
    // Keep the contour, but anchor prominent notes to the current chord.
    if(chord?.length&&(i===0||i===theme.intervals.length-1)){
      const classes=new Set(chord.map(n=>(n%12+12)%12));
      const nearest=[0,1,-1,2,-2,3,-3].find(delta=>classes.has((aligned+delta+120)%12));
      aligned+=nearest??0;
    }
    const onset=span*theme.timing[i];
    const end=span*(theme.timing[i+1]??.98);
    return {midi:aligned+shift,onset,duration:Math.max(.025,(end-onset)*.75),velocity:i===0?.68:.53};
  });
}
