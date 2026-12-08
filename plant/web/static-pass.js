// Cache the fixed plant's colour and depth at a settled orthographic camera.
// The moving equipment is depth-tested against that image on each frame.
import * as T from './vendor/three.module.min.js';
export class StaticPass{
 constructor(renderer){
  this.renderer=renderer;this.size=new T.Vector2();this.key='';this.settled=0;
  this.target=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  this.target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  this.quad=new T.Scene();this.camera=new T.OrthographicCamera(-1,1,1,-1,.1,2);this.camera.position.z=1;
  const material=new T.ShaderMaterial({uniforms:{base:{value:this.target.texture},depthMap:{value:this.target.depthTexture}},
   blending:T.NoBlending,depthFunc:T.AlwaysDepth,depthWrite:true,
   vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`uniform sampler2D base;uniform sampler2D depthMap;varying vec2 uv0;
    void main(){gl_FragColor=texture2D(base,uv0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragDepth=texture2D(depthMap,uv0).r;}`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);quad.frustumCulled=false;this.quad.add(quad);
 }
 render(scene,camera){
  const r=this.renderer;r.getDrawingBufferSize(this.size);
  const mask=scene.children.filter(n=>n.userData.shell).map(n=>Number(n.visible)).join('');
  const key=mask+[this.size.x,this.size.y,...camera.matrixWorld.elements,...camera.projectionMatrix.elements].map(x=>x.toFixed(4)).join(',');
  if(key!==this.key){this.key=key;this.settled=0;this.ready=false;}
  if(this.settled++<2){r.render(scene,camera);return;}
  const staticNodes=scene.children.filter(n=>n.userData.fixed&&n.visible),moving=scene.children.filter(n=>!n.userData.fixed&&!n.isLight&&n.visible);
  if(!this.ready){
   this.target.setSize(this.size.x,this.size.y);
   for(const n of moving)n.visible=false;
   r.setRenderTarget(this.target);r.render(scene,camera);r.setRenderTarget(null);
   for(const n of moving)n.visible=true;this.ready=true;
  }
  r.autoClear=false;r.clear();r.render(this.quad,this.camera);
  for(const n of staticNodes)n.visible=false;
  r.render(scene,camera);
  for(const n of staticNodes)n.visible=true;r.autoClear=true;
 }
}
