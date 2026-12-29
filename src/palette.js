import { TextureLoader, SRGBColorSpace, ClampToEdgeWrapping, LinearFilter } from "three";

let texture;
export function architectureGradient() {
  if (!texture) {
    texture = new TextureLoader().load(new URL("./textures/architecture-gradient.png", import.meta.url).href);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    texture.magFilter = LinearFilter;
  }
  return texture;
}
// One coordinate field for all pieces. No per-mesh gradients.
export const GRADIENT_GLSL = `
  vec2 architectureUV(vec3 p) {
    return clamp(vec2(0.5 + p.x / 24.0, 0.5 + (p.z + 3.0) / 65.0 + (p.y-6.0)/65.0), 0.0, 1.0);
  }
  float spatialHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(.13,.37,.73));
    p *= 17.0;
    return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
  }
  float spatialNoise(vec3 p) {
    vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(spatialHash(i),spatialHash(i+vec3(1,0,0)),f.x),
      mix(spatialHash(i+vec3(0,1,0)),spatialHash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(spatialHash(i+vec3(0,0,1)),spatialHash(i+vec3(1,0,1)),f.x),
      mix(spatialHash(i+vec3(0,1,1)),spatialHash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
`;
