import React from "react";
import Wordmark from "./Wordmark.jsx";

import { STATES } from "./themes.js";
import { VOICE_IDS, TRACK_LABELS } from "./live-settings.js";
export const PRESETS=Object.entries(STATES).map(([id,state])=>[id,state.label]);
export default function App(){
  const [panel,show]=React.useState("следы");
  return <>
    <canvas id="world" aria-label="Интерактивная архитектура звука"></canvas>
    <p id="webglFallback" hidden>3D-сцена недоступна в этом браузере.<br/>Звуком можно управлять ниже.</p>
    <div id="app">
      <header className="topbar">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label="проксемика: начать исполнение"><Wordmark/></a>
        <div className="top-tools hidden" id="topTools">
          <div className="theme-control">
            <div id="themeChoice"/>
            <small id="themeHint"></small>
          </div>
          <div className="notice-slot"><div id="notice" role="status" aria-live="polite"></div></div>
          <div className="navigation"><button title="сменить расстояние до здания" id="view">отдалиться</button><button id="finish" title="Завершить исполнение и вернуться к началу" aria-label="Завершить исполнение">завершить</button></div>
        </div>
      </header>
      <div id="stage" className="sr-only" aria-live="polite">
        <span id="stageNumber">00</span><span id="stageTitle">тишина</span>
      </div>
      <footer id="dock" className="hidden">
        <div className="tray" hidden={!panel}>
          <div hidden={panel!=="следы"}><section id="library" className="dock-section" aria-label="Звуковые следы">
            <div className="capture">
              <button id="record" className="primary"><b className="record-dot" aria-hidden="true"/><span>принести звук</span></button>
              <button id="import">импорт</button><span id="count" aria-label="Занятые позиции">0/6</span>
              <button id="emptyAll" type="button">очистить всё</button><input id="file" type="file" accept="audio/*" hidden/>
            </div>
            <div id="samples"></div>
          </section></div>
          <div hidden={panel!=="голоса"}><section className="dock-section voice-section" aria-label="Голоса композиции">

            <div id="voiceControls">{VOICE_IDS.map(id=><button key={id} type="button" className="voice-button" data-voice={id} aria-pressed="true" aria-label={`Выключить голос: ${TRACK_LABELS[id]}`}><span>{TRACK_LABELS[id]}</span><meter min={-60} max={0} value={-60} aria-label={`Уровень: ${TRACK_LABELS[id]}`}/></button>)}</div>
          </section></div>
          <div hidden={panel!=="ритм"} id="sequenceControls"/>
          <section hidden={panel!=="эффекты"} id="effectsPanel">
            <div id="effects"></div>
            <div id="extras" hidden><div id="traceControls"/></div>
          </section>
        </div>
        <div className="console">
          <div className="transport-main">
              <button id="playAll" aria-label="Воспроизвести"><span className="play-icon" aria-hidden="true"/></button>
              <div className="beat-info"><span id="position">такт 1 · шаг 1</span></div>
              <label className="tempo-control" htmlFor="tempo">темп <output id="tempoValue">66</output><input id="tempo" type="range" min="48" max="120" step="1" defaultValue="66" aria-label="Темп композиции"/></label>
            </div>
          <div className="effect-actions">
              <button id="masterScope">вся музыка</button><button id="localScope">след</button>
              <button id="randomScore" title="случайная вариация (V)">рандом</button><button id="autoScore" title="плавно менять звучание (A)">авто</button>
              <button id="resetScope" type="button">сброс</button>
            </div>
          <div className="panels">{["следы","голоса","ритм","эффекты"].map(name=>
            <button type="button" key={name} aria-expanded={panel===name} aria-pressed={panel===name} onClick={()=>show(panel===name?"":name)}>{name}</button>)}</div>
        </div>
      </footer>
      <dialog id="clearDialog" aria-labelledby="clearTitle">
        <form method="dialog"><p id="clearTitle">удалить все записи и начать заново?</p>
          <div className="dialog-actions"><button value="cancel">отмена</button><button value="clear" className="primary">удалить всё</button></div>
        </form>
      </dialog>
      <dialog id="captureDialog">
        <h2>звуковой след</h2>
        <audio id="preview" controls aria-label="Прослушать запись"/>
        <div className="dialog-actions"><button id="discard">не сохранять</button><button id="save" className="primary">оставить</button></div>
      </dialog>
    </div>
  </>;
}
