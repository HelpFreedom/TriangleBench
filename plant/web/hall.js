// Cutaway architecture and practical lights. All dimensions are in the layout's metre grid.
import * as T from './vendor/three.module.min.js';

const channelLogo=new Image();
channelLogo.src=new URL('./channel-logo.jpg',import.meta.url).href;
await channelLogo.decode();

const iron=0x374e5b, edge=0x65818a, recess=0x172a35, copper=0x9a6141, paint=0xc58b42;
export const fixtures=[
  {x:-7.5,y:5.35,z:-3.4,aim:[-5,0,-2.6],color:0xa3f1ff,power:185,angle:.53},
  {x:1.25,y:5.65,z:-6.05,aim:[.3,0,-3.9],color:0x83d9ee,power:215,angle:.53},
  {x:8.8,y:5.45,z:-5.25,aim:[6.4,0,-2.7],color:0xb0f6ff,power:200,angle:.54},
  {x:-10.4,y:4.65,z:3.5,aim:[-6.8,0,3.7],color:0xffc08b,power:130,angle:.56}
];

export function buildHall(view,fixed,{box,cyl,bar,group,surface,material,batch,halo}){
  const scene=view.scene;
  function girder(p,a,b,y,z){
    const mid=(a+b)/2,length=b-a;
    for(const h of [y,y+.36])box(p,mid,h,z,length,.085,.25,iron);
    box(p,mid,y+.18,z,length,.36,.066,edge);
  }
  function post(p,x,z,h){
    box(p,x,.14,z,.61,.28,.65,recess);
    box(p,x,h/2,z,.14,h,.46,edge);
    for(const dz of [-.23,.23])box(p,x,h/2,z+dz,.42,h,.085,iron);
    for(const dx of [-.21,.21])cyl(p,x+dx,.31,z,.058,.055,0x9ca5a0,8);
  }
  function panel(p,x,y,z,w,h,texture){
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map:texture,roughness:.67,metalness:.32}));
    m.position.set(x,y,z);m.receiveShadow=true;p.add(m);
  }
  const cladding=surface(512,416,c=>{
    c.fillStyle='#3c5863';c.fillRect(0,0,512,416);
    for(let x=0;x<512;x+=16){
      const g=c.createLinearGradient(x,0,x+16,0);g.addColorStop(0,'#243c49');g.addColorStop(.18,'#526b74');g.addColorStop(.44,'#455e68');g.addColorStop(.94,'#344e5a');
      c.fillStyle=g;c.fillRect(x,0,16,416);
    }
    for(let y=36;y<416;y+=128){c.fillStyle='#1a303b';c.fillRect(0,y,512,3);
      for(let x=12;x<512;x+=32){c.fillStyle='#78909a';c.fillRect(x,y-2,2,2);}}
    const grime=c.createLinearGradient(0,0,0,416);grime.addColorStop(0,'#091821b0');grime.addColorStop(.4,'#09182100');grime.addColorStop(1,'#07121ada');c.fillStyle=grime;c.fillRect(0,0,512,416);
  });
  const sign=surface(1024,192,c=>{
    c.fillStyle='#152d39';c.fillRect(0,0,1024,192);
    c.drawImage(channelLogo,0,0,192,192);
    c.font='bold 77px sans-serif';c.fillStyle='#e3eeea';c.fillText('КОНТУР',196,106);
    c.font='31px monospace';c.fillStyle='#9fbbb9';c.fillText('СБОРОЧНЫЙ ЦЕХ',200,153);
    c.fillStyle='#40636b';c.fillRect(733,32,4,126);c.fillStyle='#a9c7ca';c.font='bold 94px monospace';c.fillText('01',807,128);
  });
  const rear=new T.Group();
  for(let i=0;i<5;i++){
    const x=-9.4+i*4.64;
    box(rear,x,3.05,-8.66,4.63,6.1,.18,recess);
    panel(rear,x,3.05,-8.55,4.54,6.0,cladding);
    box(rear,x,5.76,-8.43,4.42,.53,.16,iron);
    box(rear,x,5.76,-8.33,4.19,.32,.055,0x558395);
    for(const dx of [-1.47,-.5,.5,1.47])box(rear,x+dx,5.76,-8.28,.075,.43,.09,recess);
    post(rear,x-2.25,-8.12,6.45);
    bar(rear,[x-2.23,4.52,-8.1],[x-.74,6.32,-8.1],.085,edge,6);
    bar(rear,[x+.71,6.32,-8.1],[x+2.24,4.52,-8.1],.085,edge,6);
  }
  post(rear,11.46,-8.12,6.45);girder(rear,-11.8,11.8,6.16,-8.10);
  // Elevated maintenance gallery behind the process cells.
  box(rear,0,3.55,-7.94,23.2,.2,1.03,iron);box(rear,0,3.50,-7.39,23.2,.22,.11,edge);
  for(let x=-11.3;x<11.6;x+=1.75){
    box(rear,x,3.98,-7.45,.055,.88,.06,paint);
    bar(rear,[x,3.48,-7.45],[x,2.82,-8.36],.054,iron);
  }
  for(const y of [3.87,4.37])box(rear,0,y,-7.45,23.2,.055,.06,paint);
  for(let i=0;i<7;i++){
    const x=-10.4+i*3.45;box(rear,x,3.36,-7.47,.68,.075,.12,0x8dcbd4,true);
  }
  box(rear,-3.35,4.9,-8.27,5.75,1.17,.15,recess);
  panel(rear,-3.35,4.9,-8.18,5.55,1.03,sign);
  for(const y of [.8,1.3,2.0]){bar(rear,[-11.5,y,-8.05],[11.4,y,-8.05],.10,y===1.3?copper:edge);}
  // A parked service hoist runs on the rear crane rail above the maintenance walk.
  const crane=group(rear,1.8,5.03,-6.82);
  for(const z of [-.33,.33]){
    for(const y of [0,.53])box(crane,0,y,z,6.4,.105,.15,0x977044);
    for(let j=0;j<7;j++){
      const x=-3.06+j*.875;bar(crane,[x,0,z],[x+.82,.53,z],.055,0xb1834b,6);
      bar(crane,[x+.82,0,z],[x+.82,.53,z],.042,iron,6);
    }
  }
  for(const x of [-3.08,3.08]){
    bar(crane,[x,.53,-.38],[x,.53,.4],.08,iron);
    bar(crane,[x,0,-.33],[x,-.35,-1.17],.083,iron);
  }
  box(crane,1.6,.11,0,.73,.38,.92,iron);
  const drum=cyl(crane,1.6,-.14,0,.21,.61,copper,18);drum.rotation.z=Math.PI/2;
  for(const x of [1.45,1.75])bar(crane,[x,-.17,.02],[1.61,-1.04,.02],.023,recess);
  const hook=new T.Mesh(new T.TorusGeometry(.115,.032,8,14,Math.PI*1.64),material(paint));
  hook.position.set(1.61,-1.12,.02);crane.add(hook);
  // A louvred roller door and its guides give the back wall a full-scale opening.
  const door=group(rear,8.5,0,-8.38);
  box(door,0,1.48,0,2.65,2.86,.16,recess);
  for(let j=0;j<13;j++)box(door,0,.19+j*.20,.098,2.47,.13,.045,0x3d5660);
  for(const x of [-1.38,1.38])box(door,x,1.49,.08,.115,2.98,.15,edge);
  for(const j of [-1,1])bar(door,[j*.71,3.03,.05],[j*.71,3.03,.44],.04,iron);
  box(door,0,3.04,.47,1.67,.13,.18,iron);box(door,0,2.96,.47,1.48,.035,.13,0xb9dee0,true);
  // Services on the return wall, stepped down towards the open front.
  const side=new T.Group();
  for(const [z,h] of [[-6.4,5.55],[-2.55,4.85],[1.3,3.62],[5.15,2.45]]){
    box(side,-11.63,h*.5,z,.18,h,3.83,recess);
    const face=group(side,-11.52,h*.5,z);face.rotation.y=Math.PI/2;panel(face,0,0,0,3.76,h-.08,cladding);
    post(side,-11.34,z-1.83,h+.22);
    box(side,-11.29,h-.17,z,.28,.18,3.86,edge);
    box(side,-11.42,h-.53,z,.09,.08,2.06,0x9accd6,true);
    for(const y of [.63,.90])bar(side,[-11.24,y,z-1.94],[-11.24,y,z+1.94],.10,copper);
  }
  for(const [z,y] of [[-5.3,3],[-2.1,2.95],[3.1,1.78]]){
    const g=group(side,-11.23,y,z);g.rotation.y=Math.PI/2;
    box(g,0,0,0,1.52,1.06,.39,iron);
    for(let j=0;j<8;j++)box(g,0,-.39+j*.11,.224,1.38,.047,.09,edge);
  }
  // Tubular conduits sag between real suspension points.
  function cable(p,a,b,sag){
    let u=a;
    for(let j=1;j<=6;j++){
      const t=j/6,w=a.map((n,i)=>n+(b[i]-n)*t-(i===1?4*sag*t*(1-t):0));bar(p,u,w,.025,recess,6);u=w;
    }
  }
  for(const [i,f] of fixtures.entries()){
    const p=i===3?side:rear,base=i===3?[-11.32,5.11,3.50]:[f.x,6.27,-8.11];
    if(i===3)post(side,base[0],base[2],5.17);
    bar(p,base,[f.x,base[1],f.z],.108,iron,6);
    bar(p,[base[0],base[1]-.94,base[2]],[f.x,base[1],f.z],.064,edge,6);
    cable(p,base,[f.x,f.y+.22,f.z],.29);
    bar(p,[f.x,base[1],f.z],[f.x,f.y+.18,f.z],.038,iron);
    cyl(p,f.x,f.y+.14,f.z,.25,.22,recess);cyl(p,f.x,f.y+.015,f.z,.41,.12,edge);
    cyl(p,f.x,f.y-.05,f.z,.32,.04,f.color,24,true);
  }
  view.shells=[batch(rear),batch(side)];for(const shell of view.shells)shell.userData.shell=true;scene.add(...view.shells);
  for(const [x,z] of [[-9.8,-2.33],[2.4,-6.1],[9.35,.28]]){
    const g=group(fixed,x,.02,z);
    box(g,0,0,0,.63,.025,1.55,recess);
    for(let j=0;j<11;j++)box(g,0,.022,-.68+j*.134,.56,.025,.038,edge);
  }
  for(const f of fixtures){
    const {x,y,z,color,power,angle,aim}=f;
    if(view.hardware){
      const s=new T.SpotLight(color,power,17,angle,.59,2);s.position.set(x,y-.1,z);s.target.position.set(...aim);scene.add(s,s.target);
      if(!view.softGPU)shaft(scene,s.position,s.target.position,angle,color);
    }
    const glow=halo(scene,x,y-.12,z,1.35,color);glow.material.opacity=.63;
  }
}

function shaft(scene,from,to,angle,color){
  const axis=from.clone().sub(to),length=axis.length(),radius=Math.tan(angle)*length*.90;
  const m=new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(color)}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying float height;varying vec3 n;varying vec3 eye;
      void main(){height=uv.y;n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);eye=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`uniform vec3 tint;varying float height;varying vec3 n;varying vec3 eye;
      void main(){float face=abs(dot(normalize(n),normalize(eye)));float density=pow(face,1.65)*pow(height,1.22)*(1.-smoothstep(.91,1.,height));
      gl_FragColor=vec4(tint,.245*density);
      #include <colorspace_fragment>
      }`
  });
  const beam=new T.Mesh(new T.CylinderGeometry(.23,radius,length,40,1,true),m);beam.position.copy(from).lerp(to,.5);beam.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());beam.renderOrder=3;scene.add(beam);
}
