import React from "react";

const RANGES = [
  ["volume","Громкость",-36,0,1," дБ"],
  ["rate","Скорость",.25,2,.05,"×"],
  ["pitch","Высота",-12,12,1," пт"],
  ["probability","Вероятность",0,1,.05,"%"],
];

export default function TraceControls({ trace, onControl, onSequence, onDelete }) {
  return <div className="trace-controls">
    {RANGES.map(([key,label,min,max,step,unit]) => {
      const sequence = key === "probability";
      const value = sequence ? trace.sequence[key] : trace.controls[key];
      return <label className="trace-range" key={key}>
        <span>{label}</span><output>{sequence ? Math.round(value*100)+unit : Math.round(value*100)/100+unit}</output>
        <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
          onChange={e => (sequence ? onSequence : onControl)(key,e.currentTarget.valueAsNumber)}/>
      </label>;
    })}
    <div className="trace-actions">
      {[["grain","Гранулы","Гранулярная обработка"],["reverse","Реверс","Обратное воспроизведение"]].map(([key,label,title]) => <button type="button" key={key} aria-pressed={trace.controls[key]} aria-label={title} onClick={() => onControl(key,!trace.controls[key])}>{label}</button>)}
      <button type="button" className="delete-trace" onClick={onDelete}>Удалить след</button>
    </div>
  </div>;
}
