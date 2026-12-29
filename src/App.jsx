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
          <nav>
            <button id="help">О работе</button>
          </nav>
        </header>
        <section className="intro" id="intro">
          <button id="enter" disabled>коснуться тишины</button>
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
              <span className="play-icon" aria-hidden="true" />
            </button>
            <button id="stopAll" aria-label="Остановить все слои">
              ■
            </button>
            <button id="randomScore" type="button" title="Новая вариация с начала следующей секвенции (R)" aria-label="Случайная вариация">
              рандом
            </button>
            <button id="autoScore" type="button" aria-pressed="false" title="Автоматизация параметров по времени (A)">
              авто
            </button>
            <button id="openPerformance" type="button" aria-expanded="false" aria-controls="performancePanel" title="Исполнение (S)">исполнение</button>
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
        <aside id="performancePanel" className="panel hidden" aria-label="Управление исполнением"></aside>
        <aside id="debugPanel" className="panel hidden" aria-label="Отладчик аудиодвижка"></aside>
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
          <p>запусти музыку. каждый сохранённый звук открывает новую часть пространства.</p>
          <p>запиши или импортируй звук. он войдёт в общую секвенцию. в следах можно прослушать запись отдельно.</p>
          <p>рандом (R) создаёт одну вариацию. авто (A) плавно меняет панораму, фильтры и пространство. включи авто и нажми рандом, чтобы новая вариация появлялась каждые 16 шагов. повторное нажатие рандом выключает этот режим. приближение и отдаление влияют на глубину звука. исполнение (S) открывает редактируемый секвенсор, плотность, модуляторы и микшер. клавиши 1–5 включают и выключают слои. D открывает отладчик. выбери запись или часть пространства, чтобы настроить эффекты.</p>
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
