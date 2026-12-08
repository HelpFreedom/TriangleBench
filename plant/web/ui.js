const paths={grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',list:'M8 6h13 M8 12h13 M8 18h13 M3 6h.1 M3 12h.1 M3 18h.1',sliders:'M3 6h7m4 0h7 M3 12h12m4 0h2 M3 18h3m4 0h11 M10 3v6 M15 9v6 M6 15v6',layers:'m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',chevron:'m7 10 5 5 5-5',pause:'M8 5v14 M16 5v14',play:'m7 4 13 8-13 8z',step:'m5 5 10 7-10 7z M18 5v14',cube:'m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2',pulse:'M2 12h5l3-8 4 16 3-8h5',chart:'M3 3v17h18 M6 15l4-5 4 3 6-8',activity:'M3 18h4v-4h5V9h5V5h4',power:'m13 2-9 12h7l-1 8 10-14h-7z',robot:'M4 8h16v10H4z M8 12h1m6 0h1 M8 18v3m8-3v3 M12 8V4m-2 0h4',check:'m4 12 5 5L20 6',archive:'M3 4h18v5H3z M5 9v11h14V9 M9 13h6',orders:'M5 5h14v16H5z M9 3h6v4H9z M8 12h8 M8 16h5',plus:'M12 4v16 M4 12h16',minus:'M4 12h16',home:'m3 10 9-7 9 7 M5 9v11h14V9',film:'M3 5h13v14H3z m13 5 5-3v10l-5-3',expand:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',eye:'M2 12q10-15 20 0-10 15-20 0z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',tag:'M3 4h9l9 9-8 8-10-10z M7 8h1',save:'M3 3h15l3 3v15H3z M7 3v6h9V3 M7 21v-8h10v8',restore:'M3 4v6h6 M4 9a8 8 0 1 1 0 7',screen:'M2 4h20v15H2z M8 22h8',warn:'m12 3 10 18H2z M12 9v5m0 3h.01',fleet:'M2 9h12v9H2z M14 12h4l4 3v3h-8 M4 20h2m10 0h2'};
export function icon(name){return '<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="'+(paths[name]||paths.cube)+'"/></svg>';}
export function icons(root=document){root.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));}
export function clock(t){return [Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(x=>String(x).padStart(2,'0')).join(':');}
export function chart(canvas,values,color){
 const bounds=canvas.getBoundingClientRect(),w=Math.max(1,bounds.width),h=Math.max(1,bounds.height),d=Math.min(devicePixelRatio,2);
 canvas.width=w*d;canvas.height=h*d;const g=canvas.getContext('2d');g.scale(d,d);g.clearRect(0,0,w,h);
 g.strokeStyle='#354247';g.lineWidth=.7;g.setLineDash([3,5]);
 for(const r of [.19,.52,.86]){g.beginPath();g.moveTo(0,h*r);g.lineTo(w,h*r);g.stroke();}
 if(!values.length)return;g.setLineDash([]);const high=Math.max(...values,1),pt=(n,i)=>[i*w/Math.max(1,values.length-1),h-4-(h-10)*n/high];
 g.beginPath();values.forEach((n,i)=>{const [x,y]=pt(n,i);i?g.lineTo(x,y):g.moveTo(x,y);});
 g.strokeStyle=color;g.lineWidth=2;g.stroke();g.lineTo(w,h);g.lineTo(0,h);g.closePath();const grad=g.createLinearGradient(0,0,0,h);grad.addColorStop(0,color+'52');grad.addColorStop(1,color+'03');g.fillStyle=grad;g.fill();
}
export function button(iconName,label,fn){
 const b=document.createElement('button');b.title=label;b.setAttribute('aria-label',label);b.innerHTML=icon(iconName);b.onclick=fn;return b;
}
export const words={commission:"Перевод на новую планировку",ship:'Груз отгружен',output:'Выпущено изделие',order:'Заказ принят',cancel:'Заказ отменён',outage:'Переход на резерв',fault:'Начат ремонт',closure:'Маршрут закрыт',restart:'Смена восстановлена',failed:'Истёк срок заказа',retry:'Повторное назначение',return:'Груз возвращён'};
