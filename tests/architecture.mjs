import assert from 'node:assert/strict';
import * as THREE from 'three';
import {World,PARTS} from '../src/scene.js';
import {paintReveal, SCAN_ONLY} from '../src/lidar.js';
const w=Object.create(World.prototype);w.scene=new THREE.Scene();w.base=new THREE.MeshPhysicalMaterial();w.parts=[];w.build();assert.equal(w.parts.length,9);assert.equal(new Set(w.parts.map(p=>p.solid.uuid)).size,9);
for(const [i,p] of w.parts.entries()){assert.equal(p.solid.userData.part,i);assert.equal(typeof p.solid.name,"string");assert.ok(p.points.geometry.attributes.position.count>0);assert.equal(p.solid.visible,false);p.solid.traverse(o=>{if(o.isMesh){for(const value of o.geometry.attributes.position.array)assert.ok(Number.isFinite(value))}})}
const ids=w.parts.map(p=>p.solid.uuid);
w.setParts([0,2]);
assert.ok(w.parts.every(part => part.target === 0), "Restored samples must stay hidden before entry");
w.enter();
w.setParts([0,2]);assert.equal(w.parts[0].target,1);assert.equal(w.parts[1].target,1);assert.equal(w.parts[3].target,1);assert.equal(w.parts[2].target,0);
w.setParts([0,1,2,3,4,5]);assert.ok(w.parts.every(p=>p.target===1));assert.equal(w.platform.target,1);
w.setParts([3]);assert.ok(w.parts.every(p=>p.target===0));assert.equal(w.platform.target,1);
assert.deepEqual(w.parts.map(p=>p.solid.uuid),ids);
console.log("PASS: six trace assignments, all geometry revealed, independent removal");
const wall = w.parts[0];
let priorSweep = -1;
for (const [progress, dots, glass] of [[0, false, false], [0.2, true, false], [SCAN_ONLY, true, false], [0.65, true, true], [1, false, true]]) {
  wall.progress = progress;
  paintReveal(wall);
  assert.equal(wall.points.visible, dots);
  assert.equal(wall.solid.visible, glass);
  const sweep = wall.points.material.uniforms.sweep.value;
  assert.ok(sweep >= priorSweep);
  priorSweep = sweep;
}
assert.ok(priorSweep > 1, 'Beam must clear the top before the cloud is replaced');
