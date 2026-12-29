import React from "react";
import { MAX_MANUAL_STEPS, PROFILE_FIELDS, TRACK_LABELS, VOICE_IDS, samePattern } from "./live-settings.js";

export default function SequenceControls({ settings, frame, fallback, trace, playing, onLength, onStep, onReset, onTraceStep }) {
  const [voice, setVoice] = React.useState("keys");
  const field = PROFILE_FIELDS[voice];
  const generated = (frame?.generatedProfile ?? fallback)[field].filter(step => step < settings.length);
  const desired = settings.patterns[voice];
  const manual = trace ? trace.sequence.step !== -1 : desired !== null;
  const steps = trace ? (manual ? [trace.sequence.step % settings.length] : (frame?.plan ?? []).filter(e => e.id === trace.id).map(e => e.step))
    : desired ?? generated;
  const waiting = !trace && playing && !samePattern(desired, frame?.manualPatterns?.[voice] ?? null);
  const reset = () => trace ? onTraceStep(-1) : onReset(voice);

  return <section className="inline-sequence" data-track={trace ? "trace" : voice} data-pending={String(waiting)} data-mode={manual ? "manual" : "generator"}
    data-sounding={(trace ? (frame?.plan ?? []).filter(e => e.id === trace.id).map(e => e.step) : frame?.profile?.[field] ?? []).join(",")}>
    <div className="sequence-options">
      <label className="sequence-voice"><span>Ритм</span>{trace
        ? <span className="sequence-trace">{trace.label}</span>
        : <select aria-label="Голос для ритма" value={voice} onChange={e => setVoice(e.target.value)}>{VOICE_IDS.map(id => <option value={id} key={id}>{TRACK_LABELS[id]}</option>)}</select>}</label>
      <select aria-label="Длина цикла" title="Длина цикла в шагах" value={settings.length} onChange={e => onLength(Number(e.target.value))}>{[8,12,16].map(n => <option value={n} key={n}>{n}</option>)}</select>
      <button type="button" className="sequence-reset" onClick={reset} disabled={!manual} title="Вернуть автоматический ритм" aria-label="Вернуть автоматический ритм">К генерации</button>
    </div>
    <div className="sequence-grid" role="group" aria-label={trace ? "Шаг следа" : "Шаги голоса"}>
      {Array.from({ length: settings.length }, (_, step) => <button key={step} type="button"
        data-step={step} aria-label={`Шаг ${step + 1}`} aria-pressed={steps.includes(step)}
        data-current={frame?.step === step ? "true" : undefined}
        disabled={!trace && !steps.includes(step) && steps.length >= MAX_MANUAL_STEPS}
        title={`Шаг ${step + 1}`}
        onClick={() => trace ? onTraceStep(manual && steps.includes(step) ? -1 : step) : onStep(voice, step, generated)}>{step + 1}</button>)}
    </div>
    <span className="sequence-status" aria-live="polite">{waiting ? "со следующего цикла" : manual ? "вручную" : "автоматически"}</span>
  </section>;
}
