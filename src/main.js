import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import SampleList from './SampleList.jsx';
import {World,PARTS} from './scene.js';
import {SoundEngine,demoBlob} from './audio.js';
import { createComposition } from './composition.js';
import * as db from './store.js';
const $=id=>document.getElementById(id);let samples=[],selected=null,mode='personal',demoStage=1,recorder,stream,chunks=[],startedAt,timer,pending,previewURL;const engine=new SoundEngine();let world;const notify=text=>{$('notice').textContent=text;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('notice').textContent='',6500)};
try{world=new World($('world'),part=>{const s=current().find(s=>s.part===part);if(s)select(s)})}catch(e){$('webglFallback').hidden=false;console.error(e)}
const demoSamples=Array.from({length:9},(_,i)=>({id:'demo-'+i,label:['Тёплый воздух','Отражение','Дальний свет','Прикосновение','Эхо','Порог','Высота','Горизонт','Связь'][i],part:i,blob:demoBlob(i),controls:db.defaults(),duration:4}));
let activeDemoSounds = 0;
let demoRun = 0;
let demoAudioQueue = Promise.resolve();
let stopComposition;
let compositionRequest = 0;
const scoreButton = $('autoScore');

function stopScore() {
  compositionRequest++;
  stopComposition?.();
  stopComposition = undefined;
  scoreButton.setAttribute('aria-pressed', 'false');
}

scoreButton.onclick = async () => {
  if (scoreButton.getAttribute('aria-pressed') === 'true') {
    stopScore();
    return;
  }
  scoreButton.setAttribute('aria-pressed', 'true');
  const request = ++compositionRequest;
  try {
    await engine.ready();
    if (request !== compositionRequest || mode !== 'demo') return;
    demoRun++;
    engine.stop();
    stopComposition = createComposition(engine.limiter, stage => {
      demoStage = stage;
      $('demoStep').textContent = String(stage).padStart(2, '0') + ' / 08';
      render();
    });
  } catch {
    if (request !== compositionRequest) return;
    stopScore();
    notify('Не удалось запустить автопартитуру');
  }
};

function current() {
  return mode === 'demo' ? demoSamples.slice(0, activeDemoSounds) : samples;
}

function refreshDemoAudio() {
  if (mode !== 'demo') return;
  const previous = activeDemoSounds;
  const limit = demoStage - 1;
  activeDemoSounds = Math.min(activeDemoSounds, limit);
  while (activeDemoSounds < limit && (!world || world.hasDemoSoundCue(activeDemoSounds + 2))) {
    activeDemoSounds++;
  }
  if (previous === activeDemoSounds) return;

  if (activeDemoSounds < previous) {
    for (const sample of demoSamples.slice(activeDemoSounds, previous)) engine.stopVoice(sample.id);
    if (selected && !current().includes(selected)) {
      selected = null;
      $('editor').classList.add('hidden');
    }
  } else {
    const run = demoRun;
    for (let index = previous; index < activeDemoSounds; index++) {
      const isCurrent = () => mode === 'demo' && run === demoRun && index < activeDemoSounds;
      demoAudioQueue = demoAudioQueue.then(() => {
        if (isCurrent() && !stopComposition) return engine.playAll([demoSamples[index]], isCurrent);
      }).catch(() => {
        if (isCurrent()) notify('Не удалось запустить демонстрационный звук');
      });
    }
  }
  updateSampleSummary(current());
  renderSamples();
}

function enter(){world?.enter();$('intro').classList.add('hidden');['dock'].forEach(id=>$(id).classList.remove('hidden'));engine.ready().catch(()=>notify('Нажми воспроизведение, чтобы включить звук'));render()}
$('enter').onclick=enter; $('openLibrary').onclick=()=>$('library').classList.toggle('hidden');
function sceneUpdate(){if(mode==='demo'){world?.demo(demoStage);$('stageNumber').textContent=String(demoStage).padStart(2,'0');$('stageTitle').textContent=['','ПРОСТРАНСТВО ОЖИДАЕТ','LIDAR СТЕН','КРИСТАЛЛИЗАЦИЯ СТЕН','LIDAR ПОТОЛКА','ФОРМИРОВАНИЕ ПОЛА','ПЕРЕДНИЕ КОЛОННЫ','ВЫХОД НАРУЖУ','ОБЩИЙ ПЛАН'][demoStage];$('stageHint').textContent='Демонстрация · синтезированные звуки';return}world?.setParts(samples.map(s=>s.part));const count=samples.length;$('stageNumber').textContent=String(Math.min(count+1,9)).padStart(2,'0');$('stageTitle').textContent=count?PARTS[samples.at(-1).part].toUpperCase():'ПРОСТРАНСТВО ОЖИДАЕТ';$('stageHint').textContent=count?'Нажми на архитектуру, чтобы изменить её звучание':'Один звук — начало архитектуры'}
const sampleRoot = createRoot($('samples'));

function renderSamples(list = current()) {
  sampleRoot.render(createElement(SampleList, {
    samples: list,
    selectedId: selected?.id,
    personal: mode !== 'demo',
    isPlaying: id => engine.playing(id),
    onSelect: select,
    onToggle: sample => engine.toggle(sample).then(render).catch(() => notify('Не удалось воспроизвести этот файл')),
    onDelete: deleteSample,
  }));
}

function updateSampleSummary(list) {
  $('empty').hidden = list.length > 0;
  $('count').textContent = String(list.length).padStart(2, '0');
}

function render() {
  const list = current();
  updateSampleSummary(list);
  renderSamples(list);
  sceneUpdate();
}

async function deleteSample(sample) {
  try {
    await db.remove(sample.id);
    engine.delete(sample.id);
    samples = samples.filter(item => item.id !== sample.id);
    if (selected?.id === sample.id) {
      selected = null;
      $('editor').classList.add('hidden');
    }
    render();
  } catch {
    notify('Не удалось удалить запись');
  }
}
const params=[['volume','Громкость',-36,0,1,'дБ'],['pan','Панорама',-1,1,.05,''],['rate','Скорость',.25,2,.05,'×'],['filter','Срез частот',100,18000,100,'Гц'],['reverb','Пространство',0,.8,.01,''],['delay','Эхо',0,.65,.01,''],['fade','Мягкость входа',.01,2,.01,'с']];
function select(s){selected=s;$('editor').classList.remove('hidden');$('selectedName').textContent=s.label;$('parameters').replaceChildren();for(const [key,title,min,max,step,unit] of params){const label=document.createElement('label');label.className='param';label.append(title);const out=document.createElement('span');out.textContent=s.controls[key]+' '+unit;const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=s.controls[key];input.setAttribute('aria-label',title);input.oninput=()=>{s.controls[key]=Number(input.value);out.textContent=input.value+' '+unit;engine.update(s)};input.onchange=()=>{if(mode!=='demo')db.put(s).catch(()=>notify('Не удалось сохранить настройку'))};label.append(out,input);$('parameters').append(label)}const label=document.createElement('label');label.className='param';const loop=document.createElement('input');loop.type='checkbox';loop.checked=s.controls.loop;loop.onchange=()=>{s.controls.loop=loop.checked;engine.update(s);if(mode!=='demo')db.put(s).catch(()=>notify('Не удалось сохранить настройку'))};label.append(loop,' По кругу');$('parameters').append(label);render()}
$('closeEditor').onclick=()=>$('editor').classList.add('hidden');$('playAll').onclick=()=>engine.playAll(current()).then(render).catch(()=>notify('Не удалось запустить звучание'));$('stopAll').onclick=()=>{stopScore();engine.stop();render()};$('mute').onclick=()=>{$('mute').textContent=engine.mute()?'Без звука':'Звук'};$('view').onclick=()=>{world?.wide(!world.exterior);$('view').textContent=world?.exterior?'Приблизиться':'Отдалиться'};
$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
$('demo').onclick=()=>{if(recorder?.state==='recording'){notify('Сначала заверши запись');return}stopScore();engine.stop();demoRun++;activeDemoSounds=0;mode='demo';demoStage=1;$('demoStep').textContent='01 / 08';selected=null;$('editor').classList.add('hidden');$('demoBar').classList.remove('hidden');enter();render();notify('Проявление · демонстрационный звук')};function step(d){demoStage=Math.max(1,Math.min(8,demoStage+d));$('demoStep').textContent=String(demoStage).padStart(2,'0')+' / 08';render();refreshDemoAudio()} $('prevStage').onclick=()=>step(-1);$('nextStage').onclick=()=>step(1);$('exitDemo').onclick=()=>{stopScore();engine.stop();demoRun++;activeDemoSounds=0;mode='personal';selected=null;$('editor').classList.add('hidden');$('demoBar').classList.add('hidden');if(world){world.demoStage=null;world.wide(false)}render()};
async function preview(blob,name){if(!blob.size)throw Error('Пустой файл');const a=await blob.arrayBuffer();const b=await engineContext().decodeAudioData(a);pending={blob,duration:b.duration};if(previewURL)URL.revokeObjectURL(previewURL);previewURL=URL.createObjectURL(blob);$('preview').src=previewURL;$('label').value=name||'';$('captureDialog').showModal()}
let decodeContext;function engineContext(){return decodeContext??=new AudioContext()}
$('import').onclick=()=>{if(mode==='demo'){notify('Заверши демо, чтобы добавить свой звук');return}$('file').click()};$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;try{if(f.size>50*1024*1024)throw Error('Файл больше 50 МБ');await preview(f,f.name.replace(/\.[^.]+$/,''))}catch(e){notify(e.message==='Файл больше 50 МБ'?e.message:'Этот аудиофайл не удалось прочитать')}$('file').value=''};
$('record').onclick=async()=>{if(mode==='demo'){notify('Заверши демо, чтобы записать свой звук');return}if(recorder?.state==='recording'){recorder.stop();return}try{stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=async()=>{clearInterval(timer);stream.getTracks().forEach(t=>t.stop());$('record').classList.remove('recording');$('record').querySelector('span').textContent='Оставить звук';try{await preview(new Blob(chunks,{type:recorder.mimeType}),'')}catch{notify('Запись не удалось прочитать')}};recorder.start();startedAt=Date.now();$('record').classList.add('recording');timer=setInterval(()=>{const seconds=Math.floor((Date.now()-startedAt)/1000);$('record').querySelector('span').textContent='Стоп · '+seconds+' с';if(seconds>=120)recorder.stop()},250)}catch(e){stream?.getTracks().forEach(t=>t.stop());notify('Микрофон недоступен. Разреши доступ в браузере или импортируй аудиофайл.')}};
function clearPreview(){$('preview').pause();$('preview').removeAttribute('src');if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;pending=null;$('captureDialog').close()}
$('discard').onclick=clearPreview;$('captureDialog').addEventListener('cancel',clearPreview);$('save').onclick=async()=>{if(!pending)return;$('save').disabled=true;try{const occupied=new Set(samples.map(s=>s.part));let part=PARTS.findIndex((_,i)=>!occupied.has(i));if(part<0)part=samples.length%PARTS.length;const s={id:crypto.randomUUID(),timestamp:Date.now(),label:$('label').value.trim()||'Звук '+(samples.length+1),...pending,part,controls:db.defaults()};await db.put(s);samples.push(s);await engine.add(s);clearPreview();render();select(s);if([0,1,2,3,4,5].every(i=>samples.some(s=>s.part===i))){setTimeout(()=>world?.wide(true),4500)}notify('След остался.')}catch{notify('Не удалось сохранить звук. Проверь свободное место в браузере.')}finally{$('save').disabled=false}};
try{samples=(await db.all()).sort((a,b)=>a.timestamp-b.timestamp);render()}catch{notify('Локальное хранилище недоступно. Разреши хранение данных для этого сайта.')}
window.addEventListener('pagehide',()=>{stopScore();demoRun++;engine.stop();stream?.getTracks().forEach(t=>t.stop())});setInterval(refreshDemoAudio, 80);
setInterval(renderSamples, 600);
