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
            АУДИОВИЗУАЛЬНЫЙ{" "}
            <br />
            СИНТЕЗАТОР ДНЯ
          </span>
        </header>
        <section className="intro" id="intro">
          <button id="enter" disabled>коснуться тишины</button>
        </section>
        <aside id="library" className="panel hidden">
          <div className="panel-head">
            <span className="eyebrow">СЛЕДЫ</span>
            <span id="count">0/6</span>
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
            <button id="playAll" aria-label="Воспроизвести">
              <span className="play-icon" aria-hidden="true" />
            </button>
            <button id="randomScore" type="button" title="Новая вариация со следующего цикла (V)" aria-label="Случайная вариация">
              случайно
            </button>
            <button id="autoScore" type="button" aria-pressed="false" title="Автоматизация параметров по времени (A)">
              авто
            </button>
            <button id="openPerformance" type="button" aria-expanded="false" aria-controls="performancePanel" title="Исполнение (S)">исполнение</button>
            <button id="openLibrary">Следы 0/6</button>
            <select id="scope" aria-label="Область управления"><option value="global">Вся композиция</option><option value="local">Выбранный след</option></select>
            <button id="repeat" aria-pressed="false">Повтор</button>
            <button id="resetScope">Сбросить</button>
            <span id="position" aria-live="off">Такт 1 · шаг 1</span>
          </div>
          <div className="capture">
            <button id="record" className="primary">
              <b className="record-dot"></b>
              <span>Принести звук</span>
            </button>
            <button id="import">Импорт</button>
            <input id="file" type="file" accept="audio/*" hidden />
          </div>
          <button id="view">Отдалиться</button>
        </footer>
        <aside id="performancePanel" className="panel hidden" aria-label="Управление исполнением"></aside>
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

      </div>
    </>
  );
}
