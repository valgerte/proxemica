import React from "react";
import Wordmark from "./Wordmark.jsx";

export const PRESETS=[
  ["silence","Тишина"],["refraction","Преломление"],["breathing","Дыхание"],
  ["echoes","Отголоски"],["crystallization","Кристаллизация"],
];
function restartAtHome(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  // Returning to the starting screen preserves the local sound memory.
  document.getElementById("finish").click();
}
export default function App(){
  return <>
    <canvas id="world" aria-label="Интерактивная архитектура звука"></canvas>
    <p id="webglFallback" hidden>3D-сцена недоступна в этом браузере.<br/>Звуком можно управлять ниже.</p>
    <div id="app">
      <header className="topbar">
        <a className="brand" href={import.meta.env.BASE_URL} onClick={restartAtHome} aria-label="Проксемика: на стартовый экран"><Wordmark/></a>
        <div className="top-tools hidden" id="topTools">
          <label className="theme-control">
            <select id="theme" aria-label="Музыкальное состояние">{PRESETS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
          </label>
          <div className="navigation"><button id="view">Отдалиться</button><button id="finish" title="Завершить исполнение и вернуться к началу" aria-label="Завершить исполнение">Завершить</button></div>
        </div>
      </header>
      <section className="intro" id="intro">
        <button id="enter" className="action outlined" disabled>Коснуться тишины</button>
      </section>
      <div id="stage" className="sr-only" aria-live="polite">
        <span id="stageNumber">00</span><span id="stageTitle">Тишина</span>
      </div>
      <footer id="dock" className="hidden">
        <div className="dock-details">
          <section id="effectsPanel" className="detail hidden" aria-label="Эффекты">
            <div className="panel-head"><strong id="effectTarget">Вся композиция</strong><button id="resetScope" type="button">Сбросить</button><button id="openEditor" type="button" aria-expanded="false" aria-controls="editor" disabled>Параметры следа</button><button id="closeEffects" aria-label="Закрыть эффекты">×</button></div>
            <div id="effects"></div>
          </section>
          <section id="editor" className="detail hidden" aria-label="Параметры выбранного следа">
            <div className="panel-head"><strong id="selectedName">Звучание</strong><button id="deleteSelected" type="button">Удалить след</button><button id="closeEditor" aria-label="Закрыть параметры">×</button></div>
            <div id="parameters"></div>
          </section>
          <section id="performancePanel" className="detail hidden" aria-label="Управление исполнением"></section>
        </div>
        <div className="dock-grid">
          <section className="dock-section transport" aria-label="Воспроизведение">
            <div className="transport-main">
              <button id="playAll" aria-label="Воспроизвести"><span className="play-icon" aria-hidden="true"/></button>
              <div className="beat-info"><span id="position">Такт 1 · шаг 1</span><div id="sequenceStrip" aria-hidden="true"/></div>
              <label className="tempo-control" htmlFor="tempo">Темп <output id="tempoValue">66</output><input id="tempo" type="range" min="48" max="120" step="1" defaultValue="66" aria-label="Темп композиции"/></label>
            </div>
            <div className="transport-sub"><button id="openPerformance" type="button" aria-expanded="false" aria-controls="performancePanel">Секвенсор и микшер</button><button id="repeat" aria-pressed="false">Повтор</button></div>
          </section>
          <section id="library" className="dock-section" aria-label="Звуковые следы">
            <div className="capture">
              <button id="record" className="primary"><b className="record-dot" aria-hidden="true"/><span>Принести звук</span></button>
              <button id="import">Импорт</button><span id="count" aria-label="Занятые позиции">0/6</span>
              <input id="file" type="file" accept="audio/*" hidden/>
            </div>
            <div id="samples"></div>
          </section>
          <section className="dock-section effect-section" aria-label="Обработка звука">
            <div className="effect-actions">
              <select id="scope" aria-label="Область управления"><option value="global">Вся композиция</option><option value="local">Выбранный след</option></select>
              <button id="randomScore" type="button" title="Новая вариация со следующего цикла (V)" aria-label="Случайная вариация">Случайно</button>
              <button id="autoScore" type="button" aria-pressed="false" title="Автоматизация (A)">Авто</button>
              <button id="openEffects" type="button" aria-expanded="false" aria-controls="effectsPanel">Эффекты</button>
            </div>
          </section>
        </div>
      </footer>
      <div id="notice" role="status" aria-live="polite"></div>
      <dialog id="captureDialog">
        <h2>Звуковой след</h2>
        <audio id="preview" controls aria-label="Прослушать запись"/>
        <div className="dialog-actions"><button id="discard">Не сохранять</button><button id="save" className="primary">Оставить</button></div>
      </dialog>
    </div>
  </>;
}
