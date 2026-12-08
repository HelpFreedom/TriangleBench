import {FactoryView} from '/world.js';
import {visibleTicks} from '/signals.js';
import {icons,icon,button,clock,chart} from '/ui.js';
const $=id=>document.getElementById(id);icons();
let match,sides,views=[],tick=0,total=0,playing=false,live=false,locked=false,stamps=[],history=[[],[]],last=performance.now(),carry=0,score=false,generation=0;
const cards=[];
function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function msg(t){$('toast').textContent=t;$('toast').hidden=false;setTimeout(()=>$('toast').hidden=true,4500);}
async function post(path,obj){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)});const data=await r.json();if(!r.ok)throw Error(data.error||r.status);return data;}
function build(i,layout){
 const card=node('article','scene-card');card.innerHTML='<div class="scene-head"><div class="panel-name"><span class="sidekey">'+(i?'B':'A')+'</span><span class="name"></span></div><span class="clock-text"></span></div><div class="world"></div><div class="dkpis"></div><div class="tracks"></div>';
 for(const label of ['Инциденты','Выполнено заказов','Изделий / мин']){const v=node('div');v.append(node('small','',label),node('strong','','—'));card.querySelector('.dkpis').append(v);}
 for(const label of ['Накопление инцидентов','Производительность']){const d=node('div','track');d.append(node('small','',label),node('canvas'));card.querySelector('.tracks').append(d);}
 $('duel').append(card);cards[i]=card;
 const view=new FactoryView(card.querySelector('.world'),layout,{compact:true,tint:i?0xf1bfa2:0x9acbed,onSelect:()=>{}});views[i]=view;
 if(i)view.cameraLeader=views[0];
 view.sync=v=>{const lead=views[0];if(v!==lead){Object.assign(lead.target,v.target);lead.focusId=v.focusId;}lead.followView=v;};
 view.onManual=()=>{if(views[0].cinema)views[0].cinema=false;};
}
function showScore(on){if(match.practice&&on)return;score=on;playing=false;carry=0;$('stage').hidden=on;$('score').hidden=!on;$('watch').classList.toggle('selected',!on);$('finish').classList.toggle('selected',on);$('heading').textContent=on?'Результаты испытания':'Сравнение заводов';labelPlay();if(on)results();}
function labelPlay(){$('toggle').innerHTML=icon(playing?'pause':'play')+(playing?'Пауза':'Пуск');}
function showFrames(frames,span,fromTrace,seek=false){
 const displayLog=f=>(f.log||[]).filter(e=>match.practice||e.kind!=='incident');
 const start=tick,at=performance.now();tick=frames[0].tick;$('seek').value=tick;$('time').textContent=clock(tick);$('position').textContent=(live?'Синхронное исполнение':'Записанные кадры')+' · такт '+tick+' / '+total;
 frames.forEach((f,i)=>{
   const samples=fromTrace?sides[i].trials.standard.frames.filter(v=>v.tick<=tick&&v.tick>=tick-visibleTicks):[f];
   const log=samples.flatMap(displayLog),alerts=samples.flatMap(v=>v.alerts||[]);
   const between=fromTrace?sides[i].trials.standard.frames.filter(v=>v.tick>start&&v.tick<tick):(f.between||[]);
   const safe=between.map(v=>({...v,log:displayLog(v)}));
   views[i].update({...f,log,alerts},span,seek,at,safe);const m=f.metrics;
   if(!fromTrace)history[i].push([tick,m.incidents,m.throughput]);
   const series=fromTrace?sides[i].trials.standard.frames.filter(x=>x.tick<=tick).map(x=>[x.tick,x.metrics.incidents,x.metrics.throughput]):history[i];
   const val=[m.incidents,m.completed,m.throughput];cards[i].querySelectorAll('.dkpis strong').forEach((e,j)=>e.textContent=val[j]);
   cards[i].querySelector('.clock-text').textContent='T '+String(tick).padStart(4,'0');
   cards[i].querySelectorAll('canvas:not(.world canvas)').forEach((c,j)=>chart(c,series.map(v=>v[j+1]),j?'#94e8d4':'#eca365'));
 });
}
function replay(t,seek=false){let idx=stamps.findIndex(x=>x>=t);if(idx<0)idx=stamps.length-1;const n=Number($('speed').value);showFrames(sides.map(s=>s.trials.standard.frames[idx]),Math.max(20,Math.min(1000,500*(stamps[1]-stamps[0]||1)/n)),true,seek);}
async function advance(n,reset=false){
 if(locked)return;const mode=generation;locked=true;
 try{if(live){const fs=await post('/api/live',{count:n,reset});if(mode===generation)showFrames(fs,Math.min(450,500/Number($('speed').value)),false,reset);}
 else replay(reset?0:Math.min(total,tick+n),reset);
 if(tick>=total&&playing){playing=false;if(!match.practice)showScore(true);}
 }catch(e){playing=false;msg(e.message);}finally{locked=false;labelPlay();}
}
function loop(now){
 const dt=Math.min(.15,(now-last)/1000);last=now;
 if(playing&&!locked&&!score){carry+=dt*2*Number($('speed').value);const min=live?1:stamps[1]-stamps[0]||1;
 if(carry>=min){const n=Math.min(20,Math.floor(carry/min)*min);carry-=n;advance(n);}}requestAnimationFrame(loop);
}
const divided=(a,b)=>a+' / '+b;
function results(){
 const root=$('scorecards');root.replaceChildren();
 for(const [i,r] of sides.entries()){
  const card=node('article','scorecard');card.append(node('small','','КОНФИГУРАЦИЯ '+(i?'B':'A')),node('h2','',r.name));
  const n=node('strong','',r.summary.fixed);n.append(node('em','',' / '+r.summary.original));card.append(n,node('p','','подтверждённых исправлений'));
  const bar=node('div','defect-bar');bar.setAttribute('aria-label','Статусы '+r.summary.original+' дефектов');
  for(const d of r.defects){const part=node('span',d.status);part.title=d.id+' · '+({fixed:'исправлен',remaining:'остался',inconclusive:'неопределённый'}[d.status]||d.status);bar.append(part);}
  card.append(bar);root.append(card);
 }
 const data=sides.map(r=>{const s=r.summary,t=r.trials.standard,h=r.trials.stress,m=t?.metrics||{},rec=t?.recovery;
 return [s.original,s.fixed,s.remaining,s.inconclusive,s.regressions,divided(s.passed,s.checks),divided(s.functionsPassed,s.functionsTotal),m.incidents,m.completed,m.shipped,t?(m.shipped*60/t.ticks).toFixed(2):null,
 h?.windows?divided(h.stableWindows,h.windows):null,rec?divided(Object.values(rec).filter(Boolean).length,Object.keys(rec).length):null,
 ...Object.keys(match.fields).map(k=>r.metadata?.[k])];});
 const labels=['Исходные подтверждённые дефекты','Исправлено дефектов','Осталось подтверждённых','Неопределённые результаты','Новые регрессии','Пройдено скрытых проверок','Сохранность функций','Инциденты в стандартной смене','Выполнено заказов','Отгружено изделий','Изделий за 60 тактов в среднем','Стабильные интервалы пиковой нагрузки','Проверки восстановления',...Object.values(match.fields)];
 const table=$('table');table.replaceChildren();const head=node('tr','result-head');head.append(node('th','','Показатель'),...sides.map(r=>node('th','',r.name)));table.append(head);for(const [j,name] of labels.entries()){const tr=node('tr');tr.append(node('th','',name),...data.map(a=>node('td','',a[j]??'—')));table.append(tr);}
 for(const sev of ['Critical','Major','Minor']){const found=sides.map(r=>r.regressions.filter(g=>g.severity===sev).map(g=>g.name).join(', '));if(found.some(Boolean)){const tr=node('tr');tr.append(node('th','',sev),...found.map(v=>node('td','',v||'—')));table.append(tr);}}
}
function names(){cards.forEach((c,i)=>c.querySelector('.name').textContent=sides[i].name);}
function edit(){const r=sides[Number($('which').value)],fields=$('inputs');fields.replaceChildren();
 for(const [key,label] of [['name','Название'],...Object.entries(match.fields)]){const l=node('label','',label),input=node('input');input.name=key;input.maxLength=150;input.value=key==='name'?r.name:r.metadata?.[key]??'';l.append(input);fields.append(l);}
}
$('meta').onclick=()=>{edit();$('editor').showModal();};$('which').onchange=edit;
$('metadata').onsubmit=async e=>{e.preventDefault();const side=Number($('which').value),values=Object.fromEntries(new FormData(e.target));const name=values.name;delete values.name;
 try{await post('/api/metadata',{side,name,metadata:values});sides[side].name=name||sides[side].name;sides[side].metadata=Object.fromEntries(Object.entries(values).filter(([,v])=>v!==''));names();if(score)results();$('editor').close();}catch(err){msg(err.message);}};
$('watch').onclick=()=>{if(match.compatible)showScore(false);else msg('Согласованная трассировка недоступна');};$('finish').onclick=()=>showScore(true);
$('toggle').onclick=async()=>{if(tick>=total){history=[[],[]];await advance(0,true);}playing=!playing;carry=0;labelPlay();};$('next').onclick=()=>{playing=false;advance(live?1:stamps[1]-stamps[0]||1);};
$('reset').onclick=()=>{playing=false;history=[[],[]];advance(0,true);};$('seek').oninput=()=>{if(!live){playing=false;replay(Number($('seek').value),true);labelPlay();}};
$('source').onchange=async()=>{playing=false;while(locked)await new Promise(r=>setTimeout(r,25));generation++;live=$('source').value==='live';history=[[],[]];$('seek').disabled=live;await advance(0,true);};
$('fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
for(const n of [1,2,5,10,50,100])$('speed').add(new Option('×'+n,n));
addEventListener('keydown',e=>{if(e.code==='KeyH'&&!$('editor').open&&!score)document.body.classList.toggle('cleanmatch');});
async function start(){
 const [raw,layout]=await Promise.all(['/api/match','/api/layout'].map(u=>fetch(u).then(r=>r.json())));match=raw;sides=raw.sides;
 if(match.practice){
  document.querySelector('.eyebrow').textContent='ДЕМОНСТРАЦИОННАЯ СМЕНА';
  $('heading').textContent='Две копии одной смены';
  $('finish').hidden=true; $('meta').hidden=true;
 }
 $('seed').textContent='SEED '+sides[0].seed;
 if(!match.compatible){showScore(true);return;}
 for(let i=0;i<2;i++)build(i,layout);views[0].cameraFeeds=views;names();
 stamps=sides[0].trials.standard.frames.map(f=>f.tick);total=stamps.at(-1);$('seek').max=total;
 if(match.canLive){$('source').add(new Option('Живое испытание','live'));$('source').value='live';live=true;$('seek').disabled=true;}
 for(const [ic,label,fn] of [['plus','Приблизить',()=>views[0].zoom(1.2)],['minus','Отдалить',()=>views[0].zoom(1/1.2)],['home','Общий вид',()=>views[0].home()],['film','Кинематографическая камера',()=>views[0].cinema=!views[0].cinema],['eye','Скрыть интерфейс (H)',()=>document.body.classList.toggle('cleanmatch')]])$('cam-tools').append(button(ic,label,fn));
 const film=$('cam-tools').querySelector('[aria-label="Кинематографическая камера"]');film.title='Кино · общая камера обеих сторон';film.setAttribute('aria-pressed','false');film.append('Кино');film.classList.add('film-tool');
 views[0].onCinema=on=>{film.classList.toggle('on',on);film.setAttribute('aria-pressed',String(on));};
 await advance(0,true);requestAnimationFrame(loop);
}
start().catch(e=>msg(e.message));
