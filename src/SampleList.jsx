import React from "react";
import { PARTS } from "./scene.js";
import { TRACE_THEMES } from "./themes.js";
export default function SampleList({samples,selectedId,isPlaying,isSounding,getLevel,recording,hovered,onDelete,onSelect,onToggle,onHover}){
  const next=PARTS.findIndex((_,part)=>!samples.some(s=>s.part===part));
  return PARTS.map((part,index)=>{
    const sample=samples.find(s=>s.part===index),active=sample&&isPlaying(sample.id);
    const isSelected=!!sample&&sample.id===selectedId;
    const state=!sample?(recording&&index===next?"recording":"empty"):isSounding(sample)?"sounding":active?"active":"muted";
    return <div key={index} data-trace={index} data-state={state} data-level={sample?Math.round(getLevel(sample.id)):-90} data-selected={String(isSelected)} data-hovered={String(hovered===index)} className="trace"
      onPointerEnter={()=>sample&&onHover(index)} onPointerLeave={()=>onHover(null)}>
      <button type="button" className="trace-trigger" disabled={!sample} title={sample?`Настроить: ${TRACE_THEMES[index].name}`:TRACE_THEMES[index].name} aria-label={sample?`Выбрать ${sample.label}`:`Свободная позиция ${index+1}`}
        aria-pressed={isSelected} onClick={()=>onSelect(sample)}>
        <span className="trace-index">{String(index+1).padStart(2,"0")}</span>
        <span className="trace-wave" aria-hidden="true" style={{"--wave-level":sample&&active?Math.max(.35,Math.min(1,(getLevel(sample.id)+60)/40)):.35}}><i/><i/><i/><i/><i/></span>
      </button>
      {sample?<button type="button" className="trace-label" title={active?"Выключить звук":"Включить звук"} aria-label={`${sample.label}: ${active?"выключить":"включить"}`} aria-pressed={!!active} onClick={()=>onToggle(sample)}>{TRACE_THEMES[index].name}</button>:<span className="trace-label" title={part}>{recording&&index===next?"Запись":TRACE_THEMES[index].name}</span>}
      {sample && <button className="remove" aria-label={`удалить след ${index+1}`} title="удалить след" onClick={()=>onDelete(sample)}>×</button>}
    </div>;
  });
}
