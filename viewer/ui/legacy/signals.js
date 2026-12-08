// Spatial evidence shared by the live view, the journal and recorded comparisons.
import * as T from './vendor/three.module.min.js';

export const visibleTicks=8;
const red=0xff4144, amber=0xffb440;
const footprints={press:[3.48,2.97,3.18],mill:[3.4,3.0,2.18],assembly:[4.37,3.59,3.06],
  power:[4.13,2.04,1.48],intake:[2.2,2.34,.86],dock:[3.12,2.29,3.21],charge:[2.42,1.17,1.38]};
const roadNames={east:'Восточный проезд',west:'Западный проезд',mid:'Центр',south:'Южный проезд',yard:'Двор',
  dock:'Отгрузка',charge:'Зарядка',intake:'Приёмка',press:'Пресс',mill:'Намотка',assembly:'Сборка'};

export function edgeName(id){return id.split('~').map(n=>roadNames[n]||n).join(' — ');}
export function location(view,id){
  if(typeof id!=='string')return null;
  if(id.includes('~')){
    const [a,b]=id.split('~').map(k=>view.layout.nodes[k]);if(!a||!b)return null;
    return {x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,y:.54,name:edgeName(id),zoom:2.23};
  }
  const label=view.labels[id],robot=view.frame?.robots[id],node=view.layout.nodes[id];
  if(label)return {x:label[1],z:label[2],y:label[3]*.42,name:label[0],zoom:2.32};
  if(robot)return {x:robot.x,z:robot.z,y:.64,name:id,zoom:2.75};
  return node?{x:node[0],z:node[1],y:.54,name:roadNames[id]||id,zoom:2.1}:null;
}
export function eventTarget(e){return e.data?.edge||e.edge||e.entity;}
export function frameEvents(f){
  const events=(f.log||[]).filter(e=>['incident','closure','fault','outage'].includes(e.kind));
  for(const a of f.alerts||[])events.push({kind:'incident',entity:a.entity,tick:a.tick,seq:a.seq,data:{message:a.reason,edge:a.edge},source:'observer'});
  return events;
}
function importance(s){return {incident:4,fault:3,outage:3,closure:2,wait:1}[s.kind]||0;}
export function compareEvents(a,b){
  return importance(b)-importance(a)||b.tick-a.tick||eventTarget(a).localeCompare(eventTarget(b))||(b.seq||0)-(a.seq||0);
}
function eventKey(e){return [e.kind,e.tick,e.seq,e.entity,e.data?.message||''].join('/');}

function solid(color){return new T.MeshBasicMaterial({color,toneMapped:false});}
const cube=new T.BoxGeometry(1,1,1),pulseRing=new T.RingGeometry(.806,.834,64);
function block(g,m,x,y,z,w,h,d){
  const o=new T.Mesh(cube,m);o.position.set(x,y,z);o.scale.set(w,h,d);g.add(o);return o;
}
function ring(g,m){
  const o=new T.Mesh(pulseRing,m);o.rotation.x=-Math.PI/2;o.position.y=.063;g.add(o);return o;
}
function signal(scene,id,{x,z},halo){
  const bot=!footprints[id],[w,d,h]=footprints[id]||[1.13,1.36,.70];
  const g=new T.Group();g.position.set(x,0,z);scene.add(g);
  const lamp=solid(red),bead=solid(0xffc1a9);
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const px=sx*w/2,pz=sz*d/2,arm=Math.min(.48,w*.25);
    block(g,lamp,px-sx*arm/2,.12,pz,arm,.046,.048);
    block(g,lamp,px,.12,pz-sz*arm/2,.048,.046,arm);
    block(g,lamp,px,.22,pz,.055,.17,.055);
  }
  const lx=bot?-.33:-w*.41,lz=bot?-.36:d*.34;
  const metal=new T.MeshStandardMaterial({color:0x556974,metalness:.58,roughness:.44});
  const start=bot?.59:.32,poleTop=h+.04;
  function section(radius,height,y,mat){
    const o=new T.Mesh(new T.CylinderGeometry(radius,radius,height,16),mat);
    o.position.set(lx,y,lz);g.add(o);
  }
  section(.049,poleTop-start,(poleTop+start)/2,metal);
  section(bot?.115:.15,.061,poleTop,metal);
  const r=bot?.079:.109;
  section(r,.168,h+.144,lamp);
  for(let j=0;j<3;j++)section(r+.009,.011,h+.084+j*.05,bead);
  section(r+.035,.04,h+.243,metal);
  const glow=halo(g,lx,h+.16,lz,bot?1.36:2.1,red);
  const waveMat=lamp.clone();waveMat.transparent=true;waveMat.opacity=.72;waveMat.depthWrite=false;
  const wave=ring(g,waveMat);wave.renderOrder=2;g.visible=false;
  return {g,lamp,glow,wave,bot,w,d,beacon:new T.Vector3(lx,h+.16,lz)};
}
function routeSignal(scene,nodes,id){
  const [a,b]=id.split('~').map(k=>nodes[k]);if(!a||!b)return null;
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),g=new T.Group(),strip=solid(amber),gate=new T.Group();
  g.position.set((a[0]+b[0])/2,.068,(a[1]+b[1])/2);g.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);scene.add(g);g.add(gate);
  for(const x of [-.51,.51])block(g,strip,x,.015,0,.068,.035,len);
  for(let z=-len*.5+.37;z<len*.5-.18;z+=.69){
    const slash=block(g,strip,0,.025,z,.42,.036,.085);slash.rotation.y=-.67;
  }
  for(const z of [-len*.41,len*.41]){
    for(const x of [-.54,.54]){block(gate,solid(0x394349),x,.26,z,.115,.52,.15);block(gate,strip,x,.57,z,.15,.16,.16);}
    block(gate,solid(0x262d31),0,.32,z,1.1,.14,.09);
    for(const x of [-.42,-.14,.14,.42])block(gate,strip,x,.32,z,.14,.144,.10);
  }
  return {g,strip,gate};
}
export class PlantSignals{
  constructor(view,halo){
    this.view=view;this.halo=halo;this.units=new Map();this.routes=new Map();this.recent=new Map();this.conditions=new Map();this.active=[];
    this.spill=new T.PointLight(red,0,5.6,2);
    if(view.hardware&&!view.softGPU)view.scene.add(this.spill);
    this.caption=document.createElement('div');this.caption.className='event-caption';this.caption.hidden=true;
    this.title=document.createElement('strong');this.detail=document.createElement('span');this.caption.append(this.title,this.detail);view.host.append(this.caption);
  }
  ingest(f,reset){
    if(reset){this.recent.clear();this.conditions.clear();this.active=[];}
    for(const e of frameEvents(f))if(e.tick>=f.tick-visibleTicks&&e.tick<=f.tick)this.recent.set(eventKey(e),e);
    for(const [k,e] of this.recent)if(e.tick<f.tick-visibleTicks)this.recent.delete(k);
  }
  update(frame,clock,fast){
    const v=this.view,units=new Map(),routes=new Map();
    const events=[...this.recent.values()].filter(e=>e.tick<=clock+.001&&clock-e.tick<=visibleTicks).sort(compareEvents);
    const ongoing=new Map();
    const condition=(kind,id)=>{
      const key=kind+'/'+id;
      const record=events.find(e=>e.kind===kind&&eventTarget(e)===id)||this.conditions.get(key);
      ongoing.set(key,record||{kind,entity:id,tick:frame.tick,source:'state',data:{}});
    };
    for(const e of events)if(e.kind==='incident'){
      if(location(v,e.entity))units.set(e.entity,'incident');
      if(e.data?.edge&&location(v,e.data.edge))routes.set(e.data.edge,'incident');
    }
    for(const [id,r] of Object.entries(frame.robots))if(r.down||r.wait>=3){const type=r.down?'fault':'wait';condition(type,id);if(!units.has(id))units.set(id,type);}
    for(const [id,m] of Object.entries(frame.machines))if(m.down){condition('fault',id);if(!units.has(id))units.set(id,'fault');}
    for(const [id,left] of Object.entries(frame.closed||{}))if(left>0){condition('closure',id);if(!routes.has(id))routes.set(id,'closure');}
    this.conditions=ongoing;
    this.active=[...events.filter(e=>e.kind==='incident'||e.kind==='outage'),...ongoing.values()].sort(compareEvents);
    const phase=fast?.33:(clock%2.8)/2.8,pulse=fast?.82:.48+.52*(.5+.5*Math.cos(phase*2*Math.PI));
    for(const [id,s] of this.units)s.g.visible=units.has(id);
    for(const [id,type] of units){
      const at=location(v,id);if(!at)continue;
      let s=this.units.get(id);if(!s){s=signal(v.scene,id,at,this.halo);this.units.set(id,s);}
      const color=type==='incident'?red:amber,bot=v.bots.get(id);
      if(bot){s.g.position.copy(bot.g.position);s.g.rotation.y=bot.g.rotation.y;}s.g.visible=true;
      s.lamp.color.setHex(color).multiplyScalar(.65+pulse*.35);s.glow.material.color.setHex(color);s.glow.material.opacity=pulse;
      s.wave.visible=type==='incident';s.wave.material.color.setHex(color).multiplyScalar(.9-phase*.52);
      s.wave.scale.set((s.w+.48)*(.68+.42*phase),(s.d+.48)*(.68+.42*phase),1);
    }
    for(const [id,s] of this.routes)s.g.visible=routes.has(id);
    for(const [id,type] of routes){
      let s=this.routes.get(id);if(!s){s=routeSignal(v.scene,v.layout.nodes,id);if(!s)continue;this.routes.set(id,s);}
      s.g.visible=true;s.gate.visible=Boolean(frame.closed?.[id]);
      s.strip.color.setHex(type==='incident'?red:amber).multiplyScalar(.72+.28*pulse);
    }
    const e=this.active[0],id=e&&eventTarget(e),place=location(v,id);
    const primaryScene=events.find(x=>x.kind==='incident'&&location(v,x.entity));
    if(primaryScene){const s=this.units.get(primaryScene.entity);this.spill.position.copy(s.beacon);s.g.localToWorld(this.spill.position);this.spill.position.y+=.3;this.spill.intensity=22*pulse;}
    else this.spill.intensity=0;
    this.caption.hidden=!place;
    if(!this.caption.hidden){
      const name={incident:'Инцидент',fault:'Отказ',outage:'Питание',closure:'Проезд закрыт',wait:'Ожидание'}[e.kind];
      const title=name+' · '+place.name;
      const detail=e.source==='state'?(e.kind==='closure'?'До открытия · '+frame.closed[id]+' такт.':e.kind==='wait'?'Ожидание · '+frame.robots[id].wait+' такт.':'Оборудование в ремонте'):
        (e.data?.message||{fault:'Оборудование недоступно',outage:'Отключение сети',closure:'Маршрут перекрыт'}[e.kind])+' · T '+e.tick;
      if(this.title.textContent!==title)this.title.textContent=title;if(this.detail.textContent!==detail)this.detail.textContent=detail;
      this.caption.classList.toggle('incident',e?.kind==='incident');
    }
    return units;
  }
}

// Camera holds and transitions use viewing time. Incidents and their expiry use plant time.
export class ShotDirector{
  constructor(){this.enabled=false;this.clear();}
  clear(){this.shot=null;this.seen=new Map();this.elapsed=0;this.cooldown=0;this.orbit=0;}
  set(on){this.enabled=on;this.clear();}
  advance(view,dt,feeds){
    this.cooldown=Math.max(0,this.cooldown-dt);
    const currentKeys=new Set(feeds.flatMap(v=>v.signals.active.map(eventKey)));
    for(const key of this.seen.keys())if(!currentKeys.has(key))this.seen.delete(key);
    if(!this.shot&&this.cooldown===0){
      const possible=feeds.flatMap(v=>v.signals.active.map(e=>({v,e,at:location(v,eventTarget(e))})))
        .filter(({e,at})=>at&&!this.seen.has(eventKey(e)))
        .sort((a,b)=>compareEvents(a.e,b.e)||a.at.x-b.at.x||a.at.z-b.at.z);
      if(possible.length){
        const {v,e,at}=possible[0];this.seen.set(eventKey(e),e.tick);
        const angle=v.shotAngle(eventTarget(e),at,view.state.az);
        this.shot={v,e,at,...angle};this.elapsed=0;
      }
    }
    if(this.shot){
      this.elapsed+=dt;
      const {v,e,at,az,el}=this.shot,subject=location(v,eventTarget(e))||at;
      const bot=v.bots.get(eventTarget(e));const point=bot?.g.position||subject;
      Object.assign(view.target,{x:point.x,z:point.z,y:subject.y,zoom:subject.zoom,lens:1,el,az:az+.07*Math.min(1,this.elapsed/4)});
      if(this.elapsed>=4.4){this.shot=null;this.cooldown=3.6;this.orbit=0;this.originAz=Math.max(.15,Math.min(.78,view.target.az));}
    }else{
      this.orbit+=dt;
      Object.assign(view.target,view.overview(),{az:(this.originAz??view.overview().az)+.30*Math.sin(this.orbit*.135),lens:.22,el:.45+.032*Math.sin(this.orbit*.12)});
    }
  }
}
