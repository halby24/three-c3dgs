import * as THREE from 'three';
import type { DecompressedData } from '../decompression/Codebook';
import { packHalf2x16 } from '../decompression/Dequantize';

export interface SplatTextures {
  /** RGBA32UI: [packedRGBA, floatAsUint(x), floatAsUint(y), floatAsUint(z)] per splat */
  centersColors: THREE.DataTexture;
  centersColorsSize: THREE.Vector2;
  /** RGBA32UI: 6 half-floats packed into 3 uint32s per splat */
  covariances: THREE.DataTexture;
  covariancesSize: THREE.Vector2;
}

const TEX_WIDTH = 2048;

function computeTextureHeight(numElements: number, texelsPerElement: number): number {
  const totalTexels = numElements * texelsPerElement;
  const height = Math.ceil(totalTexels / TEX_WIDTH);
  // Round up to power of 2 for efficiency
  return Math.max(1, nextPow2(height));
}

function nextPow2(v: number): number {
  let n = 1;
  while (n < v) n <<= 1;
  return n;
}

/**
 * Pack decompressed gaussian data into GPU-ready DataTextures.
 */
export function packTextures(data: DecompressedData): SplatTextures {
  const { numPoints, positions, covariances, colors } = data;

  // --- Centers + Colors texture (RGBA32UI, 1 texel per splat) ---
  const ccHeight = computeTextureHeight(numPoints, 1);
  const ccData = new Uint32Array(TEX_WIDTH * ccHeight * 4);
  const f32View = new Float32Array(1);
  const u32View = new Uint32Array(f32View.buffer);

  for (let i = 0; i < numPoints; i++) {
    const texOff = i * 4;
    const posOff = i * 3;
    const colOff = i * 4;

    // Pack RGBA into single uint32
    ccData[texOff + 0] =
      colors[colOff + 0] |
      (colors[colOff + 1] << 8) |
      (colors[colOff + 2] << 16) |
      (colors[colOff + 3] << 24);

    // Float positions as uint32 bits
    f32View[0] = positions[posOff + 0];
    ccData[texOff + 1] = u32View[0];
    f32View[0] = positions[posOff + 1];
    ccData[texOff + 2] = u32View[0];
    f32View[0] = positions[posOff + 2];
    ccData[texOff + 3] = u32View[0];
  }

  const centersColors = new THREE.DataTexture(
    ccData,
    TEX_WIDTH,
    ccHeight,
    THREE.RGBAIntegerFormat,
    THREE.UnsignedIntType,
  );
  centersColors.internalFormat = 'RGBA32UI';
  centersColors.needsUpdate = true;

  // --- Covariances texture (RGBA32UI, 1 texel per splat: 6 half-floats in 3 uint32) ---
  const covHeight = computeTextureHeight(numPoints, 1);
  const covData = new Uint32Array(TEX_WIDTH * covHeight * 4);

  for (let i = 0; i < numPoints; i++) {
    const texOff = i * 4;
    const covOff = i * 6;
    // M11,M12 → uint32[0]
    covData[texOff + 0] = packHalf2x16(covariances[covOff + 0], covariances[covOff + 1]);
    // M13,M22 → uint32[1]
    covData[texOff + 1] = packHalf2x16(covariances[covOff + 2], covariances[covOff + 3]);
    // M23,M33 → uint32[2]
    covData[texOff + 2] = packHalf2x16(covariances[covOff + 4], covariances[covOff + 5]);
    covData[texOff + 3] = 0; // unused
  }

  const covariancesTexture = new THREE.DataTexture(
    covData,
    TEX_WIDTH,
    covHeight,
    THREE.RGBAIntegerFormat,
    THREE.UnsignedIntType,
  );
  covariancesTexture.internalFormat = 'RGBA32UI';
  covariancesTexture.needsUpdate = true;

  return {
    centersColors,
    centersColorsSize: new THREE.Vector2(TEX_WIDTH, ccHeight),
    covariances: covariancesTexture,
    covariancesSize: new THREE.Vector2(TEX_WIDTH, covHeight),
  };
}
