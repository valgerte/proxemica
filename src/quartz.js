import { Color, DoubleSide, MeshPhysicalMaterial } from 'three';

export function createQuartzMaterial(template, polished = false) {
  const material = template.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.quartzScale = { value: polished ? 1.65 : 0.85 };
    shader.uniforms.quartzPeach = { value: new Color('#eeb794') };
    shader.uniforms.quartzRose = { value: new Color('#c58898') };
    shader.uniforms.quartzLavender = { value: new Color('#b8add7') };
    shader.uniforms.quartzMilk = { value: new Color('#f8dfd2') };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 quartzPosition;')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        quartzPosition = position + modelMatrix[3].xyz;
      `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 quartzPosition;
      uniform float quartzScale;
      uniform vec3 quartzPeach;
      uniform vec3 quartzRose;
      uniform vec3 quartzLavender;
      uniform vec3 quartzMilk;

      float quartzHash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.13, 0.37, 0.73));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float quartzNoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        vec3 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(quartzHash(i), quartzHash(i + vec3(1,0,0)), u.x),
              mix(quartzHash(i + vec3(0,1,0)), quartzHash(i + vec3(1,1,0)), u.x), u.y),
          mix(mix(quartzHash(i + vec3(0,0,1)), quartzHash(i + vec3(1,0,1)), u.x),
              mix(quartzHash(i + vec3(0,1,1)), quartzHash(i + vec3(1,1,1)), u.x), u.y), u.z);
      }

      float quartzSeam(float layer, float width) {
        float distanceToPlane = abs(fract(layer + 0.5) - 0.5);
        float edge = min(0.1, fwidth(layer));
        return 1.0 - smoothstep(width, width + edge + 0.018, distanceToPlane);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 mineralPoint = quartzPosition * quartzScale;
      float cloud = quartzNoise(mineralPoint * 1.2);
      float pockets = quartzNoise(mineralPoint * 3.8 + vec3(11.0, 3.0, 2.0));
      float grains = mix(pockets, quartzNoise(mineralPoint * 13.0), 0.28);
      vec3 deposit = mix(quartzRose, quartzPeach, smoothstep(0.20, 0.78, cloud));
      deposit = mix(deposit, quartzLavender, 0.58 * smoothstep(0.57, 0.81, pockets));
      float fractureA = quartzSeam(dot(mineralPoint, vec3(1.7, 0.8, -0.5)) + cloud * 0.4, 0.020);
      float fractureB = quartzSeam(dot(mineralPoint, vec3(-0.56, 1.85, 0.44)) + pockets * 0.22, 0.015);
      float veins = max(fractureA * smoothstep(0.37, 0.67, pockets),
                        fractureB * smoothstep(0.44, 0.72, cloud));
      float milk = clamp(0.48 * smoothstep(0.37, 0.75, grains) + 0.74 * veins, 0.0, 0.91);
      diffuseColor.rgb *= mix(deposit, quartzMilk, milk);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + veins * 0.17 + grains * 0.1, 0.0, 1.0);
    `);
  };

  if (polished) {
    material.roughness = 0.11;
    material.transmission = 0.37;
    material.thickness = 0.85;
  }
  return material;
}

export const quartzSurface = {
  color: 0xffffff,
  roughness: 0.23,
  transmission: 0.22,
  thickness: 1.3,
  attenuationColor: '#f4cdbd',
  attenuationDistance: 3.5,
  ior: 1.53,
  clearcoat: 0.78,
  clearcoatRoughness: 0.14,
  iridescence: 0.18,
  side: DoubleSide,
  transparent: true,
};
