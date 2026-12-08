// Orthographic fallback for workstations without WebGL. Static triangles and their
// depth buffer are retained between camera moves. Moving parts use the same meshes.
import {AdditiveBlending,Matrix4,Vector3} from './vendor/three.module.min.js';
import {fixtures} from './hall.js';
const textures=new WeakMap(),transformed=new WeakMap();
function texture(map){
 if(!map)return null;
 if(!textures.has(map)){const c=map.image,data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  textures.set(map,{data,w:c.width,h:c.height,rx:map.repeat.x,ry:map.repeat.y});}
 return textures.get(map);
}
const v=new Vector3(),matrix=new Matrix4(),instance=new Matrix4();
function faces(obj,world,out){
 const geom=obj.geometry,pos=geom.attributes.position,uv=geom.attributes.uv,idx=geom.index?.array,m=obj.material;
 const vertices=[],map=texture(m.map);
 for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(world);vertices.push([v.x,v.y,v.z,uv?.getX(i)||0,uv?.getY(i)||0]);}
 const hex=m.color?.getHex()??0xffffff,n=idx?idx.length:pos.count;
 const r=hex>>16,g=hex>>8&255,b=hex&255;
 for(let i=0;i<n;i+=3){
  const a=vertices[idx?idx[i]:i],p=vertices[idx?idx[i+1]:i+1],q=vertices[idx?idx[i+2]:i+2];
  const ux=p[0]-a[0],uy=p[1]-a[1],uz=p[2]-a[2],vx=q[0]-a[0],vy=q[1]-a[1],vz=q[2]-a[2];
  let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
  const beam=Math.max(0,-nx*.52+ny*.75+nz*.42),rim=Math.max(0,nx*.35+ny*.28-nz*.65);
  const light=m.emissive?.getHex()||m.isMeshBasicMaterial?1.12:.41+.76*beam+.26*rim;
  out.push({a,p,q,r:Math.min(255,r*light*(1+.065*beam)),g:Math.min(255,g*light),b:Math.min(255,b*light*(1+.09*rim)),map,add:m.blending===AdditiveBlending,double:m.side===2,offset:m.polygonOffset?-.00008:0});
 }
}
function collect(scene,fixed){
 const all=[];scene.updateMatrixWorld();
 scene.traverseVisible(o=>{
  if(!o.isMesh||Boolean(o.isInstancedMesh)!==fixed)return;
  if(o.isInstancedMesh){for(let j=0;j<o.count;j++){o.getMatrixAt(j,instance);matrix.multiplyMatrices(o.matrixWorld,instance);faces(o,matrix,all);}}
  else{
    let cached=transformed.get(o);
    const color=o.material.color?.getHex();
    if(!cached||cached.color!==color||!cached.matrix.equals(o.matrixWorld)){
      cached={matrix:o.matrixWorld.clone(),color,faces:[]};faces(o,o.matrixWorld,cached.faces);transformed.set(o,cached);
    }
    for(const f of cached.faces)all.push(f);
  }
 });return all;
}
function floorShadows(triangles){
 const c=document.createElement('canvas');c.width=512;c.height=384;const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#101820';ctx.beginPath();
 for(const f of triangles){
   if(Math.max(f.a[1],f.p[1],f.q[1])<.45)continue;
   for(const [i,a] of [f.a,f.p,f.q].entries()){
    const x=(a[0]+a[1]*.52+14)*18,z=(a[2]-a[1]*.39+11)*18;
    if(i===0)ctx.moveTo(x,z);else ctx.lineTo(x,z);
   }ctx.closePath();
 }
 ctx.fill('nonzero');
 const blurred=document.createElement('canvas');blurred.width=512;blurred.height=384;
 const b=blurred.getContext('2d',{willReadFrequently:true});b.filter='blur(2px)';b.drawImage(c,0,0);
 return b.getImageData(0,0,512,384).data;
}
export class SoftwareRenderer{
 constructor(canvas){this.domElement=canvas;this.ctx=canvas.getContext('2d',{alpha:true,willReadFrequently:true});this.shadowMap={};this.key='';this.time=0;}
 setPixelRatio(){}
 setSize(w,h){const d=Math.min(1.2,1350/w,850/h);this.w=this.domElement.width=Math.max(1,Math.round(w*d));this.h=this.domElement.height=Math.max(1,Math.round(h*d));this.key='';}
 render(scene,camera){
  if(!this.w||performance.now()-this.time<15)return false;this.time=performance.now();
  const w=this.w,h=this.h,ctx=this.ctx,mat=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements;
  const project=a=>[(mat[0]*a[0]+mat[4]*a[1]+mat[8]*a[2]+mat[12]+1)*w/2,(1-mat[1]*a[0]-mat[5]*a[1]-mat[9]*a[2]-mat[13])*h/2,mat[2]*a[0]+mat[6]*a[1]+mat[10]*a[2]+mat[14]];
  const mask=scene.children.filter(n=>n.userData.shell).map(n=>Number(n.visible)).join('');
  const key=mask+mat.map(x=>x.toFixed(5)).join();
  const draw=(triangles,pixels,depth)=>{
   const projected=this.projected;const point=a=>{if(!projected.has(a))projected.set(a,project(a));return projected.get(a);};
   for(const f of triangles){
    const a=point(f.a),p=point(f.p),q=point(f.q),ux=p[0]-a[0],uy=p[1]-a[1],vx=q[0]-a[0],vy=q[1]-a[1],det=ux*vy-uy*vx;
    if(Math.abs(det)<.10||(!f.double&&det>0))continue;
    const x0=Math.max(0,Math.floor(Math.min(a[0],p[0],q[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],p[0],q[0]))),
          y0=Math.max(0,Math.floor(Math.min(a[1],p[1],q[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],p[1],q[1])));
    const iz=1/det,du=vy*iz,dv=-uy*iz,zu=p[2]-a[2],zv=q[2]-a[2],map=f.map;
    for(let y=y0;y<=y1;y++){
     let u=((x0+.5-a[0])*vy-(y+.5-a[1])*vx)*iz,t=(ux*(y+.5-a[1])-uy*(x0+.5-a[0]))*iz;
     for(let x=x0,k=y*w+x0;x<=x1;x++,k++,u+=du,t+=dv){
      if(u<-.00001||t<-.00001||u+t>1.00001)continue;
      const z=a[2]+u*zu+t*zv+f.offset;if(z>depth[k]+.0000002)continue;
      let r=f.r,g=f.g,b=f.b,alpha=1;
      if(map){const sx=(f.a[3]+u*(f.p[3]-f.a[3])+t*(f.q[3]-f.a[3]))*map.rx;
       const sy=(1-f.a[4]-u*(f.p[4]-f.a[4])-t*(f.q[4]-f.a[4]))*map.ry;
       const at=4*(Math.floor((sy-Math.floor(sy))*map.h)*map.w+Math.floor((sx-Math.floor(sx))*map.w));
       alpha=map.data[at+3]/255;if(alpha<(f.add?.012:.38))continue;r*=map.data[at]/255;g*=map.data[at+1]/255;b*=map.data[at+2]/255;
      }
      if(this.shadow&&f.a[1]<.07&&f.a[1]>-.12&&f.p[1]===f.a[1]&&f.q[1]===f.a[1]){
       const wx=f.a[0]+u*(f.p[0]-f.a[0])+t*(f.q[0]-f.a[0]),wz=f.a[2]+u*(f.p[2]-f.a[2])+t*(f.q[2]-f.a[2]);
       const at=(Math.floor((wz+11)*18)*512+Math.floor((wx+14)*18))*4;
       const shade=(this.shadow[at+3]||0)/255;const pi=(at>>2)*3;r=r*(1-.43*shade)+(this.pool[pi]||0);g=g*(1-.36*shade)+(this.pool[pi+1]||0);b=b*(1-.25*shade)+(this.pool[pi+2]||0);
      }
      const j=k*4;
      if(f.add){pixels[j]=Math.min(255,pixels[j]+r*alpha);pixels[j+1]=Math.min(255,pixels[j+1]+g*alpha);pixels[j+2]=Math.min(255,pixels[j+2]+b*alpha);continue;}
      depth[k]=z;pixels[j]=r;pixels[j+1]=g;pixels[j+2]=b;pixels[j+3]=255;
     }
    }
   }
  };
  if(mask!==this.mask){this.mask=mask;this.staticFaces=collect(scene,true);this.shadow=floorShadows(this.staticFaces);
    if(!this.pool){this.pool=new Uint8Array(512*384*3);for(let z=0;z<384;z++)for(let x=0;x<512;x++){
      const at=(z*512+x)*3;for(const f of fixtures){const d=Math.hypot(x/18-14-f.aim[0],z/18-11-f.aim[2]),a=Math.max(0,1-d/3.25)**2;
        this.pool[at]+=a*(f.color>>16)*.19;this.pool[at+1]+=a*(f.color>>8&255)*.19;this.pool[at+2]+=a*(f.color&255)*.19;}
    }}
  }
  if(this.key!==key){
   this.key=key;this.projected=new WeakMap();ctx.clearRect(0,0,w,h);ctx.lineWidth=.6;ctx.strokeStyle='#617e872d';ctx.beginPath();
   for(let n=-60;n<=60;n+=2)for(const axis of [0,1]){
    const a=project(axis?[n,-1.25,-65]:[-65,-1.25,n]),b=project(axis?[n,-1.25,65]:[65,-1.25,n]);ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);}ctx.stroke();
   // Broad contact shadows beneath the plant and heavy equipment.
   const c=project([0,-1.2,0]);ctx.save();ctx.translate(c[0],c[1]);ctx.scale(w*.36,h*.26);
   const grad=ctx.createRadialGradient(0,0,.1,0,0,1);grad.addColorStop(0,'#060e16a6');grad.addColorStop(1,'#060e1600');
   ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();
   this.base=ctx.getImageData(0,0,w,h);this.zbase=new Float32Array(w*h).fill(Infinity);
   draw(this.staticFaces,this.base.data,this.zbase);this.picture=ctx.createImageData(w,h);this.depth=new Float32Array(w*h);
  }
  this.picture.data.set(this.base.data);this.depth.set(this.zbase);
  draw(collect(scene,false),this.picture.data,this.depth);ctx.putImageData(this.picture,0,0);
  ctx.save();ctx.globalCompositeOperation='lighter';
  scene.traverseVisible(light=>{
   if(!light.isSprite)return;const el=light.matrixWorld.elements,a=project([el[12],el[13],el[14]]);
   const radius=light.scale.x*w/(camera.right-camera.left)*.48,x=Math.round(a[0]),y=Math.round(a[1]);
   if(!(radius>0)||x<0||x>=w||y<0||y>=h||a[2]>this.depth[y*w+x]+.008)return;
   const c=light.material.color.getHex(),rgb=[c>>16,c>>8&255,c&255].join(',');ctx.globalAlpha=light.material.opacity;
   const g=ctx.createRadialGradient(x,y,0,x,y,radius);g.addColorStop(0,'rgba('+rgb+',.62)');g.addColorStop(.25,'rgba('+rgb+',.24)');g.addColorStop(1,'rgba('+rgb+',0)');
   ctx.fillStyle=g;ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  });
  ctx.restore();
 }
}
