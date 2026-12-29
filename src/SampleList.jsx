import React from "react";
import { PARTS } from "./scene.js";
export default function SampleList({samples,selectedId,isPlaying,isSounding,recording,hovered,onSelect,onToggle,onHover}){
  const next=PARTS.findIndex((_,part)=>!samples.some(s=>s.part===part));
  return PARTS.map((part,index)=>{
    const sample=samples.find(s=>s.part===index),active=sample&&isPlaying(sample.id);
    const isSelected=!!sample&&sample.id===selectedId;
    const state=!sample?(recording&&index===next?"recording":"empty"):isSounding(sample)?"sounding":active?"active":"muted";
    return <div key={index} data-trace={index} data-state={state} data-selected={String(isSelected)} data-hovered={String(hovered===index)} className="trace"
      onPointerEnter={()=>sample&&onHover(index)} onPointerLeave={()=>onHover(null)}>
      <button type="button" className="trace-trigger" disabled={!sample} aria-label={sample?`${sample.label}: ${active?"выключить":"включить"}`:`Свободная позиция ${index+1}`}
        aria-pressed={!!active} onClick={()=>{onToggle(sample);onSelect(sample);}}>
        <span className="trace-index">{String(index+1).padStart(2,"0")}</span>
        <span className="trace-wave" aria-hidden="true"><i/><i/><i/><i/><i/></span>
      </button>
      {sample?<button type="button" className="trace-label" title={sample.label} aria-label={`Настроить ${sample.label}`} onClick={()=>onSelect(sample)}>{sample.label}</button>:<span className="trace-label" title={part}>{recording&&index===next?"Запись":part}</span>}
    </div>;
  });
}
