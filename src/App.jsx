import React from "react";

function restartAtHome(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const home = event.currentTarget.href;
  if (home !== window.location.href) return;

  event.preventDefault();
  window.location.reload();
}

export default function App() {
  return (
    <>
      <canvas
        id="world"
        aria-label="Архитектура звука, интерактивная трёхмерная сцена"
      ></canvas>
      <p id="webglFallback" hidden>
        В этом браузере недоступна 3D-сцена.
        <br />
        Звук остаётся доступен.
      </p>
      <div id="app">
        <header>
          <a className="brand" href={import.meta.env.BASE_URL} onClick={restartAtHome}>
            <span>проксемика</span>
          </a>
          <span className="eyebrow">
            АУДИОВИЗУАЛЬНЫЙ
            <br />
            СИНТЕЗАТОР ДНЯ
          </span>
          <nav>
            <button id="help">О работе</button>
            <button id="mute" aria-label="приглушить звук" aria-pressed="false" title="выключить звук">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 9h4l5-4v14l-5-4H3z" />
                <path className="sound-on" d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
                <path className="sound-off" d="m16 9 5 6m0-6-5 6" />
              </svg>
            </button>
          </nav>
        </header>
        <section className="intro" id="intro">
          <button id="enter">коснуться тишины</button>
        </section>
        <aside id="library" className="panel hidden">
          <div className="panel-head">
            <span className="eyebrow">СЛЕДЫ</span>
            <span id="count">00</span>
          </div>
          <div id="samples"></div>
          <p id="empty">здесь появятся твои записи.</p>
        </aside>
        <aside id="editor" className="panel hidden">
          <div className="panel-head">
            <span id="selectedName">Звучание</span>
            <button id="closeEditor" aria-label="Закрыть параметры">
              ×
            </button>
          </div>
          <div id="parameters"></div>
        </aside>
        <div id="stage" className="hidden">
          <span id="stageNumber">01</span>
          <div>
            <span className="eyebrow" id="stageTitle">
              ПРОСТРАНСТВО ОЖИДАЕТ
            </span>
            <p id="stageHint">Один звук — начало архитектуры</p>
          </div>
        </div>
        <footer id="dock" className="hidden">
          <div className="transport">
            <button id="playAll" aria-label="Воспроизвести все слои">
              ▶
            </button>
            <button id="stopAll" aria-label="Остановить все слои">
              ■
            </button>
            <button id="openLibrary">Следы</button>
          </div>
          <div className="capture">
            <button id="record" className="primary">
              <b className="record-dot"></b>
              <span>Оставить звук</span>
            </button>
            <button id="import">Принести звук</button>
            <input id="file" type="file" accept="audio/*" hidden />
          </div>
          <button id="view">Отдалиться</button>
        </footer>
        <div id="notice" role="status" aria-live="polite"></div>
        <dialog id="captureDialog">
          <h2>След</h2>
          <input
            id="label"
            maxLength="60"
            placeholder="Имя звука"
            aria-label="Название записи"
          />
          <audio id="preview" controls></audio>
          <div className="dialog-actions">
            <button id="discard">Отпустить</button>
            <button id="save" className="primary">
              Оставить
            </button>
          </div>
        </dialog>
        <dialog id="helpDialog">
          <button id="closeHelp" className="close">
            ×
          </button>
          <span className="eyebrow">ПРОКСЕМИКА</span>
          <h2>Проксемика</h2>
          <p>коснись тишины и прислушайся. вместе с музыкой проявятся стены, своды, пол и колонны.</p>
          <p>можно добавить свой голос или принести аудиофайл. в следах нажми на треугольник, чтобы услышать запись вместе с пространством.</p>
          <p>выбери запись или связанную с ней часть замка, чтобы изменить звучание. твои записи хранятся в этом браузере.</p>
          <a
            href={import.meta.env.BASE_URL + "references/storyboard.png"}
            target="_blank"
            rel="noreferrer"
          >
            Посмотреть художественный покадр ↗
          </a>
        </dialog>
      </div>
    </>
  );
}
