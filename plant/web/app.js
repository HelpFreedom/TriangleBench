import {FactoryView,LABELS} from './world.js';
import {eventTarget,location as subject} from './signals.js';
import {button,chart,clock,icon,icons,words} from './ui.js';
const $=id=>document.getElementById(id),form=$('settings-form');let model,view,layout,lastTick=-1,lastTime=0,tab='monitor',busy=false;
icons();let toastTimer;
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3200);}
async function api(path,params){const r=await fetch(path,params);const obj=await r.json();if(!r.ok)throw Error(obj.error||r.status);return obj;}
async function ctl(action,options={}){busy=true;try{const s=await api('/api/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...options})});render(s);}catch(e){toast(e.message);}finally{busy=false;}}
const names={...Object.fromEntries(Object.entries(LABELS).map(([k,v])=>[k,v[0]])),yard:'Проезд'};
function focus(id){if(view.focus(id))$('camera-name').textContent=subject(view,id).name.toUpperCase();}
function switchTab(name){tab=name;$('monitor').hidden=name!=='monitor';$('journal').hidden=name!=='journal';$('title').textContent=name==='monitor'?'Обзор завода':'События смены';document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.tab===name));if(name==='journal'){journalBefore=null;refreshJournal();}if(model)render(model);}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));$('all-log').onclick=()=>switchTab('journal');
function logList(id,events){
 const container=$(id);container.replaceChildren();
 if(!events.length){const p=document.createElement('div');p.className='empty';p.textContent='Событий пока нет';container.append(p);return;}
 for(const e of events){const b=document.createElement('button');b.className='log-row'+(e.kind==='incident'?' issue':'');
  const dot=document.createElement('span');dot.className='pin';const time=document.createElement('time');time.textContent=clock(e.tick);
  const text=document.createElement('span');text.textContent=e.data.message||words[e.kind]||e.kind;
  const where=document.createElement('span');where.className='where';where.textContent=names[e.entity]||e.entity;
  b.append(dot,time,text,where);b.title='Показать зону события в текущей смене';b.onclick=()=>{switchTab('monitor');focus(eventTarget(e));toast(clock(e.tick)+' · '+text.textContent);};container.append(b);}
}
const statDefs=[['orders','orders','Заказы','За смену','blue'],['completed','check','Выполнено','Заказов полностью',''],['active','robot','Роботы','Активны / в парке',''],['stock','archive','Запас','Единиц на площадках','blue'],['power','power','Потребление','Мощность, кВт','orange']];
for(const [key,ic,label,sub,col] of statDefs){const row=document.createElement('div');row.className='stat';row.innerHTML='<span class="stat-icon '+col+'">'+icon(ic)+'</span><div class="stat-label">'+label+'<small>'+sub+'</small></div><strong id="stat-'+key+'">—</strong>';$('stats').append(row);}
function render(s){const reset=s.boot!==model?.boot||lastTick<0;model=s;const f=s.frame,m=f.metrics,now=performance.now();
 if(view&&(reset||f.tick!==lastTick)){view.update(f,Math.min(750,Math.max(35,now-lastTime)),reset,now,s.between||[]);lastTick=f.tick;lastTime=now;}
 $('connection').textContent=s.error?'Ошибка контроллера':'Система на связи';
 $('run').innerHTML=icon(s.running?'pause':'play')+'<span>'+(s.running?'Пауза':(s.until&&f.tick>=s.until?'Новая смена':'Пуск'))+'</span>';$('live').textContent=s.running?'В ЭФИРЕ':(s.until&&f.tick>=s.until?'ЗАВЕРШЕНО':'ПАУЗА');$('live').classList.toggle('off',!s.running);
 $('clock').textContent=clock(f.tick);$('tick').textContent='ТАКТ '+f.tick+(s.until?' / '+s.until:'');$('speed').value=s.speed;$('scenario-name').textContent=layout.scenarios[f.config.scenario];
 for(const [k] of statDefs)$('stat-'+k).textContent=k==='active'?m.active+'/'+f.config.robots:m[k];
 $('capacity').textContent=f.capacity+' кВт · резерв '+f.reserve;
 $('rate').textContent=m.throughput;$('incidents').textContent=m.incidents;
 chart($('rate-chart'),f.series.map(p=>p[2]),'#94e8d4');chart($('incident-chart'),f.series.map(p=>p[1]),'#efa060');
 const rows=[...f.log].reverse();logList('recent',rows.slice(0,3));
 if(tab==='journal'&&!journalBefore&&Date.now()-journalAt>1200)refreshJournal();
 $('load').disabled=!s.hasSave;
 for(const k of ['failed','blocked','lost','repeat','consistency','shipped'])$('small-'+k).textContent=m[k];
}
const health=document.createElement('div');health.className='health-grid';
for(const [k,label] of [['failed','Неуспешные заказы'],['blocked','Блокировки роботов'],['lost','Потери грузов'],['repeat','Повторы операций'],['consistency','Рассогласования'],['shipped','Отгрузки']]){
 const item=document.createElement('div');item.innerHTML='<span>'+label+'</span><strong id="small-'+k+'">—</strong>';health.append(item);
}
$('stats').after(health);
let journalBefore=null,journalTail=null,journalAt=0,journalRequest=0;
async function refreshJournal(){
 const id=++journalRequest;journalAt=Date.now();
 try{const data=await api('/api/events?kind='+$('filter').value+(journalBefore?'&before='+journalBefore:''));
 if(id!==journalRequest)return;logList('log-list',data.events);journalTail=data.events.at(-1)?.seq;$('older').disabled=!data.more;$('newest').disabled=!journalBefore;
 }catch(e){toast(e.message);}
}
$('filter').onchange=()=>{journalBefore=null;refreshJournal();};$('older').onclick=()=>{journalBefore=journalTail;refreshJournal();};$('newest').onclick=()=>{journalBefore=null;refreshJournal();};
function dialog(){if(!model)return;const c=model.frame.config;for(const k of ['seed','robots','load','scenario'])form.elements[k].value=c[k];form.mode.value=model.mode;$('settings').showModal();}
$('config').onclick=$('scenario').onclick=dialog;
function restart(run){if(!form.reportValidity())return;const c=Object.fromEntries(new FormData(form));for(const k of ['load','robots','seed'])c[k]=Number(c[k]);$('settings').close();lastTick=-1;view.home();ctl('reset',{...c,run});}
form.onsubmit=e=>{e.preventDefault();restart(true);};$('reset').onclick=()=>restart(false);
$('save').onclick=async()=>{await ctl('save');if(model.hasSave)toast('Снимок записан');};$('load').onclick=()=>{lastTick=-1;ctl('load');$('settings').close();};
$('run').onclick=()=>model.until&&model.frame.tick>=model.until?dialog():ctl(model.running?'pause':'play');$('step').onclick=()=>ctl('step');
for(const n of [1,2,5,10,50,100])$('speed').add(new Option('×'+n,n));$('speed').onchange=()=>ctl('speed',{value:Number($('speed').value)});
function hide(){document.body.classList.toggle('clean');$('show-ui').hidden=!document.body.classList.contains('clean');}$('show-ui').onclick=hide;
addEventListener('keydown',e=>{if($('settings').open||['INPUT','SELECT','BUTTON'].includes(e.target.tagName))return;if(e.code==='KeyH')hide();if(e.code==='Space'){e.preventDefault();$('run').click();}if(e.code==='Home'){view.home();$('camera-name').textContent='ОБЩИЙ ВИД';}});
async function start(){layout=await api('/api/layout');for(const [k,v] of Object.entries(layout.scenarios))form.scenario.add(new Option(v,k));
 view=new FactoryView($('world'),layout,{onSelect:focus});const tool=$('view-tools');
 const toggle=(key,b)=>{view[key]=!view[key];b.classList.toggle('on',view[key]);};
 for(const [ic,title,fn] of [['plus','Приблизить',()=>view.zoom(1.2)],['minus','Отдалить',()=>view.zoom(1/1.2)],['home','Общий вид',()=>{view.home();$('camera-name').textContent='ОБЩИЙ ВИД';}],['tag','Метки оборудования',e=>toggle('tags',e.currentTarget)],['film','Кинематографическая камера',()=>{view.cinema=!view.cinema;}],['eye','Скрыть интерфейс (H)',hide],['expand','Полный экран',()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()]])tool.append(button(ic,title,fn));
 const film=tool.querySelector('[aria-label="Кинематографическая камера"]');film.title='Кино · автоматические планы реальных событий';film.setAttribute('aria-pressed','false');film.append('Кино');film.classList.add('film-tool');
 view.onCinema=on=>{film.classList.toggle('on',on);film.setAttribute('aria-pressed',String(on));$('camera-name').textContent=on?'КИНО':'СВОБОДНАЯ КАМЕРА';};
 async function poll(){try{if(!busy){const s=await api('/api/state?since='+lastTick+'&boot='+encodeURIComponent(model?.boot||''));if(!busy)render(s);}}catch(e){$('connection').textContent='Связь потеряна';}setTimeout(poll,150);}poll();
}
start().catch(e=>{toast('Ошибка запуска графики · '+e.message);$('connection').textContent='Ошибка запуска';});
