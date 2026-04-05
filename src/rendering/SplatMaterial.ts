import * as THREE from 'three';
import vertexShader from './shaders/splat.vert.glsl';
import fragmentShader from './shaders/splat.frag.glsl';
import type { SplatTextures } from './TexturePacker';

export function createSplatMaterial(textures: SplatTextures): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    uniforms: {
      centersColorsTexture: { value: textures.centersColors },
      centersColorsSize: { value: textures.centersColorsSize },
      covariancesTexture: { value: textures.covariances },
      covariancesSize: { value: textures.covariancesSize },
      focal: { value: new THREE.Vector2() },
      viewport: { value: new THREE.Vector2() },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    // Premultiplied alpha blending (back-to-front sorted)
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
}
