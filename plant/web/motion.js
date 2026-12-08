// Every list describes one measured logical interval. Repeated time is an ownership boundary.
export function sampleTrack(points,u) {
  let i=0;
  while(i+1<points.length && points[i+1][0]<=u+.0000001)i++;
  const a=points[i],b=points[i+1]||a;
  const t=b[0]>a[0]?Math.max(0,(u-a[0])/(b[0]-a[0])):0;
  return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,a[3]+(b[3]-a[3])*t,a[4]??1];
}

export function sampleRobot(a,b,u){
  const angle=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
  return {x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u,yaw:a.yaw+angle*u,
          distance:a.distance+(b.distance-a.distance)*u};
}

export function itemDescription(id,frame,previous) {
  const name={intake:'Приёмка',press:'Пресс',mill:'Намотка',assembly:'Сборка',dock:'Отгрузка'};
  const carrier=Object.entries(frame.robots).find(([,r])=>r.carry===id);
  if(carrier)return carrier[0]+' · '+(carrier[1].returning?'возврат на сборку':'сборка → отгрузка');
  const belt=frame.belts.find(b=>b.item===id);
  if(belt)return belt.line.split(':').map(k=>name[k]).join(' → ');
  for(const [job,j] of Object.entries(frame.work))if(j.items.includes(id))return name[j.machine]+' · работа '+job;
  for(const [kind,site,d] of [...(frame.transfers||[])].reverse()){
    if(d.item!==id&&!d.items?.includes(id))continue;
    if(kind==='finish')return name[site]+' · использован в работе '+d.job;
    if(kind==='ship')return 'Отгружен · заказ '+d.order;
    if(kind==='output')return name[site]+' · выпуск по работе '+d.job;
    if(kind==='return')return 'Сборка · принят обратно от '+d.robot;
    if(kind==='arrive'||kind==='supply')return (name[site]||site)+' · в накопителе';
  }
  const loss=(frame.log||[]).find(e=>e.data.item===id&&e.data.category==='lost');
  return loss?'Утрачен · такт '+loss.tick:previous||'Положение внутри накопителя';
}
