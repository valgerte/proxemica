import { PARTICLE_COLOR, MARK } from "./particle-color.js";
import { createScanCloud, paintReveal, updateScanActivity } from './lidar.js';
import { architectureGradient } from './palette.js';
import { createIntroVortex } from './intro-vortex.js';
import * as THREE from 'three';

export const PARTS=['Стены','Поверхность стен','Потолок','Пол','Колонны','Скульптуры'];
const GEOMETRY_NAMES=['Дальние стены','Боковые стены','Своды','Пол','Передние колонны','Входной портал','Центральный купол','Башни','Мосты и скульптуры'];
export const TRACE_BY_GEOMETRY=[0,1,2,3,4,4,5,5,5];
const clamp=THREE.MathUtils.clamp;
const signalDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z,a.w-b.w);
const signalValue=db=>Number.isFinite(db)?clamp((db+70)/52,0,1):0;

export class World{
  constructor(canvas,onSelect,onHover=()=>{}){
    this.canvas=canvas;this.onSelect=onSelect;this.onHover=onHover;
    this.parts=[];this.revealOrder=[];this.geometryReady=false;this.entered=false;this.exterior=false;this.motionMedia=matchMedia('(prefers-reduced-motion: reduce)');this.reduce=this.motionMedia.matches;
    this.handleMotion=e=>{this.reduce=e.matches;this.dirty=true;};this.motionMedia.addEventListener?.('change',this.handleMotion);
    this.scene=new THREE.Scene();
    this.scene.fog=new THREE.FogExp2('#faf7f4',.0035);
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    this.renderer.setSize(innerWidth,innerHeight);
    this.renderer.toneMapping=THREE.NeutralToneMapping;this.renderer.toneMappingExposure=.94;
    this.camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.1,220);
    this.camera.position.set(0,13,48);this.target=new THREE.Vector3(0,7.8,-3);this.camera.lookAt(this.target);
    this.signal=new THREE.Vector4();this.signalTarget=new THREE.Vector4();
    this.yaw=0;this.pitch=0;this.zoom=1;this.hovered=null;this.selected=null;this.active=new Set();
    this.gradient=architectureGradient();
    this.base=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,visible:false});
    this.sounding=new Set();this.sampleLevel=0;
    this.quality=innerWidth<760?.55:1;this.detail=1;this.slowFrames=0;this.lastDetail=0;
    this.intro=createIntroVortex(this.gradient,this.renderer.getPixelRatio(),this.quality);this.scene.add(this.intro);this.introAlpha=1;
    this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();
    this.handleClick=e=>{
      if(!this.entered||this.dragged)return;
      const trace=this.hit(e);
      if(trace!==null)this.onSelect(trace);
    };
    this.handleDown=e=>{if(!this.entered||e.button!==0)return;this.drag={x:e.clientX,y:e.clientY};this.dragged=false;canvas.setPointerCapture?.(e.pointerId)};
    this.handleMove=e=>{
      if(!this.entered)return;
      if(this.drag){
        const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
        if(Math.abs(dx)+Math.abs(dy)>4||this.dragged){
          this.dragged=true;this.yaw-=dx*.006;this.pitch=clamp(this.pitch+dy*.004,-.55,.60);
          this.drag={x:e.clientX,y:e.clientY};this.dirty=true;
        }
      } else {
        const trace=this.hit(e);
        if(trace!==this.hovered){this.setHover(trace);this.onHover(trace);}
      }
    };
    this.handleUp=()=>{this.drag=null;};
    this.handleLeave=()=>{this.drag=null;this.setHover(null);this.onHover(null)};
    this.handleWheel=e=>{if(!this.entered)return;e.preventDefault();this.zoom=clamp(this.zoom*Math.exp(e.deltaY*.0011),.47,1.5);this.dirty=true;};
    for(const [type,handler] of [['click',this.handleClick],['pointerdown',this.handleDown],['pointermove',this.handleMove],['pointerup',this.handleUp],['pointercancel',this.handleLeave],['pointerleave',this.handleLeave],['wheel',this.handleWheel]]) canvas.addEventListener(type,handler,type==='wheel'?{passive:false}:undefined);
    this.handleResize=()=>{this.camera.aspect=innerWidth/innerHeight;this.renderer.setSize(innerWidth,innerHeight);this.measureStage();};
    window.addEventListener('resize',this.handleResize);
    if(typeof ResizeObserver!=="undefined"){this.stageObserver=new ResizeObserver(()=>this.measureStage());for(const node of document.querySelectorAll('#dock,.topbar'))this.stageObserver.observe(node);}
    this.measureStage();
    this.clock=new THREE.Clock();this.dirty=true;this.lastRender=-1;
    this.animate();
  }
  hit(e){
    this.pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
    this.ray.setFromCamera(this.pointer,this.camera);
    const meshes=this.revealOrder.flat().flatMap(p=>p.progress>.60?p.meshes:[]);
    const hit=this.ray.intersectObjects(meshes,false)[0];
    return hit?hit.object.userData.trace:null;
  }
  mesh(g,geo,x=0,y=0,z=0,scale){
    const m=new THREE.Mesh(geo,this.base);m.position.set(x,y,z);
    if(scale)m.scale.set(...scale);g.add(m);return m;
  }
  column(g,x,z,h=9){
    const pts=[];for(let i=0;i<=24;i++){const y=i/24*h,r=.3+.35*Math.exp(-y*2)+.5*(y/h)**7;pts.push(new THREE.Vector2(r,y))}
    this.mesh(g,new THREE.LatheGeometry(pts,28),x,0,z);this.mesh(g,new THREE.CylinderGeometry(.8,.92,.3,32),x,.15,z);
  }
  arch(g,x,z,w=5,h=9,rotation=0){
    const pts=[];for(let i=0;i<=40;i++){const a=Math.PI-i/40*Math.PI;pts.push(new THREE.Vector3(Math.cos(a)*w/2,h-w/2+Math.sin(a)*w/2,0))}
    const m=this.mesh(g,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),48,.27,12,false),x,0,z);m.rotation.y=rotation;
  }
  build(){
    for(let i=0;i<9;i++){
      const solid=new THREE.Group();solid.userData.part=i;solid.name=GEOMETRY_NAMES[i];this.scene.add(solid);
      this.parts.push({solid,progress:0,target:0,trace:TRACE_BY_GEOMETRY[i]});
    }
    const g=this.parts.map(p=>p.solid);
    // Architectural masses keep the original arched silhouette. Real surfaces
    // are added as wall plates and horizontal courses, leaving window openings.
    for(const x of [-4,0,4]){this.arch(g[0],x,-13,x===0?5:3,10);if(x!==0){this.column(g[0],x-1.5,-13,8.5);this.column(g[0],x+1.5,-13,8.5)}}
    for(const x of [-6.6,-2.6,2.6,6.6])this.mesh(g[0],new THREE.BoxGeometry(.85,8.6,.6),x,4.3,-13);
    this.mesh(g[0],new THREE.BoxGeometry(14,1.12,.64),0,9.85,-13);
    for(const x of [-6,6])for(const z of [-10,-4,2]){
      this.column(g[1],x,z);this.arch(g[1],x,z+3,6,9,Math.PI/2);
      this.mesh(g[1],new THREE.BoxGeometry(.48,1.55,5.75),x,.78,z+3);
      this.mesh(g[1],new THREE.BoxGeometry(.48,1,5.75),x,8.94,z+3);
    }
    for(const z of [-12,-6,0,6])this.arch(g[2],0,z,12,12);
    for(const x of [-3,3]){
      const p=[];for(let i=0;i<=30;i++)p.push(new THREE.Vector3(x,11.5,-13+i/30*19));
      this.mesh(g[2],new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p),32,.18,10,false));
    }
    // A shell follows the arches, with intervening open strips for the digital scan.
    for(let i=0;i<9;i++){
      const x=-5.4+i*1.35,y=5.8+Math.sqrt(Math.max(0,36-x*x));
      const m=this.mesh(g[2],new THREE.BoxGeometry(1.05,.17,18.3),x,y,-3);
      m.rotation.z=-Math.asin(x/6)*.8;
    }
    this.mesh(g[3],new THREE.BoxGeometry(14,.3,22),0,-.3,-3);
    const platformGroup=new THREE.Group();this.scene.add(platformGroup);platformGroup.userData.trace=3;
    this.platform={solid:platformGroup,progress:0,target:0,trace:3};
    for(let i=0;i<3;i++)this.mesh(platformGroup,new THREE.CylinderGeometry(3-i*.35,3-i*.35,.15,64),0,i*.15,-7);
    for(const x of [-6,6])this.column(g[4],x,6,10);
    this.arch(g[5],0,8,12,12);
    for(const x of [-6.4,6.4])this.column(g[5],x,8,10);
    for(const z of [8.4,8.8])this.arch(g[5],0,z,12.5,12.3);
    const dome=this.mesh(g[6],new THREE.SphereGeometry(6.6,48,24,0,Math.PI*2,0,Math.PI/2),0,11,-3);
    dome.scale.y=.85;
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2;this.column(g[6],Math.cos(a)*5.8,-3+Math.sin(a)*5.8,11)}
    for(const x of [-9,9])for(const z of [-7,6]){
      const h=z<0?15:11;
      for(let i=0;i<8;i++){const a=i/8*Math.PI*2;this.column(g[7],x+Math.cos(a)*1.6,z+Math.sin(a)*1.6,h)}
      this.mesh(g[7],new THREE.SphereGeometry(2.2,32,16,0,Math.PI*2,0,Math.PI/2),x,h,z);
      this.mesh(g[7],new THREE.SphereGeometry(.35,16,12),x,h+2.6,z);
    }
    for(const side of [-1,1]){
      const bridge=new THREE.Group();g[8].add(bridge);
      for(let i=0;i<3;i++){this.arch(bridge,side*(11+i*6),8,6,1.2);this.mesh(bridge,new THREE.BoxGeometry(6,.3,3),side*(11+i*6),1.5,8)}
      // Original abstract mineral sculptures, on either side of the central floor.
      const sculpture=this.mesh(g[8],new THREE.IcosahedronGeometry(1.5,1),side*3.1,2.0,-7,[.68,1.5,.7]);
      sculpture.rotation.set(.18,side*.4,.26*side);
      this.mesh(g[8],new THREE.CylinderGeometry(.9,1.1,.24,8),side*3.1,.45,-7);
    }
    const [back,sides,ceiling,ground,front,portal,domePart,towers,bridges]=this.parts;
    this.revealOrder=[[back],[sides],[ceiling],[ground,this.platform],[front,portal],[domePart,towers,bridges]];
    this.scene.updateMatrixWorld(true);
    for(const part of this.revealOrder.flat()){
      part.meshes=[];part.solid.traverse(o=>{if(o.isMesh){o.userData.trace=part.trace;part.meshes.push(o)}});
      part.points=createScanCloud(part.meshes,this.renderer?.getPixelRatio(),this.gradient,this.quality??1);
      this.scene.add(part.points);paintReveal(part);
    }
    if(this.renderer){this.makeAtmosphere();this.makeContactShadow();}
    this.geometryReady=true;
  }
  makeAtmosphere(){
    const coords=[];
    for(let i=0;i<1800*this.quality;i++){
      coords.push(Math.sin(i*12.23)*26,Math.sin(i*4.73)*17+7,Math.sin(i*2.39)*14-6);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
    const material=new THREE.ShaderMaterial({
      depthWrite:false,transparent:true,uniforms:{time:{value:0}},
      vertexShader:`
        uniform float time;
        ${PARTICLE_COLOR}
        varying vec3 tint;
        varying float glyph; varying vec3 v;
        void main(){
          glyph=fract(position.x*71.); float t=time*(.12+.05*sin(position.z))+position.z;
          v=position+vec3(3.*cos(t+.12*position.y),2.6*sin(t+.2*position.x),2.*sin(t));
          tint=pigment(v);vec4 mv=modelViewMatrix*vec4(v,1.);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(215./max(5.,-mv.z),3.5,10.);
        }`,
      fragmentShader:`
        varying float glyph; varying vec3 v;
        ${MARK}
        varying vec3 tint;
        void main(){
          float a=mark(gl_PointCoord,glyph);
          gl_FragColor=vec4(tint,a*.68);
          #include <colorspace_fragment>
        }`
    });
    this.atmosphere=new THREE.Points(geometry,material);this.scene.add(this.atmosphere);this.atmosphere.visible=false;
  }
  makeContactShadow(){
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      uniforms:{amount:{value:0}},vertexShader:"varying vec2 vUV; void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader:"uniform float amount;varying vec2 vUV;void main(){float a=1.0-smoothstep(.12,.49,length((vUV-.5)*vec2(.9,1.0)));gl_FragColor=vec4(.42,.35,.31,a*amount);}"});
    this.shadow=new THREE.Mesh(new THREE.PlaneGeometry(34,30),material);
    this.shadow.rotation.x=-Math.PI/2;this.shadow.position.set(0,-.52,-3);
    this.shadow.visible=false;this.scene.add(this.shadow);
  }
  setParts(indices){
    for(const part of this.revealOrder.flat())part.target=this.entered&&indices.includes(part.trace)?1:0;
    this.dirty=true;
  }
  setSignal(levels,sounding=[]){
    if(!this.signalTarget)return;
    const nextSounding=new Set(sounding);
    if(nextSounding.size!==this.sounding.size||sounding.some(trace=>!this.sounding.has(trace)))this.dirty=true;
    this.sounding=nextSounding;
    this.sampleLevel=this.reduce?0:signalValue(levels?.samples);
    if(this.reduce)return;
    const next=new THREE.Vector4(signalValue(levels?.bass),signalValue(levels?.mid),signalValue(levels?.high),signalValue(levels?.master));
    if(signalDistance(next,this.signalTarget)>.015){this.signalTarget.copy(next);this.dirty=true;}
  }
  setHover(trace){this.hovered=trace;this.dirty=true;}
  setSelection(trace,active=[]){this.selected=trace;this.active=new Set(active);this.dirty=true;}
  enter(){if(this.renderer&&!this.geometryReady)this.build();this.entered=true;if(this.atmosphere)this.atmosphere.visible=true;if(this.camera)this.measureStage();this.dirty=true;}
  leave(){this.entered=false;this.setParts([]);this.signalTarget?.set(0,0,0,0);this.sounding=new Set();this.sampleLevel=0;if(this.atmosphere)this.atmosphere.visible=false;if(this.camera)this.measureStage();}
  wide(value){this.exterior=value;this.zoom=1;this.yaw=0;this.pitch=0;this.dirty=true;}
  dispose(){
    cancelAnimationFrame(this.frame);
    for(const [type,handler] of [['click',this.handleClick],['pointerdown',this.handleDown],['pointermove',this.handleMove],['pointerup',this.handleUp],['pointercancel',this.handleLeave],['pointerleave',this.handleLeave],['wheel',this.handleWheel]])this.canvas.removeEventListener(type,handler);
    window.removeEventListener('resize',this.handleResize);this.motionMedia?.removeEventListener?.('change',this.handleMotion);this.stageObserver?.disconnect();
    this.scene.traverse(o=>{o.geometry?.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m?.dispose()});this.base.dispose();this.renderer.dispose();
  }
  measureStage(){
    // Frame the architecture in the area above the permanent dock, not underneath it.
    // The optional detail tray deliberately overlays the stage without changing camera scale.
    const dockGrid=document.querySelector("#dock"),header=document.querySelector(".topbar");
    const dockTop=this.entered?(dockGrid?.getBoundingClientRect().top||innerHeight-100):innerHeight;
    const top=this.entered?Math.max(58,header?.getBoundingClientRect().bottom||58):0;
    this.stageHeight=Math.max(150,dockTop-top);const stageCenter=(top+dockTop)/2;
    const offset=Math.round(innerHeight/2-stageCenter);
    const stageKey=innerWidth+":"+innerHeight+":"+offset;
    if(stageKey!==this.lastStageKey){
      this.camera.setViewOffset(innerWidth,innerHeight,0,offset,innerWidth,innerHeight);
      this.lastStageKey=stageKey;this.dirty=true;
    }
    this.dirty=true;
  }
  animate(){
    this.frame=requestAnimationFrame(()=>this.animate());
    const rawDt=this.clock.getDelta(),dt=Math.min(.09,rawDt),time=this.clock.elapsedTime;
    if(!this.reduce&&this.entered){
      this.slowFrames=rawDt>.055?this.slowFrames+1:Math.max(0,this.slowFrames-2);
      if(this.slowFrames>14&&time-this.lastDetail>2&&this.detail>.58){
        this.detail=Math.max(.56,this.detail*.8);this.lastDetail=time;this.slowFrames=0;
        const dpr=Math.max(.8,this.renderer.getPixelRatio()*.84);this.renderer.setPixelRatio(dpr);
        for(const part of this.revealOrder.flat())part.points.material.uniforms.pixelRatio.value=dpr;
        if(this.intro)this.intro.material.uniforms.pixelRatio.value=dpr;
        this.dirty=true;
      }
    }
    if(this.intro){
      const target=this.entered?0:1, old=this.introAlpha;
      this.introAlpha=this.reduce?target:THREE.MathUtils.lerp(old,target,1-Math.exp(-dt*5));
      if(Math.abs(this.introAlpha-target)<.003)this.introAlpha=target;
      this.intro.visible=this.introAlpha>.003;
      this.intro.material.uniforms.opacity.value=this.introAlpha;
      this.intro.material.uniforms.time.value=this.reduce?0:time;
      const ready=Boolean(this.gradient?.image);
      if(old!==this.introAlpha||this.intro.visible&&(!this.reduce||ready!==this.introGradientReady))this.dirty=true;
      this.introGradientReady=ready;
    }
    let earlierPending=false;
    for(const batch of this.revealOrder){
      const growing=batch.some(p=>p.target>p.progress);
      for(const part of batch){
        const remaining=part.target-part.progress;
        if(remaining!==0&&!(remaining>0&&earlierPending)){
          const duration=this.reduce ? .04 : remaining>0 ? 5.5 : 2.1;
          const step=dt/duration;
          part.progress=Math.abs(remaining)<=step?part.target:part.progress+Math.sign(remaining)*step;
          paintReveal(part);this.dirty=true;
        }
      }
      earlierPending||=growing;
    }
    for(const part of this.revealOrder.flat()){
      const active=this.active.has(part.trace);
      const pulse=this.sounding.has(part.trace)?Math.max(.24,this.sampleLevel):0;
      if(updateScanActivity(part,active,pulse,dt,this.reduce))this.dirty=true;
    }
    if(this.entered && this.atmosphere){
      this.atmosphere.material.uniforms.time.value=this.reduce?0:time;
      if(!this.reduce)this.dirty=true;
    }
    if(signalDistance(this.signal,this.signalTarget)>.005){this.signal.lerp(this.signalTarget,1-Math.exp(-dt*5));this.dirty=true;}
    const aspect=this.camera.aspect;
    const scale=Math.max(1,innerHeight/(this.stageHeight??innerHeight)*.71, .86/aspect);
    const distance=(this.exterior?58:42)*scale*this.zoom;
    const dest=new THREE.Vector3(this.exterior?distance*.37:0,7.8+distance*.115,distance);
    dest.applyAxisAngle(new THREE.Vector3(0,1,0),this.yaw);dest.y+=this.pitch*25;
    const look=new THREE.Vector3(0,7.8,-3);
    const easing=this.reduce?1:1-Math.exp(-dt*2.5);
    if(this.camera.position.distanceToSquared(dest)>.0001||this.target.distanceToSquared(look)>.0001){
      this.camera.position.lerp(dest,easing);this.target.lerp(look,easing);this.camera.lookAt(this.target);this.dirty=true;
    }
    if(this.dirty&&time-this.lastRender>=1/25){
      for(const part of this.revealOrder.flat()){
        const focus=part.trace===this.hovered?1:part.trace===this.selected ? .56 : this.active.has(part.trace) ? .18 : 0;
        const u=part.points.material.uniforms;
        const count=part.points.geometry.attributes.position.count;
        part.points.geometry.setDrawRange(0,Math.max(1,Math.floor(count*this.detail*(this.exterior ? .84 : 1))));
        u.audio.value.copy(this.signal).multiplyScalar(u.pulse.value);
        u.highlight.value=focus;u.time.value=this.reduce?0:time;
      }
      this.canvas.dataset.material="points";
      this.canvas.dataset.activeTraces=[...this.active].sort().join(",");
      this.canvas.dataset.traceActivity=this.revealOrder.map(batch=>batch[0].points.material.uniforms.activity.value.toFixed(2)).join(",");
      this.canvas.dataset.intro=String(Boolean(this.intro?.visible));
      this.canvas.dataset.built=String(this.revealOrder.filter(batch=>batch.every(p=>p.progress===1)).length);
      this.canvas.dataset.flight=String(Math.max(0,...this.revealOrder.flat().filter(p=>p.target>p.progress).map(p=>p.progress)).toFixed(3));
      if(this.shadow){const amount=Math.max(...this.revealOrder.flat().map(p=>p.progress));this.shadow.visible=amount>.45;this.shadow.material.uniforms.amount.value=amount*.12;}
      this.renderer.render(this.scene,this.camera);this.dirty=false;this.lastRender=time;
    }
  }
}
