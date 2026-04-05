import type { C3DGSData, Quantization } from '../loader/C3DGSData';
import { dequantize, sigmoid } from './Dequantize';

const SH_C0 = 0.28209479177387814;

export interface DecompressedData {
  /** Per-gaussian: Float32Array(N*3) world positions */
  positions: Float32Array;
  /** Per-gaussian: Float32Array(N*6) upper-triangle 3D covariance [M11,M12,M13,M22,M23,M33] */
  covariances: Float32Array;
  /** Per-gaussian: Uint8Array(N*4) RGBA color (SH degree 0 only) */
  colors: Uint8Array;
  /** Per-gaussian: SH rest coefficients Float32Array(N * numRestCoeffs * 3), or null */
  shRest: Float32Array | null;
  /** SH degree */
  shDegree: number;
  /** Number of gaussians */
  numPoints: number;
}

/**
 * Decompress C3DGS data: expand codebooks, compute covariances, produce per-gaussian arrays.
 */
export function decompressC3DGS(data: C3DGSData): DecompressedData {
  const { numPoints } = data;
  const isCompressed = data.featureIndices !== null && data.gaussianIndices !== null;
  const hasScalingFactor = data.scalingFactor !== null;

  // --- Decode rotation & scaling codebook → covariance ---
  const rotationEntries = decodeRotation(data.rotation, data.rotationQ);
  const scalingEntries = decodeScaling(data.scaling, data.scalingQ, hasScalingFactor);

  const numCovEntries = rotationEntries.length;
  const covarianceCodebook = buildCovarianceCodebook(rotationEntries, scalingEntries, numCovEntries);

  // --- Decode per-gaussian covariances ---
  const covariances = new Float32Array(numPoints * 6);
  for (let i = 0; i < numPoints; i++) {
    const covIdx = isCompressed ? data.gaussianIndices![i] : i;
    let sf2 = 1.0;
    if (hasScalingFactor) {
      const sfRaw = dequantize(data.scalingFactor![i], data.scalingFactorQ);
      const sf = Math.exp(sfRaw);
      sf2 = sf * sf;
    }
    const base = covIdx * 6;
    const out = i * 6;
    covariances[out + 0] = covarianceCodebook[base + 0] * sf2;
    covariances[out + 1] = covarianceCodebook[base + 1] * sf2;
    covariances[out + 2] = covarianceCodebook[base + 2] * sf2;
    covariances[out + 3] = covarianceCodebook[base + 3] * sf2;
    covariances[out + 4] = covarianceCodebook[base + 4] * sf2;
    covariances[out + 5] = covarianceCodebook[base + 5] * sf2;
  }

  // --- Decode SH DC color codebook ---
  const dcCodebook = decodeDcCodebook(data.featuresDc, data.featuresDcQ);

  // --- Decode per-gaussian colors ---
  const colors = new Uint8Array(numPoints * 4);
  for (let i = 0; i < numPoints; i++) {
    const dcIdx = isCompressed ? data.featureIndices![i] : i;
    const base = dcIdx * 3;

    // SH DC to linear color: color = SH_C0 * dc + 0.5
    const r = clamp01(SH_C0 * dcCodebook[base + 0] + 0.5);
    const g = clamp01(SH_C0 * dcCodebook[base + 1] + 0.5);
    const b = clamp01(SH_C0 * dcCodebook[base + 2] + 0.5);

    // Opacity
    const opacityRaw = dequantize(data.opacity[i], data.opacityQ);
    // opacity is already passed through sigmoid during saving in c3dgs (opacity_activation)
    // but we need to check: if quantization is on, it's stored post-sigmoid
    const a = data.quantization ? clamp01(opacityRaw) : sigmoid(opacityRaw);

    const out = i * 4;
    colors[out + 0] = Math.round(r * 255);
    colors[out + 1] = Math.round(g * 255);
    colors[out + 2] = Math.round(b * 255);
    colors[out + 3] = Math.round(a * 255);
  }

  // --- Decode SH rest (if present) ---
  let shRest: Float32Array | null = null;
  if (data.shDegree > 0 && data.featuresRest.length > 0) {
    const restCodebook = decodeRestCodebook(data.featuresRest, data.featuresRestQ);
    const numCodebookEntries = isCompressed ? (data.featuresDc.length / 3) : numPoints;
    const numRestCoeffsPerEntry = restCodebook.length / numCodebookEntries;
    shRest = new Float32Array(numPoints * numRestCoeffsPerEntry);
    for (let i = 0; i < numPoints; i++) {
      const idx = isCompressed ? data.featureIndices![i] : i;
      const srcOff = idx * numRestCoeffsPerEntry;
      const dstOff = i * numRestCoeffsPerEntry;
      for (let j = 0; j < numRestCoeffsPerEntry; j++) {
        shRest[dstOff + j] = restCodebook[srcOff + j];
      }
    }
  }

  return {
    positions: data.xyz,
    covariances,
    colors,
    shRest,
    shDegree: data.shDegree,
    numPoints,
  };
}

// --- Internal helpers ---

interface RotationEntry {
  w: number; x: number; y: number; z: number;
}

interface ScalingEntry {
  x: number; y: number; z: number;
}

function decodeRotation(raw: Int8Array, q: Quantization): RotationEntry[] {
  const count = raw.length / 4;
  const entries: RotationEntry[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const base = i * 4;
    let w = dequantize(raw[base + 0], q);
    let x = dequantize(raw[base + 1], q);
    let y = dequantize(raw[base + 2], q);
    let z = dequantize(raw[base + 3], q);
    // Normalize quaternion
    const len = Math.sqrt(w * w + x * x + y * y + z * z);
    if (len > 0) { w /= len; x /= len; y /= len; z /= len; }
    entries[i] = { w, x, y, z };
  }
  return entries;
}

function decodeScaling(raw: Int8Array, q: Quantization, hasScalingFactor: boolean): ScalingEntry[] {
  const count = raw.length / 3;
  const entries: ScalingEntry[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const base = i * 3;
    let sx = dequantize(raw[base + 0], q);
    let sy = dequantize(raw[base + 1], q);
    let sz = dequantize(raw[base + 2], q);

    if (hasScalingFactor) {
      // Scaling is normalized direction vector, scale_factor applied separately
      sx = Math.max(0, sx);
      sy = Math.max(0, sy);
      sz = Math.max(0, sz);
      const len = Math.sqrt(sx * sx + sy * sy + sz * sz);
      if (len > 0) { sx /= len; sy /= len; sz /= len; }
    } else {
      // Scaling is log-scale, exponentiate
      sx = Math.exp(sx);
      sy = Math.exp(sy);
      sz = Math.exp(sz);
    }
    entries[i] = { x: sx, y: sy, z: sz };
  }
  return entries;
}

/**
 * Build covariance from rotation quaternion and scale vector.
 * cov = R * S * S^T * R^T, stored as upper triangle [M11,M12,M13,M22,M23,M33]
 */
function buildCovarianceCodebook(
  rotations: RotationEntry[],
  scalings: ScalingEntry[],
  count: number,
): Float32Array {
  const cov = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const q = rotations[i];
    const s = scalings[i];

    // Rotation matrix from quaternion (column-major conceptually)
    const r00 = 1 - 2 * (q.y * q.y + q.z * q.z);
    const r01 = 2 * (q.x * q.y - q.w * q.z);
    const r02 = 2 * (q.x * q.z + q.w * q.y);
    const r10 = 2 * (q.x * q.y + q.w * q.z);
    const r11 = 1 - 2 * (q.x * q.x + q.z * q.z);
    const r12 = 2 * (q.y * q.z - q.w * q.x);
    const r20 = 2 * (q.x * q.z - q.w * q.y);
    const r21 = 2 * (q.y * q.z + q.w * q.x);
    const r22 = 1 - 2 * (q.x * q.x + q.y * q.y);

    // L = R * S (S is diagonal)
    const l00 = r00 * s.x, l01 = r01 * s.y, l02 = r02 * s.z;
    const l10 = r10 * s.x, l11 = r11 * s.y, l12 = r12 * s.z;
    const l20 = r20 * s.x, l21 = r21 * s.y, l22 = r22 * s.z;

    // M = L * L^T (symmetric)
    const base = i * 6;
    cov[base + 0] = l00 * l00 + l01 * l01 + l02 * l02; // M11
    cov[base + 1] = l00 * l10 + l01 * l11 + l02 * l12; // M12
    cov[base + 2] = l00 * l20 + l01 * l21 + l02 * l22; // M13
    cov[base + 3] = l10 * l10 + l11 * l11 + l12 * l12; // M22
    cov[base + 4] = l10 * l20 + l11 * l21 + l12 * l22; // M23
    cov[base + 5] = l20 * l20 + l21 * l21 + l22 * l22; // M33
  }
  return cov;
}

function decodeDcCodebook(raw: Int8Array, q: Quantization): Float32Array {
  const count = raw.length / 3;
  const out = new Float32Array(count * 3);
  for (let i = 0; i < raw.length; i++) {
    out[i] = dequantize(raw[i], q);
  }
  return out;
}

function decodeRestCodebook(raw: Int8Array, q: Quantization): Float32Array {
  const out = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = dequantize(raw[i], q);
  }
  return out;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
