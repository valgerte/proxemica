import { createScanCloud, paintReveal, SCAN_ONLY } from './lidar.js';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
export const PARTS=['Дальние стены','Окна и опоры','Своды','Пол и площадка','Передние колонны','Входной портал','Центральный купол','Башни','Мосты'];
export class World{
 constructor(canvas,onSelect){this.canvas=canvas;this.onSelect=onSelect;this.parts=[];this.entered=false;this.exterior=false;this.reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;this.scene=new THREE.Scene();this.environmentGroup=new THREE.Group();this.environmentGroup.name="Sky and clouds — permanent";this.scene.add(this.environmentGroup);this.scene.fog=new THREE.FogExp2('#f5c5be',.009);this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));this.renderer.setSize(innerWidth,innerHeight);this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.35;this.camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.1,250);this.camera.position.set(0,6,-8);this.target=new THREE.Vector3(0,6,-12);const pm=new THREE.PMREMGenerator(this.renderer),room=new RoomEnvironment();this.env=pm.fromScene(room).texture;this.scene.environment=this.env;room.dispose();pm.dispose();this.scene.add(new THREE.HemisphereLight('#fff5e4','#b47899',3));const light=new THREE.DirectionalLight('#ffe5ca',5);light.position.set(-12,20,10);this.scene.add(light);const fill=new THREE.DirectionalLight('#c5ccff',2);fill.position.set(14,10,-8);this.scene.add(fill);this.base=new THREE.MeshPhysicalMaterial({color:'#f6bcae',metalness:.12,roughness:.13,transmission:.45,thickness:1.1,ior:1.45,clearcoat:1,iridescence:.6,iridescenceIOR:1.3,side:THREE.DoubleSide,transparent:true});this.core=new THREE.Group();this.core.position.set(0,6,-12);const shape=new THREE.Shape();for(let i=0;i<=160;i++){const a=i/160*Math.PI*2,r=1.25+.27*Math.cos(a*4),x=Math.cos(a)*r,y=Math.sin(a)*r;i?shape.lineTo(x,y):shape.moveTo(x,y)}const coreMesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.36,bevelEnabled:true,bevelSegments:8,steps:1,bevelSize:.23,bevelThickness:.25,curveSegments:64}),this.base.clone());coreMesh.material.color.set('#f9c4c1');coreMesh.material.transmission=.8;coreMesh.position.z=-.18;this.core.add(coreMesh);this.scene.add(this.core);this.clouds();this.build();this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();canvas.addEventListener('click',e=>{if(!this.entered)return;this.pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);this.ray.setFromCamera(this.pointer,this.camera);const hit=this.ray.intersectObjects(this.parts.flatMap(p=>p.progress>.6?p.solid.children:[]),true)[0];if(hit){let o=hit.object;while(o.parent&&!o.userData.part&&o.userData.part!==0)o=o.parent;this.onSelect(o.userData.part)}});window.addEventListener('resize',()=>{this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight)});this.clock=new THREE.Clock();this.animate()}
 mesh(g,geo,x=0,y=0,z=0,scale){const m=new THREE.Mesh(geo,this.base.clone());m.position.set(x,y,z);if(scale)m.scale.set(...scale);g.add(m);return m}
 column(g,x,z,h=9){const pts=[];for(let i=0;i<=24;i++){const y=i/24*h,r=.3+.35*Math.exp(-y*2)+.5*(y/h)**7;pts.push(new THREE.Vector2(r,y))}this.mesh(g,new THREE.LatheGeometry(pts,28),x,0,z);this.mesh(g,new THREE.CylinderGeometry(.8,.92,.3,40),x,.15,z)}
 arch(g,x,z,w=5,h=9,rotation=0){const pts=[];for(let i=0;i<=40;i++){const a=Math.PI-i/40*Math.PI;pts.push(new THREE.Vector3(Math.cos(a)*w/2,h-w/2+Math.sin(a)*w/2,0))}const m=this.mesh(g,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),48,.27,12,false),x,0,z);m.rotation.y=rotation}
 build(){for(let i=0;i<9;i++){const solid=new THREE.Group();solid.userData.part=i;solid.name=PARTS[i];this.scene.add(solid);this.parts.push({solid,progress:0,target:0})}const g=this.parts.map(p=>p.solid);
 for(const x of [-4,0,4]){this.arch(g[0],x,-13,x===0?5:3,10);if(x!==0){this.column(g[0],x-1.5,-13,8.5);this.column(g[0],x+1.5,-13,8.5)}}
 for(const x of [-6,6])for(const z of [-10,-4,2]){this.column(g[1],x,z);this.arch(g[1],x,z+3,6,9,Math.PI/2)}
 for(const z of [-12,-6,0,6])this.arch(g[2],0,z,12,12);
 for(const x of [-3,3]){const p=[];for(let i=0;i<=30;i++)p.push(new THREE.Vector3(x,11.5,-13+i/30*19));this.mesh(g[2],new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p),32,.18,10,false))}
 const floor=this.mesh(g[3],new THREE.BoxGeometry(14,.3,22),0,-.3,-3);floor.material.roughness=.09;floor.material.transmission=.1;
 const platformGroup = new THREE.Group();
 g[3].add(platformGroup);
 this.platform = { solid: platformGroup, progress: 0, target: 0 };
 for (let i = 0; i < 3; i++) {
   this.mesh(platformGroup, new THREE.CylinderGeometry(3-i*.35,3-i*.35,.15,80), 0, i*.15, -7);
 }
 for(const x of [-6,6])this.column(g[4],x,6,10);this.arch(g[5],0,8,12,12);for(const x of [-6.4,6.4])this.column(g[5],x,8,10);for(const z of [8.4,8.8])this.arch(g[5],0,z,12.5,12.3);
 const dome=this.mesh(g[6],new THREE.SphereGeometry(6.6,48,24,0,Math.PI*2,0,Math.PI/2),0,11,-3);dome.scale.y=.85;for(let i=0;i<12;i++){const a=i/12*Math.PI*2;this.column(g[6],Math.cos(a)*5.8,-3+Math.sin(a)*5.8,11)}
 for(const x of [-9,9])for(const z of [-7,6]){const h=z<0?15:11;for(let i=0;i<8;i++){const a=i/8*Math.PI*2;this.column(g[7],x+Math.cos(a)*1.6,z+Math.sin(a)*1.6,h)}this.mesh(g[7],new THREE.SphereGeometry(2.2,32,16,0,Math.PI*2,0,Math.PI/2),x,h,z);this.mesh(g[7],new THREE.SphereGeometry(.35,16,12),x,h+2.6,z)}
 for(const side of [-1,1]){const bridge=new THREE.Group();g[8].add(bridge);for(let i=0;i<3;i++){this.arch(bridge,side*(11+i*6),8,6,1.2);this.mesh(bridge,new THREE.BoxGeometry(6,.3,3),side*(11+i*6),1.5,8)}}
 const [back, sides, ceiling, ground, front, portal, domePart, towers, bridges] = this.parts;
 this.revealOrder = [[back, sides], [ceiling], [ground], [this.platform], [front, portal], [domePart, towers, bridges]];
 this.scene.updateMatrixWorld(true);
 for (const batch of this.revealOrder) {
   for (const part of batch) {
     part.meshes = [];
     part.solid.traverse(object => {
       if (object.isMesh && (part !== ground || object.parent !== platformGroup)) part.meshes.push(object);
     });
     part.points = createScanCloud(part.meshes, this.renderer?.getPixelRatio());
     this.scene.add(part.points);
     paintReveal(part);
   }

   // Adjacent wall pieces share one world-space scan plane.
   const low = Math.min(...batch.map(part => part.points.geometry.boundingBox.min.y));
   const high = Math.max(...batch.map(part => part.points.geometry.boundingBox.max.y));
   for (const part of batch) {
     part.points.material.uniforms.baseY.value = low;
     part.points.material.uniforms.height.value = Math.max(high - low, 0.001);
   }
 }
 }

 clouds(){const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),gr=ctx.createRadialGradient(64,64,2,64,64,64);gr.addColorStop(0,'rgba(255,248,234,.7)');gr.addColorStop(.45,'rgba(255,227,216,.35)');gr.addColorStop(1,'rgba(255,224,216,0)');ctx.fillStyle=gr;ctx.fillRect(0,0,128,128);const tex=new THREE.CanvasTexture(c);let seed=77;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};for(let i=0;i<110;i++){const m=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,color:i%3?'#fff0df':'#f1b4c0',opacity:.7});const s=new THREE.Sprite(m);s.position.set((rand()-.5)*130,-3-rand()*7,(rand()-.5)*110);const r=10+rand()*22;s.scale.set(r,r*.55,1);this.environmentGroup.add(s)}this.canvas.style.background='radial-gradient(ellipse at 20% 22%,#fff1db 0%,#f6c8bb 35%,#eab4c1 75%,#d6b6d0 100%)'}
 setParts(indices){
   this.parts.forEach((part, index) => {
     part.target = this.entered && indices.includes(index) ? 1 : 0;
   });
   this.platform.target = this.parts[3].target;
 }
 enter(){this.entered=true}
 wide(value){this.exterior=value}
 demo(stage){this.entered=true;this.exterior=stage>=7;this.parts.forEach(p=>p.target=0);if(stage===2){this.parts[0].target=SCAN_ONLY;this.parts[1].target=SCAN_ONLY}if(stage>=3){this.parts[0].target=1;this.parts[1].target=1}if(stage===4)this.parts[2].target=SCAN_ONLY;if(stage>=5){this.parts[2].target=1;this.parts[3].target=1}this.platform.target=this.parts[3].target;if(stage>=6){this.parts[4].target=1;this.parts[5].target=1}if(stage>=7)this.parts.slice(6).forEach(p=>p.target=1);this.demoStage=stage}
 hasDemoSoundCue(stage) {
   switch (stage) {
     case 2: return this.parts[0].points.visible;
     case 3: return this.parts[0].solid.visible;
     case 4: return this.parts[2].points.visible;
     case 5: return this.parts[3].progress > 0;
     case 6: return this.parts[4].progress > 0;
     case 7: return this.parts[6].progress > 0;
     case 8: return this.camera.position.x > 0.25;
     default: return false;
   }
 }
 animate(){
   this.frame = requestAnimationFrame(() => this.animate());
   const dt = this.clock.getDelta();
   const time = this.clock.elapsedTime;

   const cameraReady = this.reduce || this.camera.position.z >= 12.5;
   let earlierPartsPending = !cameraReady;
   for (const batch of this.revealOrder) {
     const batchPending = batch.some(part => part.target > part.progress);
     for (const part of batch) {
       const remaining = part.target - part.progress;
       if (remaining === 0 || (remaining > 0 && earlierPartsPending)) continue;
       const duration = this.reduce ? 0.1 : remaining > 0 ? 8.5 : 3.5;
       const step = dt / duration;
       part.progress = Math.abs(remaining) <= step
         ? part.target
         : part.progress + Math.sign(remaining) * step;
       paintReveal(part);
     }
     earlierPartsPending ||= batchPending;
   }
   const outside = this.exterior && (!this.demoStage || this.parts[5].progress === 1);
   const dest=!this.entered?new THREE.Vector3(0,6,-7):outside?(this.demoStage===7?new THREE.Vector3(0,7,22):new THREE.Vector3(25,16,45)):new THREE.Vector3(0,5.5,15);this.camera.position.lerp(dest,this.reduce?1:1-Math.exp(-dt*.65));const look=this.entered&&outside?new THREE.Vector3(0,6,-2):new THREE.Vector3(0,6,-12);this.target.lerp(look,1-Math.exp(-dt*.65));this.camera.lookAt(this.target);this.core.rotation.z=this.reduce?0:Math.sin(time*.35)*.025;this.renderer.render(this.scene,this.camera)}
}
