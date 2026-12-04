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
      crystallize: { value: 0 },
      baseY: { value: min.y },
      height: { value: Math.max(max.y - min.y, 0.001) },
    },
    vertexShader: `
      uniform float sweep;
      uniform float pixelRatio;
      uniform float baseY;
      uniform float height;
      uniform float crystallize;
      varying float pointVisibility;
      varying float beam;
      varying float facet;
      void main() {
        float age = sweep - clamp((position.y - baseY) / height, 0.0, 1.0);
        pointVisibility = smoothstep(0.0, 0.018, age);
        float beamDistance = (age - 0.034) / 0.015;
        beam = exp(-beamDistance * beamDistance) * pointVisibility;
        facet = fract(abs(dot(position, vec3(7.31, 13.17, 3.91))));
        vec3 grid = floor(position / 0.18 + 0.5) * 0.18;
        float lock = smoothstep(0.0, 0.72, crystallize + facet * 0.25)
          * smoothstep(0.0, 0.14, crystallize);
        vec4 mv = modelViewMatrix * vec4(mix(grid, position, lock), 1.0);
        gl_Position = projectionMatrix * mv;
        float dotSize = clamp(49.0 / max(1.0, -mv.z), 2.5, 5.0);
        gl_PointSize = (dotSize + beam * 2.0 + lock * facet * 1.4) * pixelRatio;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying float pointVisibility;
      varying float beam;
      varying float facet;
      void main() {
        vec2 edge = abs(gl_PointCoord - 0.5);
        float coverage = 1.0 - smoothstep(0.42, 0.5, max(edge.x, edge.y));
        float alpha = coverage * pointVisibility * opacity * (0.55 + 0.25 * facet + 0.20 * beam);
        if (alpha < 0.01) discard;
        vec3 color = mix(vec3(.69,.43,.45), vec3(.76,.68,.80), smoothstep(.18,.75,facet));
        color = mix(color, vec3(.94,.76,.66), beam * .85);
        color = mix(color, vec3(.99,.92,.86), beam * smoothstep(.73,.98,facet));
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
  points.material.uniforms.crystallize.value = THREE.MathUtils.smoothstep(progress, SCAN_ONLY, 0.88);
  points.visible = dots > 0 && sweep > 0;
  solid.visible = glass > 0;
  for (const mesh of meshes) mesh.material.opacity = glass;
}
