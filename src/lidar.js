import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

export const SCAN_ONLY = 0.42;
const SCAN_TAIL = 0.078;

export function createScanCloud(meshes, pixelRatio = 1) {
  const vertices = [];
  const point = new THREE.Vector3();
  const extent = new THREE.Vector3();
  const bounds = new THREE.Box3();
  let seed = 127363;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const mesh of meshes) {
    bounds.setFromObject(mesh).getSize(extent);
    const { x, y, z } = extent;
    const count = THREE.MathUtils.clamp(Math.round((x * y + x * z + y * z) * 18), 90, 3000);
    const sampler = new MeshSurfaceSampler(mesh).setRandomGenerator(random).build();
    for (let i = 0; i < count; i++) {
      sampler.sample(point);
      point.applyMatrix4(mesh.matrixWorld);
      vertices.push(point.x, point.y, point.z);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      sweep: { value: -0.02 },
      pixelRatio: { value: pixelRatio },
      opacity: { value: 0 },
      baseY: { value: min.y },
      height: { value: Math.max(max.y - min.y, 0.001) },
    },
    vertexShader: `
      uniform float sweep;
      uniform float pixelRatio;
      uniform float baseY;
      uniform float height;
      varying float pointVisibility;
      varying float beam;
      void main() {
        float age = sweep - clamp((position.y - baseY) / height, 0.0, 1.0);
        pointVisibility = smoothstep(0.0, 0.018, age);
        float beamDistance = (age - 0.034) / 0.015;
        beam = exp(-beamDistance * beamDistance) * pointVisibility;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float dotSize = clamp(32.0 / max(1.0, -mv.z), 1.85, 3.4);
        gl_PointSize = (dotSize + beam * 2.45) * pixelRatio;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying float pointVisibility;
      varying float beam;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float coverage = 1.0 - smoothstep(0.20, 0.5, radius);
        float alpha = coverage * pointVisibility * opacity * (0.73 + 0.27 * beam);
        if (alpha < 0.01) discard;
        vec3 color = mix(vec3(0.88, 0.49, 0.43), vec3(1.0, 0.99, 0.92), 0.32 + beam * 0.68);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.visible = false;
  return points;
}

export function paintReveal(part) {
  const { progress, points, solid, meshes } = part;
  const scanPhase = THREE.MathUtils.smoothstep(progress, 0, SCAN_ONLY);
  const sweep = THREE.MathUtils.lerp(-0.02, 1 + SCAN_TAIL, scanPhase);
  const glass = THREE.MathUtils.smootherstep(progress, 0.56, 0.96);
  const dots = (1 - glass) * THREE.MathUtils.smoothstep(progress, 0, 0.065);
  points.material.uniforms.sweep.value = sweep;
  points.material.uniforms.opacity.value = dots;
  points.visible = dots > 0 && sweep > 0;
  solid.visible = glass > 0;
  for (const mesh of meshes) mesh.material.opacity = glass;
}
