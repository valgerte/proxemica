import { PARTICLE_COLOR } from "./particle-color.js";
import * as THREE from 'three';


// A spatial point cloud around the wordmark, independent of the microphone
// and of the six architectural traces. All motion is computed on the GPU.
export function createIntroVortex(gradient, pixelRatio = 1, quality = 1) {
  const count = Math.round(28500 * quality);
  const positions = new Float32Array(count * 3);
  const variations = new Float32Array(count * 4);
  let seed = 0x9e3779b9;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    positions.set([0, 7.8, -3], i * 3);
    variations.set([random(), random(), random(), random()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aOrbit', new THREE.BufferAttribute(variations, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { gradient: {value: gradient}, time: {value: 0}, opacity: {value: 1}, pixelRatio: {value: pixelRatio} },
    vertexShader: `
      attribute vec4 aOrbit;
      uniform float time, pixelRatio;
      varying vec3 vWorld;
      varying float vAlpha;
      void main() {
        float arm = floor(aOrbit.x * 3.0) * 2.0943951;
        float scatter = (aOrbit.y - .5) * 1.52;
        float r = 2.3 + 25.0 * pow(aOrbit.z, .83);
        float theta = arm + r * .24 + scatter + time * (.23 + .60/(r*.12+1.0));
        r *= 1.0 + .48*(1.0-smoothstep(0.,2.8,time));
        r += sin(time*.45 + aOrbit.w*6.283)*.8;
        vec3 p = position + vec3(cos(theta)*r*1.14, sin(theta)*r*.77, (aOrbit.w-.5)*8.0 + sin(theta*.8)*2.7);
        vWorld = p;
        vAlpha = (.55 + .45*aOrbit.w) * (1.0 - smoothstep(21.0,25.0,r));
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((58.0/max(4.0,-mv.z))*(.9+aOrbit.y*1.1),2.5,6.0)*pixelRatio;
      }`,
    fragmentShader: `
      uniform sampler2D gradient;
      uniform float opacity;
      varying vec3 vWorld;
      varying float vAlpha;
      ${PARTICLE_COLOR}
      void main() {
        float dotShape = 1.0-smoothstep(.22,.51,length(gl_PointCoord-.5));
        vec3 color = pigment(vWorld*.72);
        float alpha = dotShape * vAlpha * opacity * .98;
        if(alpha<.016)discard;
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const points = new THREE.Points(geometry,material);
  points.frustumCulled = false;
  points.name = 'Intro vortex';
  return points;
}
