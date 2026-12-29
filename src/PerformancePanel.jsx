import React from "react";
import {
  MAX_MANUAL_STEPS, STEP_COUNT, PROFILE_FIELDS, TRACK_IDS, TRACK_LABELS,
  VOICE_IDS, samePattern,
} from "./live-settings.js";
import { PHRASES_PER_CYCLE } from "./conductor.js";

export function SequenceRow({ id, generated, sounding, desired, applied, active, playing, length = STEP_COUNT, onStep, onReset }) {
  const title = TRACK_LABELS[id];
  const steps = desired ?? generated ?? [];
  const waiting = playing && !samePattern(desired, applied);
  return (
    <section className="live-row" data-track={id} data-pending={String(waiting)}
      data-mode={desired === null ? "generator" : "manual"}
      data-sounding={(sounding ?? []).join(",")}>
      <div className="live-row-head">
        <span>{title}</span>
        <span className="live-row-state" aria-live="polite">
          {waiting ? "со следующего цикла" : desired === null ? "генерация" : "вручную"}
        </span>
        <button type="button" className="live-reset-row" disabled={desired === null}
          aria-label={`вернуть генерацию: ${title}`} onClick={onReset}>↺</button>
      </div>
      <div className="live-grid" role="group" aria-label={`секвенция: ${title}`}>
        {Array.from({ length }, (_, step) => (
          <button type="button" key={step} data-step={step}
            aria-label={`${title}, шаг ${step + 1}`}
            aria-pressed={steps.includes(step)}
            disabled={!steps.includes(step) && steps.length >= MAX_MANUAL_STEPS}
            data-current={active === step ? "true" : undefined}
            data-sounding={(sounding ?? []).includes(step) ? "true" : undefined}
            onClick={() => onStep(step, generated)}>{step + 1}</button>
        ))}
      </div>
    </section>
  );
}

export function ControlRange({ label, value, min = 0, max = 1, step = 0.05, format, onChange }) {
  return (
    <label className="live-range">
      <span>{label}</span>
      <output>{format(value)}</output>
      <input type="range" min={min} max={max} step={step} value={value}
        aria-label={label} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
    </label>
  );
}

const percent = (value) => `${Math.round(value * 100)}%`;
export default function PerformancePanel({
  settings, frame, generatedFallback, playing, metrics, mutes, autoRandom, onClose, onPatternStep,
  onPatternReset, onSetting, onDepth, onTrim, onMute, onResetAll,
}) {
  const generated = frame?.generatedProfile ?? generatedFallback;
  const [tab, setTab] = React.useState("sequence");
  return (
    <>
      <div className="panel-head">
        <strong>исполнение</strong>
        <button type="button" onClick={onClose} aria-label="Закрыть панель исполнения">×</button>
      </div>
      <nav className="live-tabs" aria-label="Управление исполнением">
        {[[ "sequence", "секвенсор" ], [ "expression", "звук" ]].map(([id, label]) => (
          <button type="button" key={id} aria-pressed={tab === id}
            onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      {tab === "sequence" ? (
        <div id="live-sequence" data-variation={frame?.profileIndex ?? 0}>
          <div className="live-position">
            <span>{frame ? `цикл ${frame.form.cycle + 1} · такт ${Math.floor(frame.step/8)+1} · шаг ${frame.step + 1}/${frame.length}` : "остановлено"}</span>
            <span>до 8 активных шагов на голос</span>
          </div>
          <p className="live-hint">Выбери шаги. Изменения вступят с первого шага следующего цикла. ↺ возвращает генерацию. Ручные ряды сохраняются при случайной вариации и автоматизации.</p>
          {VOICE_IDS.map((id) => <SequenceRow key={id} id={id}
            generated={generated[PROFILE_FIELDS[id]]}
            sounding={frame?.profile[PROFILE_FIELDS[id]]}
            desired={settings.patterns[id]} applied={frame?.manualPatterns?.[id] ?? null}
            active={frame?.step} playing={playing} length={settings.length}
            onStep={(step, base) => onPatternStep(id, step, base)} onReset={() => onPatternReset(id)} />)}
          <div className="live-row" data-track="samples">
            <div className="live-row-head"><span>записи</span><span className="live-row-state">по звуковым следам</span></div>
            <div className="live-grid live-sample-grid" aria-label="Секвенция записей">
              {Array.from({ length: settings.length }, (_, step) =>
                <span key={step} data-hit={String(Boolean(frame?.plan.some((event) => event.step === step)))}
                  data-current={frame?.step === step ? "true" : undefined}>{step + 1}</span>)}
            </div>
          </div>
        </div>
      ) : (
        <div id="live-expression">
          <section className="live-expression-group">
            <h3>Исполнение</h3>
            <label className="live-range"><span>Музыкальное состояние</span><select aria-label="Музыкальное состояние" value={settings.preset} onChange={event=>{
              const preset=event.target.value; onSetting("preset",preset);
            }}>{Object.entries({silence:"Тишина",refraction:"Преломление",breathing:"Дыхание",echoes:"Отголоски",crystallization:"Кристаллизация"}).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
            <ControlRange label="Темп" value={settings.bpm} min={48} max={120} step={1} format={v=>v+" уд/мин"} onChange={v=>onSetting("bpm",v)}/>
            <label className="live-range"><span>Длина цикла</span><select aria-label="Длина цикла" value={settings.length} onChange={e=>onSetting("length",Number(e.target.value))}>{[8,12,16].map(n=><option key={n}>{n}</option>)}</select></label>
            <ControlRange label="Высота" value={settings.pitch} min={-12} max={12} step={1} format={v=>v+" полутонов"} onChange={v=>onSetting("pitch",v)}/>
            <ControlRange label="Длительность" value={settings.duration} min={.2} max={1.8} step={.05} format={v=>v.toFixed(2)+"×"} onChange={v=>onSetting("duration",v)}/>
            <ControlRange label="Вероятность" value={settings.probability} format={percent} onChange={v=>onSetting("probability",v)}/>
            <h3>Дирижёр</h3>
            <ControlRange label="Плотность" value={settings.density} format={percent}
              onChange={(value) => onSetting("density", value)} />
            <h3>модуляторы</h3>
            <p className="live-hint">При включённом Авто параметры движутся по заданным кривым.</p>
            <ControlRange label="LFO панорамы" value={settings.depths.pan} format={percent}
              onChange={(value) => onDepth("pan", value)} />
            <ControlRange label="LFO фильтра" value={settings.depths.filter} format={percent}
              onChange={(value) => onDepth("filter", value)} />
            <ControlRange label="Плавный дрейф" value={settings.depths.drift} format={percent}
              onChange={(value) => onDepth("drift", value)} />
            <label className="live-checkbox"><input type="checkbox" checked={settings.autoRhythm} disabled={autoRandom}
              onChange={(event) => onSetting("autoRhythm", event.currentTarget.checked)} />
              Смена ритма каждые два цикла</label>
              {autoRandom && <p className="live-hint">Сейчас ритмом управляет рандом + авто.</p>}
          </section>
          <section className="live-expression-group">
            <h3>Вся композиция: эффекты</h3>
            {[
              ["volume","Громкость",-24,0,1],["pan","Панорама",-1,1,.05],["filter","Фильтр",300,18000,100],
              ["resonance","Резонанс",.2,8,.1],["delay","Эхо",0,.5,.01],["reverb","Реверберация",0,.65,.01]
            ].map(([key,label,min,max,step])=><ControlRange key={key} label={label} value={settings.master[key]} min={min} max={max} step={step} format={v=>Number(v.toFixed(2))} onChange={v=>onSetting("master",{...settings.master,[key]:v})}/>)}
            {Object.entries({filterOn:"Фильтр",resonanceOn:"Резонанс",delayOn:"Эхо",reverbOn:"Реверберация",panOn:"Панорама"}).map(([key,label])=><label key={key} className="live-checkbox"><input type="checkbox" checked={settings.master[key]} onChange={event=>onSetting("master",{...settings.master,[key]:event.target.checked})}/>{label}</label>)}
          </section>
          <section className="live-expression-group">
            <h3>Микшер</h3>
            <label className="live-range"><span>Уровень выхода</span><meter min={-60} max={0} value={Math.max(-60,metrics?.master??-60)} aria-label="Уровень выхода" /><output>{Math.round(metrics?.master??-90)} дБ</output></label>
            {TRACK_IDS.map((id) => (
              <div className="live-mix-row" key={id}>
                <ControlRange label={`Уровень: ${TRACK_LABELS[id]}`} value={settings.trims[id]}
                  min={-24} max={0} step={1} format={(value) => `${value} дБ`}
                  onChange={(value) => onTrim(id, value)} />
                <button type="button" aria-pressed={mutes[id]} onClick={() => onMute(id, !mutes[id])}
                  aria-label={`выключить: ${TRACK_LABELS[id]}`}>Выкл.</button>
              </div>
            ))}
          </section>
        </div>
      )}
      <button type="button" className="live-reset-all" onClick={onResetAll}>сбросить настройки исполнения</button>
    </>
  );
}
