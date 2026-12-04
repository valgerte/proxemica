import { Color, DoubleSide, TextureLoader, MirroredRepeatWrapping } from 'three';

let inclusionMap;
function getInclusionMap() {
  if (!inclusionMap) {
    inclusionMap = new TextureLoader().load(new URL('./textures/quartz-inclusions.jpg', import.meta.url).href);
    inclusionMap.wrapS = inclusionMap.wrapT = MirroredRepeatWrapping;
  }
  return inclusionMap;
}

export function createQuartzMaterial(template, polished = false) {
  const material = template.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.quartzInclusions = { value: getInclusionMap() };
    shader.uniforms.quartzScale = { value: polished ? 1.65 : 0.85 };
    shader.uniforms.quartzPeach = { value: new Color('#efbd9f') };
    shader.uniforms.quartzRose = { value: new Color('#b87982') };
    shader.uniforms.quartzLavender = { value: new Color('#cbb9d6') };
    shader.uniforms.quartzMilk = { value: new Color('#fae8db') };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 quartzPosition;')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        quartzPosition = position + modelMatrix[3].xyz;
      `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 quartzPosition;
      uniform sampler2D quartzInclusions;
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

    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 mineralPoint = quartzPosition * quartzScale;
      float mass = quartzNoise(mineralPoint * 0.61);
      float drift = quartzNoise(mineralPoint * 1.37 + vec3(2.1, 8.3, 5.2));
      vec3 growth = mineralPoint + vec3(drift, mass, mass - drift) * 0.72;
      float broadCloud = quartzNoise(growth * 1.2);
      float cloud = mix(broadCloud, mass, 0.42);
      float pockets = quartzNoise(growth * 3.8 + vec3(11.0, 3.0, 2.0));
      float detail = quartzNoise(growth * 11.5 + vec3(3.0, 7.0, 1.0));
      float grains = 0.51 * cloud + 0.35 * pockets + 0.14 * detail;
      vec3 deposit = mix(quartzRose, quartzPeach, smoothstep(0.20, 0.78, cloud));
      deposit = mix(deposit, quartzLavender, 0.58 * smoothstep(0.57, 0.81, pockets));
      // Oblique sections through the photographic grain avoid UV seams on the bevels.
      vec2 section = vec2(dot(mineralPoint, vec3(.34,.08,.23)), dot(mineralPoint, vec3(-.12,.39,.19)));
      vec2 strata = texture2D(quartzInclusions, section + drift * .09).rg;
      float farLayer = texture2D(quartzInclusions, section.yx * .71 + vec2(.37,.19)
          + normalize(vViewPosition).xy * .055).r;
      float inclusions = smoothstep(.40,.76,.48 * strata.r + .30 * farLayer + .22 * cloud);
      float wisps = smoothstep(.57,.84,strata.g) * smoothstep(.31,.66,pockets);
      deposit = mix(deposit, quartzLavender, .45 * smoothstep(.44,.67,mass) * (1.0 - inclusions));
      float milk = clamp(.58 * inclusions + .37 * wisps + .13 * smoothstep(.52,.67,grains), 0.0, .88);
      diffuseColor.rgb *= mix(deposit, quartzMilk, milk);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + inclusions * 0.04, 0.0, 1.0);
    `);
  };

  if (polished) {
    material.roughness = 0.11;
    material.transmission = 0.23;
    material.thickness = 0.85;
  }
  return material;
}

export const quartzSurface = {
  color: 0xffffff,
  roughness: 0.19,
  transmission: 0.22,
  thickness: 1.3,
  attenuationColor: '#f4cdbd',
  attenuationDistance: 3.5,
  ior: 1.53,
  clearcoat: 0.78,
  clearcoatRoughness: 0.14,
  iridescence: 0.035,
  side: DoubleSide,
  transparent: true,
};
