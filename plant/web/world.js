import * as T from './vendor/three.module.min.js';

import {StaticPass} from './static-pass.js';
import {SoftwareRenderer} from './software.js';
import {sampleTrack,sampleRobot,itemDescription} from './motion.js';
import {buildHall} from './hall.js';
import {PlantSignals,ShotDirector,eventTarget,location} from './signals.js';

const TAU = Math.PI * 2;
const up=new T.Vector3(0,1,0),sparkDir=new T.Vector3();
const clamp = (v,min,max)=>Math.max(min,Math.min(max,v));
const C = {rim:0x475865, steel:0x687781, dark:0x202c35, base:0x303e49, deep:0x15222b,
  cyan:0x71eee2, orange:0xe98e47, brass:0xbb8260, white:0xc4cbd0, rubber:0x182027};
const mcache = new Map();
function material(color, glow=false) {
  const key=color+':'+glow;
  if(!mcache.has(key))mcache.set(key,new T.MeshStandardMaterial({color,metalness:glow?.18:.55,roughness:glow?.32:.56,
    emissive:glow?color:0,emissiveIntensity:glow?1.15:0}));
  return mcache.get(key);
}
const boxG=new T.BoxGeometry(1,1,1), cyls=new Map();
function mesh(p,g,m,x,y,z,sx=1,sy=1,sz=1) {
  const o=new T.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;o.receiveShadow=true;p.add(o);return o;
}
function box(p,x,y,z,w,h,d,c,glow=false){return mesh(p,boxG,material(c,glow),x,y,z,w,h,d);}
const bevels=new Map();
function casing(p,x,y,z,w,h,d,color,cut=.055){
  const key=[w,h,d,cut].join('/');
  if(!bevels.has(key)){
    const half=[w/2,h/2,d/2],r=Math.min(cut,...half.map(n=>n*.55)),positions=[];
    const vertex=(axis,sign)=>half.map((n,i)=>sign[i]*(n-(i===axis?0:r)));
    function face(points){
      const [a,b,c]=points,normal=new T.Vector3(...b).sub(new T.Vector3(...a)).cross(new T.Vector3(...c).sub(new T.Vector3(...a)));
      if(normal.dot(new T.Vector3(...a))<0)points.reverse();
      for(let i=1;i<points.length-1;i++)positions.push(...points[0],...points[i],...points[i+1]);
    }
    for(let axis=0;axis<3;axis++){
      const u=(axis+1)%3,v=(axis+2)%3;
      for(const n of [-1,1]){
        face([[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{const signs=[];signs[axis]=n;signs[u]=a;signs[v]=b;return vertex(axis,signs);}));
      }
      for(const a of [-1,1])for(const b of [-1,1]){
        const signs=[];signs[u]=a;signs[v]=b;signs[axis]=-1;
        const edge=[vertex(u,signs),vertex(v,signs)];signs[axis]=1;face([...edge,vertex(v,signs),vertex(u,signs)]);
      }
    }
    for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])face([0,1,2].map(i=>vertex(i,[x,y,z])));
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();bevels.set(key,g);
  }
  return mesh(p,bevels.get(key),material(color),x,y,z);
}
function cyl(p,x,y,z,r,h,c,n=18,glow=false){
  if(!cyls.has(n))cyls.set(n,new T.CylinderGeometry(1,1,1,n));
  return mesh(p,cyls.get(n),material(c,glow),x,y,z,r,h,r);
}
function group(p,x=0,y=0,z=0){const g=new T.Group();g.position.set(x,y,z);p.add(g);return g;}
function bar(p,a,b,r,c,n=8){
  const v=new T.Vector3(...a),w=new T.Vector3(...b),d=w.clone().sub(v);
  const m=cyl(p,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,d.length(),c,n);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return m;
}
function pathBars(p,pts,r,c){for(let j=1;j<pts.length;j++)bar(p,pts[j-1],pts[j],r,c);}
function surface(w,h,draw) {
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');draw(ctx);
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
const floorTex=surface(512,512,ctx=>{
  ctx.fillStyle='#43535b';ctx.fillRect(0,0,512,512);
  let seed=1029;const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  for(let i=0;i<9000;i++){ctx.fillStyle=rand()>.5?'#ffffff09':'#07101812';ctx.fillRect(rand()*512,rand()*512,1+rand()*3,1);}
  ctx.fillStyle='#253942';ctx.fillRect(0,0,512,5);ctx.fillRect(0,0,5,512);
  for(let i=0;i<110;i++){const x=rand()*512,y=rand()*512;ctx.strokeStyle=i%4?'#0f202a32':'#afbec430';ctx.lineWidth=.7+rand();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*37,y+rand()*6);ctx.stroke();}
  for(let i=0;i<10;i++){const x=rand()*512,y=rand()*512,r=13+rand()*72;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#0c202e24');g.addColorStop(1,'#0c202e00');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);}
  ctx.strokeStyle='#273942';ctx.lineWidth=3;ctx.strokeRect(0,0,512,512);
  ctx.fillStyle='#313d42';for(const x of [10,502])for(const y of [10,502]){ctx.beginPath();ctx.arc(x,y,2.4,0,TAU);ctx.fill();}
});floorTex.wrapS=floorTex.wrapT=T.RepeatWrapping;floorTex.repeat.set(11,8);
const hazardTex=surface(128,32,ctx=>{ctx.fillStyle='#283239';ctx.fillRect(0,0,128,32);ctx.fillStyle='#e6a44d';for(let i=-32;i<160;i+=32){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+15,0);ctx.lineTo(i-2,32);ctx.lineTo(i-17,32);ctx.fill();}});
hazardTex.wrapS=T.RepeatWrapping;
function decal(p,x,y,z,w,d,tex){
  const m=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  m.rotation.x=-Math.PI/2;m.position.set(x,y,z);p.add(m);
}
function word(p,x,z,w,h,str,fg='#b0c5c4'){
  const tex=surface(512,96,ctx=>{ctx.fillStyle=fg;ctx.font='bold 70px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(str,256,52);});
  decal(p,x,.032,z,w,h,tex);
}
const digits=surface(320,48,c=>{
  c.fillStyle='#17272c';c.fillRect(0,0,320,48);c.fillStyle='#ebf5eb';
  c.font='bold 40px monospace';c.textAlign='center';
  for(let i=0;i<10;i++)c.fillText(String(i),i*32+16,38);
});
const plateInk=new T.MeshBasicMaterial({map:digits});
const glyphs=Array.from({length:10},(_,i)=>{
  const g=new T.PlaneGeometry(.088,.112),uv=g.attributes.uv;
  for(let n=0;n<uv.count;n++)uv.setX(n,(i+uv.getX(n))/10);
  return g;
});
function serialPlate(g,id){
  const serial=String(id).padStart(3,'0');
  for(const [i,n] of [...serial].entries()){
    const char=new T.Mesh(glyphs[Number(n)],plateInk);
    char.position.set((i-(serial.length-1)/2)*.084,.083,.269);g.add(char);
  }
}
function unit(p,x,z,w,d){
  const g=group(p,x,0,z);
  box(g,0,.13,0,w,.25,d,C.deep);box(g,0,.29,0,w-.13,.08,d-.13,C.rim);
  for(const i of [-1,1])for(const j of [-1,1])cyl(g,i*(w/2-.16),.35,j*(d/2-.16),.065,.045,C.white,8);
  decal(g,0,.341,d/2-.15,w*.56,.17,hazardTex);return g;
}
function crate(p,x,y,z,size=.55,color=C.brass){
  const g=group(p,x,y,z);casing(g,0,size*.46,0,size,size*.89,size*.86,color,.037);
  for(const u of [-.32,.32]){box(g,u*size,size*.47,0,.065,size*.96,size*.9,C.dark);}
  box(g,0,size*.46,size*.435,size*.33,.11,.02,C.white);return g;
}
function cabinet(p,x,y,z,w,h,d,color=C.steel){
  casing(p,x,y+h/2,z,w,h,d,color,.036);
  box(p,x,y+h*.52,z+d/2+.012,w*.8,h*.78,.03,C.base);
  for(let j=0;j<4;j++)box(p,x,y+h*(.32+j*.10),z+d/2+.04,w*.53,.035,.03,C.deep);
  box(p,x+w*.25,y+h*.82,z+d/2+.04,.08,.07,.035,C.cyan,true);
}
function tank(p,x,z,r,h){
  cyl(p,x,.25,z,r*1.12,.35,C.base);cyl(p,x,h/2+.3,z,r,h,C.steel,32);
  for(const v of [.08,.35,.72,.97])cyl(p,x,.3+h*v,z,r*1.03,.072,C.rim,32);
  const top=new T.Mesh(new T.SphereGeometry(r,24,12,0,TAU,0,Math.PI/2),material(C.white));top.scale.y=.42;top.position.set(x,h+.3,z);p.add(top);top.castShadow=true;
  cyl(p,x,h+.45+r*.28,z,.19,.17,C.dark);
  for(const dx of [-.15,.15])bar(p,[x+dx,.35,z+r],[x+dx,h+.33,z+r],.027,C.white);
  for(let i=.46;i<h+.3;i+=.28)bar(p,[x-.16,i,z+r],[x+.16,i,z+r],.022,C.white);
}
function fence(p,pts){
  for(const [x,z] of pts){box(p,x,.34,z,.09,.68,.09,C.orange);box(p,x,.09,z,.18,.16,.18,C.dark);}
  for(let i=1;i<pts.length;i++)for(const y of [.34,.62]){
    const a=pts[i-1],b=pts[i];bar(p,[a[0],y,a[1]],[b[0],y,b[1]],.034,C.orange);
  }
}
const screenTex=surface(160,96,c=>{
  c.fillStyle='#12313c';c.fillRect(0,0,160,96);c.lineWidth=3;c.strokeStyle='#7cccc6';
  c.strokeRect(13,18,29,25);c.strokeRect(111,53,29,23);c.beginPath();c.moveTo(42,31);c.lineTo(78,31);c.lineTo(78,65);c.lineTo(111,65);c.stroke();
  c.fillStyle='#7cccc6';for(const x of [13,26,39])c.fillRect(x,65,8,8);
});
function consoleStand(g,x,z,ang=0){
  const p=group(g,x,0,z);p.rotation.y=ang;
  box(p,0,.41,0,.42,.12,.48,C.dark);box(p,0,.90,0,.16,.9,.17,C.steel);
  const head=group(p,0,1.48,0);head.rotation.x=-.32;
  box(head,0,0,0,.66,.5,.17,C.deep);
  const monitor=new T.Mesh(new T.PlaneGeometry(.46,.34),new T.MeshBasicMaterial({map:screenTex}));monitor.position.set(-.055,.012,.089);head.add(monitor);
  for(const [i,col] of [0x92c8c0,C.orange].entries())box(head,.246,.105-i*.17,.093,.06,.06,.026,col,true);
}
function serviceHose(p,pts,r=.044,c=0x243440){
  const path=new T.CatmullRomCurve3(pts.map(v=>new T.Vector3(...v)));
  mesh(p,new T.TubeGeometry(path,16,r,6,false),material(c),0,0,0);
}
function arm(root,cell){
  const base=new T.Vector3(...cell.base),g=group(root);
  cyl(g,base.x,.52,base.z,.38,.32,C.deep);cyl(g,base.x,.79,base.z,.30,.26,C.orange);
  function link(length,width){
    const piece=group(g);
    casing(piece,0,length/2,0,width,length,width*.88,C.orange,.045);
    for(const z of [-1,1])box(piece,0,length/2,z*width*.455,width*.48,length*.72,.035,C.steel);
    const j=cyl(piece,0,0,0,width*.65,width*1.14,C.dark);j.rotation.x=Math.PI/2;
    const cap=cyl(piece,0,0,width*.61,width*.42,.064,C.brass);cap.rotation.x=Math.PI/2;
    return piece;
  }
  const upper=link(1.25,.33),lower=link(1.20,.235),tool=group(g);
  cyl(tool,0,.54,0,.15,.19,C.deep);box(tool,0,.425,0,.66,.10,.18,C.orange);
  for(const side of [-1,1]){box(tool,side*.286,.31,0,.052,.22,.14,C.white);box(tool,side*.263,.209,0,.096,.042,.14,C.dark);}
  const wrist=new T.Vector3(),direction=new T.Vector3(),perp=new T.Vector3(),elbow=new T.Vector3();
  function pose(x,y,z){
    tool.position.set(x,y,z);wrist.set(x,y+.59,z);
    direction.copy(wrist).sub(base);const length=direction.length();direction.normalize();
    const at=(1.25**2-1.20**2+length**2)/(2*length);
    perp.copy(up).addScaledVector(direction,-direction.y).normalize();
    elbow.copy(base).addScaledVector(direction,at).addScaledVector(perp,Math.sqrt(Math.max(0,1.25**2-at**2)));
    upper.position.copy(base);upper.quaternion.setFromUnitVectors(up,direction.copy(elbow).sub(base).normalize());
    lower.position.copy(elbow);lower.quaternion.setFromUnitVectors(up,direction.copy(wrist).sub(elbow).normalize());
  }
  pose(...cell.home);return {g,tool,upper,lower,wrist,pose};
}
function station(p,name,layout){
  if(name==='press'){
    const g=unit(p,-5,-4,3.35,2.8);
    box(g,0,.68,0,2.7,.65,2,C.base);
    for(const x of [-1.12,1.12])for(const z of [-.72,.72]){
      box(g,x,1.65,z,.32,2,.32,C.steel);box(g,x,1.5,z+.17,.1,1.35,.035,C.orange);
    }
    casing(g,0,2.8,0,2.95,.62,2.03,C.rim,.115);box(g,0,3.14,0,2.66,.12,1.8,C.steel);
    for(const x of [-.65,0,.65])cyl(g,x,3.27,0,.17,.23,C.dark);
    const head=group(g,0,1.86,0);cyl(head,0,.33,0,.32,.74,C.white);casing(head,0,0,0,1.63,.42,1.36,C.orange,.08);
    box(g,0,1.03,0,1.85,.1,1.42,C.deep);box(g,0,1.1,0,1.32,.08,1.02,0x955637);
    for(const x of [-.76,.76]){
      cyl(g,x,3.22,-.24,.19,.51,0x45616c,18);cyl(g,x,2.27,-.24,.105,.58,C.white,14);
      serviceHose(g,[[x,3.48,-.24],[x,3.62,-.64],[x*1.46,3.03,-.95],[x*1.65,1.65,-.9],[x*1.44,.62,-.83]],.074);
    }
    for(const z of [-.54,-.27,0,.27,.54])box(g,1.375,.69,z,.08,.35,.105,C.rim);
    const slat=hazardTex.clone();slat.needsUpdate=true;decal(g,0,3.207,.62,2.08,.19,slat);
    consoleStand(g,1.16,1.06,-.2);
    cabinet(g,-1.35,.35,.78,.65,1.04,.63);return {part:head,base:1.86};
  }
  if(name==='mill'){
    const g=unit(p,0,-5.1,3.25,2.85);
    box(g,0,.69,0,2.7,.68,2.1,C.base);
    for(const x of [-1.14,1.14])casing(g,x,1.35,0,.37,1.34,1.71,C.steel,.15);
    const reel=group(g,0,1.51,0);
    for(let i=-5;i<=5;i++){
      const disk=cyl(reel,i*.174,0,0,i===-5||i===5?.74:.6,.158,i===-5||i===5?C.dark:C.brass,24);disk.rotation.z=Math.PI/2;
    }
    box(reel,0,.56,.16,1.5,.093,.095,C.white);
    cabinet(g,.95,.34,.97,.9,.91,.42);
    pathBars(g,[[-1.34,.39,-.88],[-1.34,2,-.88],[1.34,2,-.88],[1.34,.39,-.88]],.082,C.orange);
    for(const x of [-1.04,1.04]){
      const axle=cyl(g,x,1.53,.04,.22,.42,C.white,16);axle.rotation.z=Math.PI/2;
      const pipe=cyl(g,x*.7,1.12,.82,.12,.28,C.brass,14);pipe.rotation.z=Math.PI/2;
    }
    for(let j=0;j<4;j++)box(g,-.76+j*.20,.75,1.075,.1,.34,.045,C.steel);
    consoleStand(g,-1.21,1.07,.23);return {part:reel};
  }
  const g=unit(p,6.3,-3.85,4.25,3.45);
  const world=group(p);
  for(const cell of layout.arms){
    for(const pts of [cell.feeder,cell.fixture]){
      for(const [x,y,z] of pts){
        box(world,x,.46,z,.61,.21,.61,C.base);box(world,x,(y+.54)/2,z,.48,y-.54,.48,C.steel);
        box(world,x,y-.033,z,.61,.063,.61,C.dark);
        for(const side of [-1,1])box(world,x+side*.285,y-.065,z,.032,.076,.49,C.orange);
      }
    }
  }
  consoleStand(g,-1.78,1.22,.45);
  for(const x of [-1.73,1.73]){
    box(g,x,1.58,-1.05,.25,2.55,.3,C.steel);
    box(g,x,1.58,-.88,.08,1.8,.025,C.cyan,true);
  }
  box(g,0,2.93,-1.05,3.75,.36,.38,C.base);box(g,0,2.71,-1.05,2.85,.065,.23,C.cyan,true);
  return {};
}
function lane(p,a,b,w,junctionA,junctionB){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),g=group(p,(a[0]+b[0])/2,.014,(a[1]+b[1])/2);
  g.rotation.y=Math.atan2(dx,dz);box(g,0,0,0,w,.012,len,0x2b3c48);
  const clearance=Math.min(w*.59,len*.40);
  const start=-len/2+(junctionA?clearance:0),end=len/2-(junctionB?clearance:0);
  for(const x of [-w*.48,w*.48])box(g,x,.012,(start+end)/2,.044,.014,end-start,0x9d987d);
  for(let d=start+.13;d+.14<end;d+=.84)box(g,0,.018,d,.042,.012,.26,0x84928d);
}
function conveyor(p,pts){
  for(let i=1;i<pts.length;i++){
    const [x,z]=pts[i-1],[xx,zz]=pts[i],len=Math.hypot(xx-x,zz-z);
    const g=group(p,(x+xx)/2,0,(z+zz)/2);g.rotation.y=Math.atan2(xx-x,zz-z);
    box(g,0,.53,0,.67,.22,len,C.dark);
    for(const dx of [-.35,.35]){box(g,dx,.66,0,.07,.13,len,C.steel);box(g,dx,.59,0,.075,.04,len,C.orange);}
    for(let d=-len/2+.09;d<len/2;d+=.26)box(g,0,.668,d,.6,.043,.14,0x607582);
    for(let d=-len/2+.35;d<len/2;d+=1.45)box(g,-.389,.63,d,.032,.047,.31,0x80c1c7,true);
    for(let d=-len/2+.19;d<len/2;d+=1.5){box(g,0,.24,d,.45,.49,.17,C.base);box(g,0,.06,d,.64,.11,.29,C.rim);}
  }
}
// Enclosed magazines expose one transfer mouth per material stream.
function magazine(p,x,y,z,dx,dz){
  const g=group(p,x,y-.065,z);g.rotation.y=Math.atan2(dx,dz);
  box(g,0,-.057,0,.86,.105,.80,C.base);
  for(const side of [-1,1]){
    box(g,side*.391,.28,0,.07,.62,.79,C.steel);
    box(g,side*.365,.33,.406,.07,.29,.04,C.orange);
  }
  casing(g,0,.63,0,.87,.12,.83,C.rim,.022);
  box(g,0,.635,.425,.43,.049,.023,C.cyan,true);
}
function power(p){
  const g=unit(p,-6.3,4.45,4,1.9);
  for(const x of [-1.23,0,1.23]){
    casing(g,x,.79,0,1.05,.89,1.45,C.base,.09);cyl(g,x,1.29,0,.43,.1,C.dark);
    for(let j=0;j<4;j++){const fin=box(g,x,1.36,0,.68,.06,.1,C.steel);fin.rotation.y=j*Math.PI/4;}
    for(let j=0;j<4;j++)box(g,x-.33+j*.21,.82,.744,.09,.51,.045,C.orange);
  }
  for(const z of [-.7,-.5])pathBars(g,[[-1.65,.46,z],[-1.65,1.51,z],[1.61,1.51,z],[1.61,.46,z]],.052,C.brass);
}
function stockyard(p){
  const g=unit(p,9.10,1.91,2.55,1.75);
  for(const z of [-.48,0,.48]){
    box(g,0,.43,z,2.19,.17,.13,C.steel);
    for(const x of [-.68,0,.68])box(g,x,.55,z,.15,.13,.24,C.orange);
  }
  const d=unit(p,-9.02,-.38,2.05,2.2);
  for(const x of [-.87,.87])box(d,x,.57,0,.11,.47,1.9,C.steel);
  for(const z of [-.84,.84])box(d,0,.50,z,1.73,.29,.11,C.rim);
  tank(p,-8.43,-6.1,.73,2.72);tank(p,-6.68,-6.42,.67,2.14);
  pathBars(p,[[-8.43,3.48,-6.1],[-8.43,3.77,-6.1],[-6.68,3.77,-6.1],[-6.68,2.8,-6.42]],.10,C.brass);
}
function pipeRack(p){
  const posts=[-4.4,.8,5.5,9.35],z=-7.68;
  for(const x of posts){
    for(const d of [-.33,.33]){
      box(p,x,.17,z+d,.42,.32,.4,C.base);box(p,x,1.28,z+d,.14,2.28,.14,C.rim);
      box(p,x,2.43,z+d,.32,.15,.28,C.orange);
      bar(p,[x-.45,2.55,z+d],[x,2.03,z+d],.055,C.steel);
      bar(p,[x+.45,2.55,z+d],[x,2.03,z+d],.055,C.steel);
    }
    box(p,x,2.52,z,.21,.13,1.02,C.steel);
  }
  for(const [off,r,col] of [[-.24,.17,C.brass],[.15,.12,C.white],[.39,.07,C.cyan]]){
    const zz=z+off;
    pathBars(p,[[-4.72,1.16,zz],[-4.72,2.77,zz],[9.58,2.77,zz],[9.58,1.13,zz],[9.58,1.13,-6.48]],r,col);
    for(const x of [-3.4,-.7,2.5,6.7,8.52]){const flange=cyl(p,x,2.77,zz,r*1.35,.075,C.dark);flange.rotation.z=Math.PI/2;}
  }
}
function utilities(p){
  pipeRack(p);
  // The maintenance cabin houses the switchgear; cable trays run to the chargers.
  const g=unit(p,-8.35,4.48,2.35,2.13);
  box(g,0,1.15,0,1.95,1.58,1.73,0x3e6470);
  for(let x=-.86;x<1;x+=.18)box(g,x,1.15,-.88,.055,1.52,.055,0x759098);
  box(g,0,2,0,2.13,.17,1.92,C.steel);
  box(g,-.31,1.45,.89,.98,.50,.05,C.deep);box(g,-.31,1.46,.925,.83,.35,.025,0x77d8e6,true);
  for(const x of [-.55,-.26])box(g,x,1.47,.949,.035,.39,.04,C.rim);
  box(g,.63,1.06,.9,.55,1.31,.06,C.base);box(g,.7,1.05,.945,.08,.045,.035,C.orange);
  cyl(g,-.23,2.15,-.22,.39,.15,C.dark);for(let j=0;j<5;j++){const vane=box(g,-.23,2.24,-.22,.6,.04,.065,C.rim);vane.rotation.y=j*Math.PI/5;}
  const ch=unit(p,-2.9,6.03,2.25,.94);
  for(const x of [-.64,0,.64]){cabinet(ch,x,.34,0,.46,.97,.63,0x486977);box(ch,x,1.1,.34,.23,.11,.025,C.cyan,true);}
  pathBars(p,[[-6.1,.18,5.37],[-6.1,.18,6.35],[-3.9,.18,6.35]],.07,C.brass);
  // Dispatch hoist straddles the rack, leaving the AGV lane below clear.
  const d=group(p,9.1,0,1.91);
  for(const x of [-1.26,1.26]){
    box(d,x,.14,0,.48,.28,1.87,C.dark);
    for(const z of [-.65,.65]){
      box(d,x,1.44,z,.18,2.69,.2,C.orange);
      bar(d,[x,.35,z],[x,2.32,-z],.055,C.steel);
    }
    box(d,x,2.88,0,.31,.21,1.8,C.rim);
  }
  for(const z of [-.62,.62]){box(d,0,3.03,z,2.94,.25,.25,C.orange);box(d,0,3.03,z+.14,2.88,.07,.035,C.steel);}
  box(d,.32,2.99,0,.51,.32,1.25,C.deep);cyl(d,.32,2.6,0,.13,.48,C.white);
  for(const x of [.17,.47])bar(d,[x,2.45,0],[x,2.05,0],.035,C.dark);
  box(d,.32,2.05,0,.42,.07,.14,C.orange);
  for(const z of [-1,0,1]){const a=group(p,10.05,0,-3.7+z);box(a,0,.36,0,1.1,.72,.74,C.base);
    for(const x of [-.34,0,.34]){cyl(a,x,.99,0,.12,.50,C.rim);for(let k=0;k<3;k++)cyl(a,x,.81+k*.13,0,.19,.055,C.white);}
  }
  for(let i=0;i<7;i++)box(p,-10.5+i*.28,.045,5.86,.14,.045,.6,C.orange);
  word(p,-6.0,6.32,2.45,.43,'POWER  /  04');
}
const haloTex=surface(96,96,ctx=>{const grad=ctx.createRadialGradient(48,48,0,48,48,48);
  grad.addColorStop(0,'rgba(255,255,255,.73)');grad.addColorStop(.18,'rgba(255,255,255,.36)');
  grad.addColorStop(.49,'rgba(255,255,255,.10)');grad.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=grad;ctx.fillRect(0,0,96,96);});
function halo(p,x,y,z,size,color){
  const h=new T.Sprite(new T.SpriteMaterial({map:haloTex,color,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
  h.position.set(x,y,z);h.scale.set(size,size,1);p.add(h);return h;
}
const backdrop=surface(512,320,ctx=>{
  const g=ctx.createRadialGradient(225,128,0,225,128,365);
  g.addColorStop(0,'#25404b');g.addColorStop(.49,'#172932');g.addColorStop(1,'#0a141c');
  ctx.fillStyle=g;ctx.fillRect(0,0,512,320);
});
const roomTex=surface(256,128,ctx=>{
  const g=ctx.createLinearGradient(0,0,0,128);g.addColorStop(0,'#9eb9c7');g.addColorStop(.46,'#536e7b');g.addColorStop(.53,'#27323a');g.addColorStop(1,'#202930');
  ctx.fillStyle=g;ctx.fillRect(0,0,256,128);ctx.fillStyle='#e0eaf0';ctx.fillRect(35,20,62,14);ctx.fillRect(145,25,7,39);
  ctx.fillStyle='#d49c70';ctx.fillRect(190,44,37,10);
});roomTex.mapping=T.EquirectangularReflectionMapping;
const headlightTexture=surface(192,256,ctx=>{
  const g=ctx.createLinearGradient(0,0,0,256);g.addColorStop(0,'rgba(187,255,255,.48)');g.addColorStop(.42,'rgba(157,246,255,.10)');g.addColorStop(1,'rgba(157,246,255,0)');
  ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(78,0);ctx.lineTo(114,0);ctx.lineTo(185,256);ctx.lineTo(7,256);ctx.fill();
});
const headlightMaterial=new T.MeshBasicMaterial({map:headlightTexture,color:0xabf7ff,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
const contactTex=surface(96,96,c=>{
  const g=c.createRadialGradient(48,48,8,48,48,48);g.addColorStop(0,'rgba(5,13,17,.76)');g.addColorStop(.58,'rgba(5,13,17,.48)');g.addColorStop(1,'rgba(5,13,17,0)');c.fillStyle=g;c.fillRect(0,0,96,96);
});
const contactMaterial=new T.MeshBasicMaterial({map:contactTex,transparent:true,depthWrite:false});
const contactGeo=new T.PlaneGeometry(1.55,1.85);
const beamGeometry=new T.PlaneGeometry(.74,1.46);
function robot(p){
  const g=group(p);
  for(const x of [-.454,.454]){
    for(const z of [-.34,.34])box(g,x,.428,z,.19,.083,.46,C.base);
    bar(g,[x,.30,-.60],[x,.3,.6],.038,C.steel);
  }
  casing(g,0,.32,0,.99,.24,1.25,C.deep,.072);casing(g,0,.50,0,.97,.29,1.16,0xe79b48,.078);
  box(g,0,.686,-.08,.82,.105,.72,C.base);
  for(const x of [-.32,.32]){
    box(g,x,.7,-.08,.09,.11,.7,C.steel);box(g,x,.50,.592,.23,.104,.035,0xb5f9ff,true);
    box(g,x,.46,-.592,.16,.065,.032,0xee8639,true);
  }
  for(const z of [-.42,-.22,-.02])for(const x of [-.5,.5])box(g,x,.50,z,.029,.19,.085,C.dark);
  casing(g,0,.725,.395,.72,.22,.25,0x315968,.055);box(g,0,.76,.522,.46,.048,.028,C.cyan,true);
  for(const x of [-.41,.41]){cyl(g,x,.651,-.40,.032,.023,C.white,8);cyl(g,x,.651,.31,.032,.023,C.white,8);}
  for(let i=0;i<5;i++)box(g,-.145+i*.072,.39,.615,.039,.058,.03,C.steel);
  cyl(g,.29,.858,.41,.097,.09,C.dark,12);cyl(g,.29,.922,.41,.073,.045,0x83e0d6,12,true);
  return {g};
}
function freight(p,sku){
  const g=group(p);box(g,0,.035,0,.56,.067,.53,0x2a3e48);
  if(sku==='drive'){crate(g,0,.061,0,.47,C.white);box(g,0,.52,0,.36,.078,.36,C.steel);box(g,0,.567,0,.18,.018,.23,C.orange);}
  else if(sku==='coil'||sku==='copper'){
    for(let j=0;j<5;j++){const d=cyl(g,(j-2)*.091,.26,0,j===0||j===4?.235:.229,.082,sku==='coil'?0xcf844d:0xe6a477,20);d.rotation.z=Math.PI/2;}
    for(const x of [-.229,.229]){const hub=cyl(g,x,.26,0,.092,.014,C.deep,16);hub.rotation.z=Math.PI/2;}
  }else{
    const plates=sku==='plate',n=plates?3:2;
    for(let j=0;j<n;j++)box(g,0,.105+j*.097,0,plates?.535:.435,.082,plates?.455:.375,plates?0xc3dce0:0x91a6ad);
    for(const x of [-.152,.152])box(g,x,.12+(n-1)*.097,0,.049,.082,.47,0xcc8b47);
  }
  return g;
}
function wheel(detailed){
  const g=new T.Group(),r=.218;
  function axle(x,rad,width,col,sides=18){const p=cyl(g,x,0,0,rad,width,col,sides);p.rotation.z=Math.PI/2;return p;}
  axle(0,r,.149,0x263139,20);
  for(const sign of [-1,1]){
    axle(sign*.079,.18,.032,0x394650);axle(sign*.101,.136,.026,0x829297);axle(sign*.12,.065,.025,0xc09058,8);
    if(detailed)for(let j=0;j<5;j++){const a=j*TAU/5,b=axle(sign*.12,.020,.019,0x34434a,6);b.position.y=Math.sin(a)*.092;b.position.z=Math.cos(a)*.092;}
  }
  if(detailed)for(let j=0;j<14;j++){const a=j*TAU/14,t=box(g,0,Math.sin(a)*r,Math.cos(a)*r,.154,.04,.023,0x435058);t.rotation.x=-a;}
  return g;
}
const wearTex=surface(256,256,ctx=>{
  const data=ctx.createImageData(256,256);let seed=71241;
  const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  for(let y=0;y<256;y++){const brushed=rand()*20;for(let x=0;x<256;x++){
    const i=4*(y*256+x),n=90+brushed+rand()*58;data.data[i]=data.data[i+1]=data.data[i+2]=n;data.data[i+3]=255;}}
  ctx.putImageData(data,0,0);
  for(let i=0;i<97;i++){ctx.strokeStyle=i%4?'#15232b55':'#e3eeef99';ctx.lineWidth=.7;const x=rand()*256,y=rand()*256;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*25,y+rand()*2.2);ctx.stroke();}
});wearTex.wrapS=wearTex.wrapT=T.RepeatWrapping;wearTex.colorSpace=T.NoColorSpace;
const rigidMaterials=[new T.MeshStandardMaterial({vertexColors:true,metalness:.43,roughness:.54}),
  new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})];
rigidMaterials[0].onBeforeCompile=shader=>{
  shader.uniforms.wearTex={value:wearTex};
  shader.vertexShader='varying vec2 steelUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vec3 w=abs(normal);steelUV=(w.y>w.x && w.y>w.z ? position.xz : w.x>w.z ? position.zy : position.xy)*1.6;`);
  shader.fragmentShader='uniform sampler2D wearTex;varying vec2 steelUV;\n'+shader.fragmentShader
    .replace('#include <color_fragment>',`#include <color_fragment>
      float finish=texture2D(wearTex,steelUV).r;diffuseColor.rgb*=.82+.36*finish;`)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+(finish-.5)*.52,.26,.88);`);
};
function bakeMoving(root){
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(),transform=new T.Matrix4(),normalMatrix=new T.Matrix3();
  const data=[{pos:[],norm:[],rgb:[]},{pos:[],norm:[],rgb:[]}],point=new T.Vector3(),normal=new T.Vector3();
  root.traverse(o=>{
    if(!o.isMesh)return;const geo=o.geometry,indices=geo.index?.array,vertices=geo.attributes.position,normals=geo.attributes.normal;
    const dest=data[o.material.emissive?.getHex()?1:0],c=o.material.color;transform.multiplyMatrices(inverse,o.matrixWorld);normalMatrix.getNormalMatrix(transform);
    for(let j=0;j<(indices?indices.length:vertices.count);j++){
      const i=indices?indices[j]:j;point.fromBufferAttribute(vertices,i).applyMatrix4(transform);normal.fromBufferAttribute(normals,i).applyMatrix3(normalMatrix).normalize();
      dest.pos.push(point.x,point.y,point.z);dest.norm.push(normal.x,normal.y,normal.z);dest.rgb.push(c.r,c.g,c.b);
    }
  });
  root.clear();
  data.forEach((d,i)=>{if(!d.pos.length)return;
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(d.pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(d.norm,3));g.setAttribute('color',new T.Float32BufferAttribute(d.rgb,3));
    const mesh=new T.Mesh(g,rigidMaterials[i]);mesh.castShadow=i===0;mesh.receiveShadow=true;root.add(mesh);
  });
}
function mobile(view,id){
  let obj;
  if(view.hardware){
    if(!view.robotTemplate){
      const {g}=robot(new T.Group());bakeMoving(g);view.robotTemplate=g;
    }
    const g=view.robotTemplate.clone(true);view.scene.add(g);obj={g};
  }else obj=robot(view.scene);
  if(!view.wheelTemplate){view.wheelTemplate=wheel(view.hardware);if(view.hardware)bakeMoving(view.wheelTemplate);}
  obj.wheels=[];
  for(const x of [-.458,.458])for(const z of [-.34,.34]){
    const tire=view.wheelTemplate.clone(true);tire.position.set(x,.22,z);obj.g.add(tire);obj.wheels.push(tire);
  }
  const plate=surface(128,48,c=>{c.fillStyle='#163640';c.fillRect(0,0,128,48);c.fillStyle='#d5efea';c.font='bold 40px monospace';c.textAlign='center';c.fillText(id,64,39);});
  decal(obj.g,0,.844,.395,.49,.18,plate);
  if(view.hardware){
    const contact=new T.Mesh(contactGeo,contactMaterial);contact.rotation.x=-Math.PI/2;contact.position.y=.052;contact.renderOrder=-1;obj.g.add(contact);
  }
  obj.headlights=group(obj.g,0,.058,0);
  for(const x of [-.31,.31]){const beam=new T.Mesh(beamGeometry,headlightMaterial);beam.rotation.x=-Math.PI/2;beam.position.set(x,0,1.30);obj.headlights.add(beam);}
  obj.g.scale.setScalar(.69);return obj;
}
function batch(root,native=false){
  root.updateMatrixWorld(true);
  const opaque=new T.Group();
  if(native){
    const rigid=[];root.traverse(o=>{if(o.isMesh&&o.material.isMeshStandardMaterial&&!o.material.map)rigid.push(o);});
    for(const o of rigid)opaque.attach(o);
    bakeMoving(opaque);
  }
  const groups=new Map();root.traverse(o=>{if(!o.isMesh)return;const key=o.geometry.uuid+o.material.uuid;
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o);});
  const out=new T.Group();out.userData.fixed=true;if(native)out.add(opaque);
  for(const list of groups.values()){
    const one=list[0],inst=new T.InstancedMesh(one.geometry,one.material,list.length);
    list.forEach((m,i)=>inst.setMatrixAt(i,m.matrixWorld));inst.castShadow=one.castShadow;inst.receiveShadow=true;out.add(inst);
  }
  return out;
}
const LABELS={press:['Пресс',-5,-4,3.5],mill:['Намотка',0,-5.1,2.45],assembly:['Сборка',6.3,-3.85,3.2],
  intake:['Приёмка',-9,-.38,1.6],dock:['Отгрузка',9.1,1.91,1.65],power:['Энергоузел',-6.3,4.45,1.75],charge:['Зарядка',-2.9,6.03,1.42]};
function along(points,p){
  const lengths=points.slice(1).map((b,i)=>Math.hypot(b[0]-points[i][0],b[1]-points[i][1]));
  let d=clamp(p,0,1)*lengths.reduce((a,b)=>a+b,0);
  for(let j=0;j<lengths.length;j++){if(d<=lengths[j]||j===lengths.length-1){const a=points[j],b=points[j+1],t=d/lengths[j];return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];}d-=lengths[j];}
}
export class FactoryView{
  constructor(host,layout,{onSelect=()=>{},tint=0x91cbf1,compact=false}={}){
    this.host=host;this.layout=layout;this.onSelect=onSelect;this.compact=compact;this.labels=LABELS;this.director=new ShotDirector();
    const probe=document.createElement('canvas'),opts={antialias:true,alpha:true,powerPreference:'high-performance'};
    const preferred=new URLSearchParams(window.location.search).get('renderer');
    let gl=preferred==='software'?null:probe.getContext('webgl2',opts);
    const info=gl?.getExtension('WEBGL_debug_renderer_info');
    const softwareGPU=Boolean(info&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
    if(softwareGPU&&preferred!=='webgl'){gl.getExtension('WEBGL_lose_context')?.loseContext();gl=null;}
    this.renderer=gl?new T.WebGLRenderer({canvas:probe,context:gl,...opts}):new SoftwareRenderer(document.createElement('canvas'));
    this.hardware=Boolean(gl);host.dataset.renderer=gl?'WebGL 2':'Программный 3D';
    this.softGPU=Boolean(gl&&softwareGPU);
    this.staticPass=this.softGPU?new StaticPass(this.renderer):null;
    this.nativeQuality=new URLSearchParams(window.location.search).get('quality')==='native';
    this.renderer.setPixelRatio(this.softGPU?.8:Math.min(devicePixelRatio,1.65));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;
    host.prepend(this.renderer.domElement);this.scene=new T.Scene();
    this.planCamera=new T.OrthographicCamera(-15,15,10,-10,.1,170);
    this.filmCamera=new T.PerspectiveCamera(38,1,.1,170);this.camera=this.planCamera;
    this.home();this.state={...this.target};
    if(gl){if(!this.softGPU)this.scene.background=backdrop;this.scene.environment=roomTex;this.scene.environmentIntensity=.38;this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;}
    this.scene.add(new T.HemisphereLight(0xbeddec,0x32404c,.66));
    const sun=new T.DirectionalLight(0xffd6ac,2.42);sun.position.set(-12,15,6.5);sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-17,right:17,top:15,bottom:-15,near:.1,far:65});
    sun.shadow.mapSize.set(this.softGPU?1024:2048,this.softGPU?1024:2048);sun.shadow.normalBias=.028;sun.shadow.bias=-.00020;this.scene.add(sun);
    const rim=new T.DirectionalLight(tint,1.62);rim.position.set(8,9,-15);this.scene.add(rim);
    const fixed=new T.Group();box(fixed,0,-.59,-.75,23,.95,15.75,C.deep);box(fixed,0,-.16,-.75,23.14,.26,15.9,C.rim);
    const floor=new T.Mesh(new T.BoxGeometry(22.94,.12,15.68),new T.MeshStandardMaterial({map:floorTex,roughness:.61,metalness:.29}));
    floor.position.set(0,-.066,-.75);floor.receiveShadow=true;fixed.add(floor);
    for(let x=-10.7;x<11;x+=1.38){box(fixed,x,-.53,7.14,1.14,.42,.12,C.base);box(fixed,x,-.48,7.23,.55,.055,.04,C.steel);}
    for(let z=-7.7;z<7;z+=1.38){box(fixed,11.5,-.52,z,.12,.42,1.14,C.base);box(fixed,11.57,-.47,z,.04,.055,.55,C.steel);}
    for(const [x,z] of [[-10,6.9],[9,6.9],[-10,-8],[10.8,-8]])box(fixed,x,-.22,z,.84,.085,.13,C.cyan,true);
    box(fixed,5.22,-.48,8.57,12.3,.94,2.99,C.deep);box(fixed,5.22,-.05,8.57,12.37,.09,3.05,C.rim);
    const degree={};for(const [a,b] of layout.links){degree[a]=(degree[a]||0)+1;degree[b]=(degree[b]||0)+1;}
    for(const [a,b] of layout.links)lane(fixed,layout.nodes[a],layout.nodes[b],layout.laneWidth,degree[a]>1,degree[b]>1);
    for(const [id,count] of Object.entries(degree))if(count>1){
      const [x,z]=layout.nodes[id];cyl(fixed,x,.014,z,layout.laneWidth*.55,.016,0x2b3c48,24);
    }
    for(const [from,to] of layout.oneWay){
      const a=layout.nodes[from],b=layout.nodes[to],g=group(fixed,(a[0]+b[0])/2,.049,(a[1]+b[1])/2);
      g.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);
      for(const side of [-1,1])bar(g,[side*.19,0,-.12],[0,0,.14],.027,C.white);
    }
    for(const [id,[x,z]] of Object.entries(layout.nodes))if(id.startsWith('bay')||['press','mill','intake','northbay','sidestop'].includes(id)){
      for(const side of [-1,1])box(fixed,x+side*.5,.047,z,.055,.02,.72,C.orange);
    }
    // Short powered transfer tables bridge the dispatch hatches and vehicle decks.
    const feed=layout.dispatchPort;
    for(const node of ['assembly','assemblyB','dock']){
      const [x,z]=layout.nodes[node],port=node==='dock'?layout.receivingPort:feed;
      const end=[x,.48,z],start=[port[0],port[1]-.06,port[2]];
      const front=[start[0]+(x-start[0])*.61,start[1]+(.48-start[1])*.61,start[2]+(z-start[2])*.61];
      for(const d of [-.19,.19])bar(fixed,[start[0]+d,start[1],start[2]],[front[0]+d,front[1],front[2]],.039,C.steel);
    }
    for(const pts of Object.values(layout.belts)){
      conveyor(fixed,pts);
      for(const [a,b] of [[pts[0],pts[1]],[pts.at(-1),pts.at(-2)]]){
        magazine(fixed,a[0],.707,a[1],b[0]-a[0],b[1]-a[1]);
      }
    }
    for(const port of [layout.dispatchPort,layout.receivingPort])magazine(fixed,...port,0,1);
    this.shuttles={};
    for(const id of ['assembly','assemblyB','dock']){
      const g=group(this.scene);for(const side of [-1,1])box(g,side*.19,0,0,.083,.04,.48,C.brass);
      g.visible=false;this.shuttles[id]=g;
    }
    for(const d of [-1,1])for(let i=0;i<5;i++)box(fixed,-3+d*.47,.016,4.35+i*.27,.16,.025,.17,C.orange);
    stockyard(fixed);power(fixed);utilities(fixed);
    word(fixed,-4.2,2.34,2.8,.49,'AGV  /  01');word(fixed,6.7,5.59,2.9,.5,'DISPATCH');
    fence(fixed,[[-10.8,-6.8],[-10.8,-4.9],[-10.8,-3]]);fence(fixed,[[4.2,-7.5],[6.2,-7.5],[8.2,-7.5],[10.15,-7.5],[10.15,-5.5]]);
    for(const [x,z] of [[-10,2.7],[-4.4,-6.4],[8.9,-6.15],[9.88,5.4]]){
      cyl(fixed,x,.11,z,.24,.22,C.dark);bar(fixed,[x,.2,z],[x,2.66,z],.056,C.steel);
      bar(fixed,[x,2.65,z],[x+.53,2.65,z],.057,C.steel);box(fixed,x+.47,2.66,z,.47,.12,.26,C.dark);box(fixed,x+.47,2.58,z,.38,.036,.21,C.cyan,true);
    }
    const fixedMesh=root=>batch(root,Boolean(gl));
    buildHall(this,fixed,{box,cyl,bar,group,surface,material,batch:fixedMesh,halo});
    this.scene.add(fixedMesh(fixed));this.parts={};
    for(const name of ['press','mill','assembly']){
      const unitRoot=new T.Group();const parts=station(unitRoot,name,layout);
      unitRoot.updateMatrixWorld(true);
      for(const o of [parts.part,parts.other].filter(Boolean))this.scene.attach(o);
      if(gl)for(const o of [parts.part,parts.other].filter(Boolean))bakeMoving(o);
      for(const o of [parts.part,parts.other].filter(Boolean))o.userData.rest=o.quaternion.clone();
      this.scene.add(fixedMesh(unitRoot));this.parts[name]=parts;
    }
    this.arms=layout.arms.map(cell=>arm(this.scene,cell));
    if(gl)for(const rig of this.arms)for(const link of [rig.upper,rig.lower,rig.tool])bakeMoving(link);
    const grid=new T.GridHelper(160,160,0x263640,0x263640);grid.userData.fixed=true;grid.position.y=-1.22;grid.material.transparent=true;grid.material.opacity=.21;this.scene.add(grid);
    this.selectedRoute=new T.Group();this.scene.add(this.selectedRoute);
    const guide=new T.MeshBasicMaterial({color:0x7addd2,toneMapped:false});
    this.guides=Array.from({length:Object.keys(layout.nodes).length},()=>{
      const o=new T.Mesh(boxG,guide);o.visible=false;this.selectedRoute.add(o);return o;
    });
    this.scene.fog=new T.FogExp2(0x101d27,.0065);
    this.lamps={press:halo(this.scene,-5,1.38,-3.13,2.1,0xff8e3e),mill:halo(this.scene,.94,1.3,-4.05,.9,0x7adee4),assembly:halo(this.scene,6.2,1.13,-3.57,1.25,0xabf7fb)};
    for(const lamp of Object.values(this.lamps))lamp.visible=false;
    this.workLights={};
    if(gl&&!this.softGPU)for(const [id,col,intensity] of [['press',0xff792b,35],['assembly',0x87dfff,28]]){
      const lamp=new T.PointLight(col,0,7,2);lamp.userData.output=intensity;this.scene.add(lamp);this.workLights[id]=lamp;
    }
    this.hotDie=box(this.scene,-5,1.143,-4,1.31,.018,1.01,0xff9a46,true);this.hotDie.visible=false;
    this.sparks=Array.from({length:12},(_,j)=>{const point=box(this.scene,0,0,0,.027,.09+(j%3)*.033,.027,j%3?0xffbc62:0xf4f5e0,true);point.castShadow=false;point.visible=false;return point;});
    this.toolTip=new T.Vector3();
    this.runners=[];for(const [line,pts] of Object.entries(layout.belts)){
      const edges=Math.ceil(pts.slice(1).reduce((s,b,i)=>s+Math.hypot(b[0]-pts[i][0],b[1]-pts[i][1]),0)/1.55);
      for(let j=0;j<edges;j++){
        const stripe=box(this.scene,0,.698,0,.49,.014,.048,0xa9c8c5);stripe.castShadow=false;stripe.visible=false;
        this.runners.push({stripe,line,pts,phase:j/edges});
      }
    }
    this.freightTemplates=new Map();
    
    this.bots=new Map();this.cargo=new Map();this.markers={};this.tags=true;this.last=performance.now();this.phase={press:0,mill:0,assembly:0};
    this.readout=document.createElement('div');this.readout.className='machine-readout';this.readout.hidden=true;host.append(this.readout);
    this.markerLayer=document.createElement('div');this.markerLayer.className='markers';host.append(this.markerLayer);
    for(const [id,[label]] of Object.entries(LABELS)){
      const el=document.createElement('button');el.className='map-label';el.textContent=label;
      el.onclick=()=>{this.focus(id);this.onSelect(id);};this.markerLayer.append(el);this.markers[id]=el;
    }
    this.signals=new PlantSignals(this,halo);this.bind();this.resize=new ResizeObserver(()=>this.resizeCanvas());this.resize.observe(host);this.resizeCanvas();
    this.draw=this.draw.bind(this);this.frameId=requestAnimationFrame(this.draw);
  }
  overview(){return {x:0,z:-1.35,y:2.40,az:.40,el:.45,zoom:1,lens:0};}
  home(){this.manual();this.focusId=null;this.target=this.overview();}
  get cinema(){return this.director.enabled;}
  set cinema(on){
    this.director.set(on);this.director.originAz=this.overview().az;this.focusId=null;
    if(!on)this.target={...this.state,lens:0};this.onCinema?.(on);
  }
  manual(){if(this.onManual)this.onManual(this);if(this.cinema)this.cinema=false;}
  focus(id){
    const def=location(this,id);if(!def)return false;this.manual();if(this.focusId!==id)this.itemNote=null;this.focusId=id;
    Object.assign(this.target,{x:def.x,z:def.z,y:def.y,zoom:def.zoom});this.sync?.(this);return true;
  }
  zoom(k){this.manual();this.target.zoom=clamp(this.target.zoom*k,.63,4.4);this.sync?.(this);}
  bind(){
    const c=this.renderer.domElement;c.style.touchAction='none';
    c.oncontextmenu=e=>e.preventDefault();let drag=null;
    c.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,pan:e.button===2||e.shiftKey};c.setPointerCapture(e.pointerId);};
    c.onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!dx&&!dy)return;this.manual();const t=this.target;
      if(drag.pan){const k=.026/t.zoom;t.x-=k*(dx*Math.cos(t.az)+dy*Math.sin(t.az));t.z+=k*(dx*Math.sin(t.az)-dy*Math.cos(t.az));this.focusId=null;}
      else{t.az-=dx*.006;t.el=clamp(t.el+dy*.004,.28,1.28);}
      drag.x=e.clientX;drag.y=e.clientY;this.sync?.(this);};
    c.onpointerup=e=>{if(drag&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5&&e.button===0)this.pick(e);drag=null;};
    c.onpointercancel=()=>{drag=null;};
    c.addEventListener('wheel',e=>{e.preventDefault();this.zoom(Math.exp(-e.deltaY*.0015));this.sync?.(this);},{passive:false});
  }
  pick(e){const rect=this.host.getBoundingClientRect(),mx=e.clientX-rect.left,my=e.clientY-rect.top;
    let best=32,chosen=null;
    for(const [id,r] of this.bots){const v=r.g.position.clone();v.y+=.5;v.project(this.camera);
      const d=Math.hypot((v.x+1)*rect.width/2-mx,(1-v.y)*rect.height/2-my);if(d<best){best=d;chosen=id;}}
    if(!chosen)for(const [id,load] of this.cargo){
      const v=load.position.clone();v.y+=.20;v.project(this.camera);
      const d=Math.hypot((v.x+1)*rect.width/2-mx,(1-v.y)*rect.height/2-my);if(d<Math.min(19,best)){best=d;chosen='item/'+id;}
    }
    if(!chosen)for(const [id,data] of Object.entries(LABELS)){
      const v=new T.Vector3(data[1],data[3]*.47,data[2]).project(this.camera);
      const d=Math.hypot((v.x+1)*rect.width/2-mx,(1-v.y)*rect.height/2-my);if(d<best){best=d;chosen=id;}
    }
    if(chosen){this.focus(chosen);this.onSelect(chosen);this.sync?.(this);}
  }
  shotAngle(id,at,initialAz){
    const scenery=this.scene.children.filter(o=>o.userData.fixed&&o.isGroup&&o.visible);
    const ray=new T.Raycaster(),hits=[],direction=new T.Vector3(),origin=new T.Vector3();
    const robot=this.bots.get(id),near=(robot||id.includes('~')) ? .13 : 1.75;
    const positions=[[-.31,0],[.31,0],[0,.34]],center=robot?.g.position||at;
    this.scene.updateMatrixWorld(true);
    let best={az:initialAz,el:.34},cost=Infinity;
    // Check the centre and both shoulders of the subject against the actual shop meshes.
    for(const turn of [0,-.54,.54,-1.05,1.05,-1.58,1.58])for(const el of [.34,.52,.66]){
      const az=initialAz+turn;
      direction.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el));
      let blocked=0;
      for(const [side,height] of positions){
        origin.set(center.x+side*Math.cos(az),at.y+height,center.z-side*Math.sin(az));
        ray.set(origin,direction);ray.near=near;ray.far=12;hits.length=0;ray.intersectObjects(scenery,true,hits);
        if(hits.length)blocked++;
      }
      const price=blocked*4+Math.abs(turn)*.36+(el-.34);
      if(price<cost){best={az,el};cost=price;}
      if(price===0)return best;
    }
    return best;
  }
  resizeCanvas(){
    const {width:w,height:h}=this.host.getBoundingClientRect();if(!w||!h)return;
    this.w=w;this.h=h;this.adaptiveScale=1;this.budgetStart=performance.now();this.budgetFrames=0;
    this.maxRatio=Math.min(devicePixelRatio,1.65,this.nativeQuality?Infinity:Math.sqrt(2700000/(w*h)));
    const ratio=this.softGPU?Math.min(.85,1080/w,640/h):this.maxRatio;
    this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);
  }
  sampleBudget(now){
    if(!this.hardware||this.softGPU||this.nativeQuality||this.compact)return;
    if(document.hidden){this.budgetStart=now;this.budgetFrames=0;return;}
    const elapsed=now-this.budgetStart;this.budgetFrames++;
    if(elapsed<1500)return;
    const fps=this.budgetFrames*1000/elapsed;
    const next=fps<33?Math.max(.75,this.adaptiveScale-.09):fps>52?Math.min(1,this.adaptiveScale+.04):this.adaptiveScale;
    if(next!==this.adaptiveScale){this.adaptiveScale=next;this.renderer.setPixelRatio(this.maxRatio*next);}
    this.budgetStart=now;this.budgetFrames=0;
  }
  update(frame,ms=500,seek=false,at=performance.now(),between=[]){
    const previous=this.frame,reset=seek||!previous||frame.tick<=previous.tick;
    this.previous=!reset&&frame.tick-previous.tick===1?previous:frame;
    const segment=reset?[]:[previous,...between,frame];
    this.playback=segment.length>1&&segment.every((f,i)=>!i||f.tick===segment[i-1].tick+1)?segment:[frame];
    this.segment=null;
    this.frame=frame;this.at=at;this.interval=Math.max(16,ms);
    this.fast=!reset&&(frame.tick-previous.tick)*1000/this.interval>6;
    if(reset){this.director.clear();this.itemNote=null;}
    this.signals.ingest(this.playback[0],reset);
  }
  draw(now){
    this.frameId=requestAnimationFrame(this.draw);this.renderFrame(now);
  }
  renderFrame(now){
    if(!this.w||!this.h||!this.host.offsetWidth)return;
    const dt=Math.min(.16,(now-this.last)/1000);this.last=now;
    let f=this.frame,p=this.previous,alpha=clamp((now-this.at)/this.interval,0,1);
    const frames=this.playback||[];
    if(frames.length>1){
      const progress=alpha*(frames.length-1),i=Math.min(frames.length-2,Math.floor(progress));
      p=frames[i];f=frames[i+1];alpha=progress-i;
      if(this.segment!==f){this.signals.ingest(f,false);this.segment=f;}
    }
    this.displayed=f;
    const u=f===p?1:alpha;
    const clock=f?(p.tick+(f.tick-p.tick)*u):0;
    if(f?.beforeRestart&&u<1)f={...f,...f.beforeRestart};
    const sampled=f&&(u>=1?f:p);
    if(this.cameraLeader){
      const lead=this.cameraLeader;this.target={...lead.target};Object.assign(this.state,lead.state);this.focusId=lead.focusId;
    }else{
      if(this.cinema&&f)this.director.advance(this,dt,this.cameraFeeds||[this]);
      const source=this.followView||this,follow=(source===this?f:source.displayed)?.robots[this.focusId];if(follow){const prev=(source===this?p:null)?.robots[this.focusId]||follow;this.target.x=prev.x+(follow.x-prev.x)*alpha;this.target.z=prev.z+(follow.z-prev.z)*alpha;}
      if(this.focusId?.startsWith('item/')){
        const at=location(source,this.focusId);if(at){this.target.x=at.x;this.target.z=at.z;this.target.y=at.y;}
      }
      const blend=1-Math.exp(-dt*(this.cinema?2.05:8));
      for(const k of Object.keys(this.state))this.state[k]+=(this.target[k]-this.state[k])*blend;
    }
    const t=this.state,ratio=this.w/this.h,half=Math.max(8.44,14.45/ratio)/t.zoom;
    this.shells[0].visible=Math.cos(t.az)>-.12;this.shells[1].visible=Math.sin(t.az)>-.23;
    const lens=this.hardware?t.lens:0,distance=48+(half*2.95-48)*lens;
    const ortho=this.planCamera;
    Object.assign(ortho,{left:-half*ratio,right:half*ratio,top:half,bottom:-half});ortho.updateProjectionMatrix();
    this.camera=ortho;
    if(lens>.002){
      const film=this.filmCamera;film.aspect=ratio;film.fov=2*Math.atan(half/distance)*180/Math.PI;film.updateProjectionMatrix();
      // Both frusta have the same scale at the subject. Blend the homogeneous
      // projections to travel continuously from the overview into a perspective shot.
      const proj=film.projectionMatrix.elements,flat=ortho.projectionMatrix.elements;
      for(let i=0;i<16;i++)proj[i]=flat[i]*(1-lens)+lens*proj[i]/distance;
      film.projectionMatrixInverse.copy(film.projectionMatrix).invert();this.camera=film;
    }
    this.camera.position.set(t.x+distance*Math.sin(t.az)*Math.cos(t.el),t.y+distance*Math.sin(t.el),t.z+distance*Math.cos(t.az)*Math.cos(t.el));
    this.camera.lookAt(t.x,t.y,t.z);this.camera.updateMatrixWorld();
    if(this.frame){
      for(const [id,r] of Object.entries(f.robots)){
        if(!this.bots.has(id)){const obj=mobile(this,id);this.bots.set(id,obj);}
        const obj=this.bots.get(id),old=p?.robots[id]||r;
        const pose=sampleRobot(old,r,u);
        obj.g.position.set(pose.x,0,pose.z);obj.g.rotation.y=pose.yaw;
        for(const tire of obj.wheels)tire.rotation.x=pose.distance/(.218*.69);
        obj.headlights.visible=Boolean((u===1?r:old).to)&&!(u===1?r:old).down;
      }
      for(const [id,o] of this.bots)if(!f.robots[id]){this.scene.remove(o.g);this.bots.delete(id);}
      const seen=new Set();
      for(const [key,[sku,points]] of Object.entries(f.material)){
        const id=Number(key),[x,y,z,visible]=sampleTrack(points,u);
        if(!visible)continue;
        seen.add(id);
        let obj=this.cargo.get(id);
        if(!obj||obj.userData.sku!==sku){
          if(obj)this.scene.remove(obj);
          if(!this.freightTemplates.has(sku)){
            const template=freight(new T.Group(),sku);if(this.hardware)bakeMoving(template);this.freightTemplates.set(sku,template);
          }
          obj=this.freightTemplates.get(sku).clone(true);
          // The same coloured pallet seal follows the serial through every exposed transfer.
          box(obj,0,.077,.23,.21,.026,.054,[0x5fd5bf,0xf2b461,0x91aeea,0xde8274,0xbd99db,0x9ac783][id%6]);
          serialPlate(obj,id);Object.assign(obj.userData,{item:id,sku});
          this.scene.add(obj);this.cargo.set(id,obj);
        }
        obj.position.set(x,y,z);
      }
      for(const [id,obj] of this.cargo)if(!seen.has(id)){this.scene.remove(obj);this.cargo.delete(id);}
      for(const [i,rig] of this.arms.entries())rig.pose(...sampleTrack(f.arms[i],u));
      for(const shuttle of Object.values(this.shuttles))shuttle.visible=false;
      for(const [kind,site,d] of f.transfers||[]){
        if(!['pickup','ship','return'].includes(kind))continue;
        const robot=f.robots[d.robot||site],shuttle=this.shuttles[robot?.node];
        const points=f.material[d.item]?.[1];
        if(shuttle&&points){
          const [x,y,z,visible]=sampleTrack(points,u);shuttle.position.set(x,y-.032,z);
          shuttle.visible=Boolean(visible)&&u>.02&&u<.995;
        }
      }
      const selected=sampled.robots[this.focusId],guideNodes=selected?[selected.node,...selected.plan]:[];
      this.guides.forEach((line,i)=>{
        line.visible=i+1<guideNodes.length;
        if(!line.visible)return;
        const a=i===0?[this.bots.get(this.focusId).g.position.x,this.bots.get(this.focusId).g.position.z]:this.layout.nodes[guideNodes[i]];
        const b=this.layout.nodes[guideNodes[i+1]],dx=b[0]-a[0],dz=b[1]-a[1];
        line.position.set((a[0]+b[0])/2,.063,(a[1]+b[1])/2);line.rotation.y=Math.atan2(dx,dz);
        line.scale.set(.047,.013,Math.hypot(dx,dz));
      });
      const movingLines=new Map(sampled.belts.map(b=>[b.line,b.length]));
      for(const o of this.runners){const active=movingLines.has(o.line);o.stripe.visible=active;
        if(active){const p=(o.phase+clock/movingLines.get(o.line))%1,[x,z]=along(o.pts,p),[x2,z2]=along(o.pts,Math.min(1,p+.003));o.stripe.position.set(x,.697,z);o.stripe.rotation.y=Math.atan2(x2-x,z2-z);}}
      for(const name of Object.keys(this.parts)){
        const cycles=f.machines[name].cycles,previous=p?.machines[name]?.cycles??cycles;
        if(cycles!==undefined)this.phase[name]=previous+(cycles-previous)*alpha;
        else if(f.machines[name].active)this.phase[name]=clock;
        this.lamps[name].visible=sampled.machines[name].active;this.lamps[name].material.opacity=.76+.2*Math.sin(this.phase[name]*3.2);
      }
      this.parts.press.part.position.y=1.98-(f.machines.press.active?.42:0)*Math.sin(Math.PI*u)**2;
      this.parts.mill.part.rotation.x=this.phase.mill*.91;
      // Joining takes place at the fixture after all three transfers have finished.
      const joining=(f.joining||[])[0];
      const welding=joining!==undefined&&u>=.48&&u<.97;
      if(welding)this.toolTip.fromArray(this.layout.arms[joining].fixture[0]).y+=.3;
      this.lamps.assembly.position.copy(this.toolTip);this.lamps.assembly.visible=welding;
      this.sparks.forEach((o,j)=>{const t=(clock*1.31+j*.138)%1;o.visible=welding&&t<.67;
        if(o.visible){const vx=Math.sin(j*2.4)*.78,vz=Math.cos(j*2.4)*.82;
          o.position.set(this.toolTip.x+vx*t,this.toolTip.y+.70*t-1.42*t*t,this.toolTip.z+vz*t);
          o.quaternion.setFromUnitVectors(up,sparkDir.set(vx,.70-2.84*t,vz).normalize());}});
      this.hotDie.visible=f.machines.press.active&&u>.30&&u<.78;
      for(const [id,light] of Object.entries(this.workLights)){
        light.position.copy(this.lamps[id].position);light.position.z+=.23;light.intensity=this.lamps[id].visible?light.userData.output*this.lamps[id].material.opacity:0;
      }
    }
    const signals=f?this.signals.update(sampled,clock,this.fast):new Map();
    const alerts=new Set([...signals].filter(([,type])=>type==='incident').map(([id])=>id));
    const shot=(this.cameraLeader||this).director.shot;
    for(const [id,el] of Object.entries(this.markers)){
      const v=LABELS[id];const pt=new T.Vector3(v[1],v[3],v[2]).project(this.camera);
      el.style.left=(pt.x+1)*50+'%';el.style.top=(1-pt.y)*50+'%';
      el.hidden=!this.tags||(shot&&eventTarget(shot.e)!==id)||(this.compact&&!['press','assembly','dock'].includes(id))||(!this.focusId&&!alerts.has(id)&&['charge','power'].includes(id))||(this.focusId&&this.focusId!==id);
      el.classList.toggle('alert',alerts.has(id));
    }
    this.readout.hidden=!this.focusId||!this.frame;
    if(!this.readout.hidden){
      const id=this.focusId,r=sampled.robots[id],m=sampled.machines[id];
      const modes={move:'В пути',wait:'Ожидание',idle:'Готов',repair:'Ремонт',charge:'Зарядка',turn:'Поворот',load:'Погрузка',unload:'Выгрузка'};
      const road=id.includes('~')?location(this,id)?.name:null;
      if(id.startsWith('item/'))this.itemNote=itemDescription(Number(id.slice(5)),sampled,this.itemNote);
      const value=id.startsWith('item/')?'Груз №'+id.slice(5)+' · '+this.itemNote:id.startsWith('at/')?'Последнее подтверждённое положение груза':road?road+' · '+(this.frame.closed?.[id]?'проезд закрыт':'проезд открыт'):r?id+' · '+modes[r.mode]+' · '+r.battery+'%'+(r.carry?' · груз №'+r.carry:'')+(r.returning?' · возврат на сборку':r.assignment?' · сборка → отгрузка · заказ '+r.assignment.order:'')+(r.blockedBy?.length?' · уступает '+r.blockedBy.join(', '):''):
        (LABELS[id]?.[0]||id)+' · '+(m?(m.down?'Ремонт':(m.active?'Обработка':'Готов'))+' · работ '+m.jobs:
        id==='power'?this.frame.metrics.power+' / '+this.frame.capacity+' кВт':
        id==='dock'?'отгрузок '+this.frame.metrics.shipped:'запас '+(this.frame.stocks[id]||0));
      if(this.readout.textContent!==value)this.readout.textContent=value;
    }
    const shellMask=Number(this.shells[0].visible)+2*Number(this.shells[1].visible);
    if(this.hardware&&(shellMask!==this.shadowMask||(!this.softGPU&&this.shadowClock!==clock))){
      this.renderer.shadowMap.needsUpdate=true;this.shadowMask=shellMask;this.shadowClock=clock;
    }
    const result=this.staticPass?this.staticPass.render(this.scene,this.camera):this.renderer.render(this.scene,this.camera);
    if(result!==false)this.host.dataset.frames=String((this.rendered=(this.rendered||0)+1));
    this.sampleBudget(now);
    if(this.renderer.shadowMap.needsUpdate)this.renderer.shadowMap.needsUpdate=false;
  }
}
export {LABELS};
