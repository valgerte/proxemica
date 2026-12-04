import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import SampleList from './SampleList.jsx';
import {World,PARTS} from './scene.js';
import {SoundEngine} from './audio.js';
import { createComposition } from './composition.js';
import * as db from './store.js';
const $=id=>document.getElementById(id);let samples=[],selected=null,recorder,stream,chunks=[],startedAt,timer,pending,previewURL;const engine=new SoundEngine();let world;const notify=text=>{$('notice').textContent=text;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('notice').textContent='',6500)};
try{world=new World($('world'),part=>{const s=samples.find(s=>s.part===part);if(s)select(s)})}catch(e){$('webglFallback').hidden=false;console.error(e)}
let stopComposition;
let playbackRequest = 0;
let stage = 1;
const stageNames = ['тишина', 'сканирование стен', 'кристаллизация стен', 'сканирование потолка', 'формирование пола', 'передние колонны', 'выход наружу', 'общий план'];

function advanceStage(next) {
  stage = next;
  world?.setStage(stage);
  $('stageNumber').textContent = String(stage).padStart(2, '0');
  $('stageTitle').textContent = stageNames[stage - 1];
  $('view').textContent = world?.exterior ? 'приблизиться' : 'отдалиться';
}

async function play() {
  const request = ++playbackRequest;
  try {
    await engine.ready();
    if (request !== playbackRequest) return;
    await Promise.all(samples.map(sample => engine.add(sample))); if (request !== playbackRequest) return; const sampleSteps = [0,3,6,8,9,11,12,13,15]; stopComposition ??= createComposition(engine.limiter, advanceStage, stage, (bar, offset, time) => { for (const sample of samples) if (sampleSteps[sample.part] === offset) engine.playAt(sample.id, time); });
    
    render();
  } catch {
    notify('не удалось включить звук. нажми воспроизведение, чтобы попробовать снова');
  }
}

function stopScore() {
  playbackRequest++;
  stopComposition?.();
  stopComposition = undefined;
  engine.stop();
}

$('enter').onclick = () => {
  if (!window.confirm('разрешить сайту воспроизводить звук? он нужен для работы синтезатора.')) return;
  play();
  world?.enter();
  $('intro').classList.add('hidden');
  $('dock').classList.remove('hidden');
};
$('openLibrary').onclick = () => $('library').classList.toggle('hidden');
const sampleRoot = createRoot($('samples'));

function renderSamples(list = samples) {
  sampleRoot.render(createElement(SampleList, {
    samples: list,
    selectedId: selected?.id,
    personal: true,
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
  const list = samples;
  updateSampleSummary(list);
  renderSamples(list);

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
function select(s){selected=s;$('editor').classList.remove('hidden');$('selectedName').textContent=s.label;$('parameters').replaceChildren();for(const [key,title,min,max,step,unit] of params){const label=document.createElement('label');label.className='param';label.append(title);const out=document.createElement('span');out.textContent=s.controls[key]+' '+unit;const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=s.controls[key];input.setAttribute('aria-label',title);input.oninput=()=>{s.controls[key]=Number(input.value);out.textContent=input.value+' '+unit;engine.update(s)};input.onchange=()=>{db.put(s).catch(()=>notify('Не удалось сохранить настройку'))};label.append(out,input);$('parameters').append(label)}const label=document.createElement('label');label.className='param';const loop=document.createElement('input');loop.type='checkbox';loop.checked=s.controls.loop;loop.onchange=()=>{s.controls.loop=loop.checked;engine.update(s);db.put(s).catch(()=>notify('Не удалось сохранить настройку'))};label.append(loop,' По кругу');$('parameters').append(label);render()}
$('closeEditor').onclick=()=>$('editor').classList.add('hidden');$('playAll').onclick=()=>{stopScore();play()};$('stopAll').onclick=()=>{stopScore();render()};$('view').onclick=()=>{world?.wide(!world.exterior);$('view').textContent=world?.exterior?'Приблизиться':'Отдалиться'};
$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
async function preview(blob,name){if(!blob.size)throw Error('Пустой файл');const a=await blob.arrayBuffer();const b=await engineContext().decodeAudioData(a);pending={blob,duration:b.duration};if(previewURL)URL.revokeObjectURL(previewURL);previewURL=URL.createObjectURL(blob);$('preview').src=previewURL;$('label').value=name||'';$('captureDialog').showModal()}
let decodeContext;function engineContext(){return decodeContext??=new AudioContext()}
$('import').onclick=()=>{$('file').click()};$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;try{if(f.size>50*1024*1024)throw Error('Файл больше 50 МБ');await preview(f,f.name.replace(/\.[^.]+$/,''))}catch(e){notify(e.message==='Файл больше 50 МБ'?e.message:'Этот аудиофайл не удалось прочитать')}$('file').value=''};
$('record').onclick=async()=>{if(recorder?.state==='recording'){recorder.stop();return}engine.master.mute=true;engine.muted=true;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=async()=>{clearInterval(timer);stream.getTracks().forEach(t=>t.stop());engine.master.mute=false;engine.muted=false;$('record').classList.remove('recording');$('record').querySelector('span').textContent='Оставить звук';try{await preview(new Blob(chunks,{type:recorder.mimeType}),'' )}catch{notify('Запись не удалось прочитать')}};recorder.start();startedAt=Date.now();$('record').classList.add('recording');timer=setInterval(()=>{const seconds=Math.floor((Date.now()-startedAt)/1000);$('record').querySelector('span').textContent='Стоп · '+seconds+' с';if(seconds>=120)recorder.stop()},250)}catch(e){stream?.getTracks().forEach(t=>t.stop());engine.master.mute=false;engine.muted=false;notify('Микрофон недоступен. Разреши доступ в браузере или импортируй аудиофайл.')}};
function clearPreview(){$('preview').pause();$('preview').removeAttribute('src');if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;pending=null;$('captureDialog').close()}
$('discard').onclick=clearPreview;$('captureDialog').addEventListener('cancel',clearPreview);$('save').onclick=async()=>{if(!pending)return;$('save').disabled=true;try{const occupied=new Set(samples.map(s=>s.part));let part=PARTS.findIndex((_,i)=>!occupied.has(i));if(part<0)part=samples.length%PARTS.length;const s={id:crypto.randomUUID(),timestamp:Date.now(),label:$('label').value.trim()||'Звук '+(samples.length+1),...pending,part,controls:db.defaults()};await db.put(s);samples.push(s);await engine.add(s);clearPreview();render();select(s);notify('След остался.')}catch{notify('Не удалось сохранить звук. Проверь свободное место в браузере.')}finally{$('save').disabled=false}};
try{samples=(await db.all()).sort((a,b)=>a.timestamp-b.timestamp);render()}catch{notify('Локальное хранилище недоступно. Разреши хранение данных для этого сайта.')}
window.addEventListener('pagehide',()=>{stopScore();stream?.getTracks().forEach(t=>t.stop())});
setInterval(renderSamples, 600);
