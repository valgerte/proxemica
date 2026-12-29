import assert from 'node:assert/strict';
import * as THREE from 'three';
import {World,PARTS,TRACE_BY_GEOMETRY} from '../src/scene.js';
import {paintReveal,SCAN_ONLY} from '../src/lidar.js';
import {GRADIENT_GLSL} from '../src/palette.js';
import {createIntroVortex} from '../src/intro-vortex.js';
import {readFileSync} from 'node:fs';
const w=Object.create(World.prototype);w.scene=new THREE.Scene();w.base=new THREE.MeshPhysicalMaterial();w.parts=[];w.build();
assert.equal(w.parts.length,9);assert.equal(PARTS.length,6);
assert.equal(new Set(w.parts.map(p=>p.solid.uuid)).size,9);
assert.deepEqual(w.revealOrder.map(batch=>[...new Set(batch.map(p=>p.trace))]),[[0],[1],[2],[3],[4],[5]]);
for(const [i,p] of w.parts.entries()){
  assert.equal(p.solid.userData.part,i);assert.equal(p.trace,TRACE_BY_GEOMETRY[i]);
  assert.equal(typeof p.solid.name,'string');
  const geo=p.points.geometry;
  assert.ok(geo.attributes.position.count>0);
  assert.equal(geo.attributes.aStart.count,geo.attributes.position.count);
  assert.equal(geo.attributes.aVariation.count,geo.attributes.position.count);
  assert.ok(geo.attributes.position.count<=16000);
  assert.equal(p.solid.visible,false);
  const a=geo.attributes.position.array,b=geo.attributes.aStart.array;
  for(let n=0;n<a.length;n+=3)assert.ok(Math.hypot(a[n]-b[n],a[n+1]-b[n+1],a[n+2]-b[n+2])>=18-1e-4);
  for(const m of p.meshes){assert.equal(m.userData.trace,p.trace);assert.ok(m.material.userData.reveal);}
}
const ids=w.parts.map(p=>p.solid.uuid);
w.setParts([0,2]);assert.ok(w.parts.every(part=>part.target===0));
w.enter();w.setParts([0,2]);
assert.equal(w.parts[0].target,1);assert.equal(w.parts[1].target,0);assert.equal(w.parts[3].target,0);assert.equal(w.parts[2].target,1);
w.setParts([0,1,2,3,4,5]);assert.ok(w.parts.every(p=>p.target===1));assert.equal(w.platform.target,1);
w.setParts([3]);assert.equal(w.parts[3].target,1);assert.ok(w.parts.filter((_,i)=>i!==3).every(p=>p.target===0));assert.equal(w.platform.target,1);
assert.deepEqual(w.parts.map(p=>p.solid.uuid),ids);
const wall=w.parts[0];
for(const [progress,dots,solid] of [[0,false,false],[.2,true,false],[SCAN_ONLY,true,true],[.7,true,true],[1,true,true]]){
  wall.progress=progress;paintReveal(wall);assert.equal(wall.points.visible,dots);assert.equal(wall.solid.visible,solid);
  assert.equal(wall.points.material.uniforms.progress.value,progress);
  for(const mesh of wall.meshes)assert.equal(mesh.material.userData.reveal.value,progress);
}
w.leave();assert.ok(w.revealOrder.flat().every(p=>p.target===0));
const png=readFileSync(new URL('../src/textures/architecture-gradient.png',import.meta.url));
assert.equal(png.readUInt32BE(16),760);assert.equal(png.readUInt32BE(20),434);
assert.ok(GRADIENT_GLSL.includes('architectureUV'));
const intro=createIntroVortex(null,1,.5);
assert.equal(intro.geometry.attributes.position.count,2200);
assert.equal(intro.geometry.attributes.aOrbit.count,2200);
assert.ok(intro.material.vertexShader.includes('theta')&&intro.material.uniforms.opacity.value===1);
intro.geometry.dispose();intro.material.dispose();
console.log("PASS six ordered construction states, independent removal, flight origins, local growth, retained scan, source gradient, manual exit");
