import React from "react";
import { PULSES_PER_PHRASE } from "./performance.js";
import { TRACK_LABELS as names, PROFILE_FIELDS } from "./live-settings.js";
const fmt = (n, digits = 2) => Number.isFinite(n) ? n.toFixed(digits) : "—";

function StepRow({ label, steps, active }) {
  return <div className="debug-steps">
    <span>{label}</span>
    <div>{Array.from({ length: PULSES_PER_PHRASE }, (_, i) =>
      <i key={i} className={[(steps || []).includes(i) ? "hit" : "", i === active ? "now" : ""].join(" ")} title={String(i + 1)} />)}</div>
  </div>;
}

export default function DebugPanel({ snapshot, onClose, onMute, playing, loading, auto, recurring, pending, total, parts, exterior, capture }) {
  const { frame, levels, muted } = snapshot;
  const form = frame?.form;
  const mod = frame?.mod;
  const p = frame?.profile;
  return <>
    <div className="panel-head"><strong>отладчик · D</strong><button onClick={onClose} aria-label="Закрыть отладчик">×</button></div>
    <p id="debug-status">{playing ? "воспроизведение" : loading ? "запуск" : "остановлено"} · авто {auto ? "вкл" : "выкл"} · рандом {recurring ? "автоматический" : pending ? "в очереди" : "готов"} · запись {capture}</p>
    <dl className="debug-meta">
      <dt>форма</dt><dd id="debug-phase">{form?.phase.name ?? "—"}</dd>
      <dt>цикл</dt><dd>{form ? form.cycle + 1 : "—"}</dd>
      <dt>секвенция / шаг</dt><dd id="debug-position">{frame ? `${form.phrase + 1} / ${frame.step + 1}` : "—"}</dd>
      <dt>энергия / плотность</dt><dd id="debug-energy">{fmt(form?.energy)} / {fmt(form?.density)}</dd>
      <dt>дистанция</dt><dd id="debug-distance">{exterior ? "снаружи" : "внутри"} · {fmt(form?.distance)}</dd>
      <dt>следы / части</dt><dd id="debug-parts">{total} / {parts}</dd>
      <dt>вариация</dt><dd id="debug-variation">{frame ? `${frame.profileIndex} · гармония ${frame.phraseIndex + 1}` : "—"}</dd>
      <dt>seed</dt><dd>{frame?.seed ?? "—"}</dd>
    </dl>
    <progress aria-label="Ход музыкального цикла" max={1} value={form?.progress || 0} />
    <h3>секвенсор · 16 шагов</h3>
    {Object.keys(names).map((id) => <StepRow key={id} label={names[id]} active={frame?.step}
      steps={id === "samples" ? frame?.plan.map((event) => event.step) : p?.[PROFILE_FIELDS[id]]} />)}
    <h3>модуляция</h3>
    <dl className="debug-meta" id="debug-mod">
      <dt>LFO · панорама</dt><dd>{fmt(mod?.pan)}</dd>
      <dt>LFO · фильтр</dt><dd>{fmt(mod?.filter)}</dd>
      <dt>smooth random</dt><dd>{fmt(mod?.drift)}</dd>
      <dt>sample &amp; hold</dt><dd>{fmt(mod?.hold)}</dd>
      <dt>глубина авто</dt><dd>{fmt(mod?.amount)}</dd>
      <dt>глубина LFO pan / filter</dt><dd id="debug-depths">{fmt(mod?.depths?.pan)} / {fmt(mod?.depths?.filter)}</dd>
      <dt>глубина дрейфа</dt><dd>{fmt(mod?.depths?.drift)}</dd>
      <dt>фильтр клавиш</dt><dd>{fmt(frame?.targets.keysHz, 0)} Гц</dd>
      <dt>пространство</dt><dd>{fmt(frame?.targets.space)}</dd>
    </dl>
    <h3>микшер · RMS, дБ</h3>
    {["master", ...Object.keys(names)].map((id) => {
      const level = levels[id] ?? -90;
      return <div className="debug-meter" key={id}>
        <span>{names[id] || "выход"}</span>
        <meter min={-90} max={0} low={-60} high={-8} optimum={-24} value={level} data-channel={id} />
        <span>{level <= -90 ? "—" : fmt(level, 1)}</span>
        {id !== "master" && <button aria-pressed={Boolean(muted[id])} aria-label={`выключить канал ${names[id]}`} onClick={() => onMute(id, !muted[id])}>M</button>}
      </div>;
    })}
    <p id="debug-events">события: {Object.entries(frame?.events || {}).map(([id, n]) => `${names[id]} ${n}`).join(" · ") || "—"}</p>
  </>;
}
