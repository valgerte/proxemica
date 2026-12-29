import React from "react";
export const EFFECTS=[
  ["delay","Эхо",0,.65,.01,"delayOn"],
  ["filter","Фильтр",100,18000,100,"filterOn"],
  ["reverb","Реверберация",0,.8,.01,"reverbOn"],
  ["resonance","Резонанс",.2,8,.1,"resonanceOn"],
  ["pan","Пространство",-1,1,.05,"panOn"],
];
export default function QuickEffects({controls,local,disabled,onChange}){
  return <div className="quick-effects">
    {!local && <label className="effect gain">громкость<output>{Math.round(controls.volume)} дБ</output><input aria-label="громкость всей музыки" type="range" min="-24" max="0" value={controls.volume} onChange={e=>onChange("volume",e.target.valueAsNumber)}/></label>}
    {EFFECTS.map(([key,label,min,max,step,enabled])=>{
      const hi=local?max:key==="delay"?.5:key==="reverb"?.65:max;
      const lo=!local&&key==="filter"?300:min;
      const v=controls[key],on=controls[enabled]!==false;
      const val=key==="filter"?Math.round(v/100)/10+" кГц":key==="pan"?Math.round(v*100):key==="resonance"?v.toFixed(1):Math.round(v*100)+"%";
      return <div key={key} className="effect" data-enabled={String(on)}>
        <button type="button" aria-pressed={on} disabled={disabled} title={on?"Выключить "+label:"Включить "+label} onClick={()=>onChange(enabled,!on)}>{label}</button>
        <output>{val}</output>
        <input type="range" min={lo} max={hi} step={step} value={v} disabled={disabled||!on} aria-label={label+" · быстрый регулятор"} onChange={e=>onChange(key,e.currentTarget.valueAsNumber)}/>
      </div>;
    })}
  </div>;
}
