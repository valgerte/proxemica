import React from "react";
import {
  MAX_MANUAL_STEPS, STEP_COUNT, PROFILE_FIELDS, TRACK_IDS, TRACK_LABELS,
  VOICE_IDS, samePattern,
} from "./live-settings.js";
import { PHRASES_PER_CYCLE } from "./conductor.js";

export function SequenceRow({ id, generated, sounding, desired, applied, active, playing, onStep, onReset }) {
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
          {waiting ? "с шага 1 следующей секвенции" : desired === null ? "генерация" : "вручную"}
        </span>
        <button type="button" className="live-reset-row" disabled={desired === null}
          aria-label={`вернуть генерацию: ${title}`} onClick={onReset}>↺</button>
      </div>
      <div className="live-grid" role="group" aria-label={`секвенция: ${title}`}>
        {Array.from({ length: STEP_COUNT }, (_, step) => (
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
  settings, frame, generatedFallback, playing, mutes, autoRandom, onClose, onPatternStep,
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
            <span>{frame ? `цикл ${frame.form.cycle + 1} · секвенция ${frame.form.phrase + 1}/${PHRASES_PER_CYCLE} · шаг ${frame.step + 1}/${STEP_COUNT}` : "остановлено"}</span>
            <span>до 8 шагов на голос</span>
          </div>
          <p className="live-hint">Выбери шаги. Изменения вступят с первого шага следующей секвенции. ↺ возвращает генерацию. Ручные ряды сохраняются при Random и Auto.</p>
          {VOICE_IDS.map((id) => <SequenceRow key={id} id={id}
            generated={generated[PROFILE_FIELDS[id]]}
            sounding={frame?.profile[PROFILE_FIELDS[id]]}
            desired={settings.patterns[id]} applied={frame?.manualPatterns?.[id] ?? null}
            active={frame?.step} playing={playing}
            onStep={(step, base) => onPatternStep(id, step, base)} onReset={() => onPatternReset(id)} />)}
          <div className="live-row" data-track="samples">
            <div className="live-row-head"><span>записи</span><span className="live-row-state">по звуковым следам</span></div>
            <div className="live-grid live-sample-grid" aria-label="Секвенция записей">
              {Array.from({ length: STEP_COUNT }, (_, step) =>
                <span key={step} data-hit={String(Boolean(frame?.plan.some((event) => event.step === step)))}
                  data-current={frame?.step === step ? "true" : undefined}>{step + 1}</span>)}
            </div>
          </div>
        </div>
      ) : (
        <div id="live-expression">
          <section className="live-expression-group">
            <h3>дирижёр</h3>
            <ControlRange label="Плотность" value={settings.density} format={percent}
              onChange={(value) => onSetting("density", value)} />
            <h3>модуляторы</h3>
            <p className="live-hint">При включённом Auto параметры движутся по заданным кривым.</p>
            <ControlRange label="LFO панорамы" value={settings.depths.pan} format={percent}
              onChange={(value) => onDepth("pan", value)} />
            <ControlRange label="LFO фильтра" value={settings.depths.filter} format={percent}
              onChange={(value) => onDepth("filter", value)} />
            <ControlRange label="Плавный дрейф" value={settings.depths.drift} format={percent}
              onChange={(value) => onDepth("drift", value)} />
            <label className="live-checkbox"><input type="checkbox" checked={settings.autoRhythm} disabled={autoRandom}
              onChange={(event) => onSetting("autoRhythm", event.currentTarget.checked)} />
              Sample &amp; Hold · смена ритма каждые 2 секвенции</label>
              {autoRandom && <p className="live-hint">Сейчас ритмом управляет рандом + авто.</p>}
          </section>
          <section className="live-expression-group">
            <h3>микшер · 1–5</h3>
            {TRACK_IDS.map((id) => (
              <div className="live-mix-row" key={id}>
                <ControlRange label={`Уровень: ${TRACK_LABELS[id]}`} value={settings.trims[id]}
                  min={-24} max={0} step={1} format={(value) => `${value} дБ`}
                  onChange={(value) => onTrim(id, value)} />
                <button type="button" aria-pressed={mutes[id]} onClick={() => onMute(id, !mutes[id])}
                  aria-label={`мьют: ${TRACK_LABELS[id]}`}>M</button>
              </div>
            ))}
          </section>
        </div>
      )}
      <button type="button" className="live-reset-all" onClick={onResetAll}>сбросить настройки исполнения</button>
    </>
  );
}
