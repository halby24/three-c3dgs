import { unzipSync } from 'fflate';
import { parseNpy, npyToTypedArray, npyScalar, npyBool } from './NpzParser';
import { float16ArrayToFloat32 } from '../decompression/Dequantize';
import type { C3DGSData, Quantization } from './C3DGSData';

/**
 * Load a C3DGS compressed NPZ file from a URL or ArrayBuffer.
 */
export async function loadNpz(source: string | ArrayBuffer): Promise<C3DGSData> {
  let buffer: ArrayBuffer;
  if (typeof source === 'string') {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`Failed to fetch: ${source}`);
    buffer = await response.arrayBuffer();
  } else {
    buffer = source;
  }

  const zipData = unzipSync(new Uint8Array(buffer));
  const entries = new Map<string, ArrayBuffer>();

  for (const [name, data] of Object.entries(zipData)) {
    // NPZ entries are named like "array_name.npy"
    const key = name.replace(/\.npy$/, '');
    const ab = data.buffer instanceof ArrayBuffer
      ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
      : new Uint8Array(data).buffer;
    entries.set(key, ab);
  }

  return parseC3DGS(entries);
}

function getArray(entries: Map<string, ArrayBuffer>, name: string) {
  const buf = entries.get(name);
  if (!buf) throw new Error(`Missing array: ${name}`);
  return parseNpy(buf);
}

function getArrayOptional(entries: Map<string, ArrayBuffer>, name: string) {
  const buf = entries.get(name);
  if (!buf) return null;
  return parseNpy(buf);
}

function getScalar(entries: Map<string, ArrayBuffer>, name: string, defaultValue: number): number {
  const npy = getArrayOptional(entries, name);
  if (!npy) return defaultValue;
  return npyScalar(npy);
}

function getQuantization(
  entries: Map<string, ArrayBuffer>,
  prefix: string,
): Quantization {
  return {
    scale: getScalar(entries, `${prefix}_scale`, 1.0),
    zeroPoint: getScalar(entries, `${prefix}_zero_point`, 0),
  };
}

function parseC3DGS(entries: Map<string, ArrayBuffer>): C3DGSData {
  // Quantization flag
  const quantizationNpy = getArrayOptional(entries, 'quantization');
  const quantization = quantizationNpy ? npyBool(quantizationNpy) : false;

  // Positions (float16 → float32)
  const xyzNpy = getArray(entries, 'xyz');
  const xyzTyped = npyToTypedArray(xyzNpy);
  let xyz: Float32Array;
  if (xyzNpy.dtype.includes('f2')) {
    xyz = float16ArrayToFloat32(xyzTyped.data as Uint16Array);
  } else {
    xyz = xyzTyped.data as Float32Array;
  }

  const numPoints = xyzTyped.shape[0];

  // Opacity
  const opacityNpy = getArray(entries, 'opacity');
  const opacity = npyToTypedArray(opacityNpy).data as Int8Array;
  const opacityQ = getQuantization(entries, 'opacity');

  // Scaling factor (optional, per-gaussian)
  const scalingFactorNpy = getArrayOptional(entries, 'scaling_factor');
  const scalingFactor = scalingFactorNpy
    ? npyToTypedArray(scalingFactorNpy).data as Int8Array
    : null;
  const scalingFactorQ = getQuantization(entries, 'scaling_factor');

  // Scaling (codebook or per-gaussian)
  const scalingNpy = getArray(entries, 'scaling');
  const scaling = npyToTypedArray(scalingNpy).data as Int8Array;
  const scalingQ = getQuantization(entries, 'scaling');

  // Rotation (codebook or per-gaussian)
  const rotationNpy = getArray(entries, 'rotation');
  const rotation = npyToTypedArray(rotationNpy).data as Int8Array;
  const rotationQ = getQuantization(entries, 'rotation');

  // SH DC features
  const featuresDcNpy = getArray(entries, 'features_dc');
  const featuresDc = npyToTypedArray(featuresDcNpy).data as Int8Array;
  const featuresDcQ = getQuantization(entries, 'features_dc');

  // SH rest features
  const featuresRestNpy = getArrayOptional(entries, 'features_rest');
  const featuresRest = featuresRestNpy
    ? npyToTypedArray(featuresRestNpy).data as Int8Array
    : new Int8Array(0);
  const featuresRestQ = getQuantization(entries, 'features_rest');

  // SH degree from features_rest shape
  let shDegree = 0;
  if (featuresRestNpy) {
    const restShape = npyToTypedArray(featuresRestNpy).shape;
    const numRestCoeffs = restShape.length >= 2 ? restShape[1] : 0;
    // total SH coeffs = numRestCoeffs + 1 (DC)
    // degree: (deg+1)^2 = totalCoeffs
    const totalCoeffs = numRestCoeffs + 1;
    shDegree = Math.round(Math.sqrt(totalCoeffs)) - 1;
    if (shDegree < 0) shDegree = 0;
  }

  // Codebook indices
  const featureIndicesNpy = getArrayOptional(entries, 'feature_indices');
  const featureIndices = featureIndicesNpy
    ? new Uint32Array(new Int32Array(featureIndicesNpy.data))
    : null;

  const gaussianIndicesNpy = getArrayOptional(entries, 'gaussian_indices');
  const gaussianIndices = gaussianIndicesNpy
    ? new Uint32Array(new Int32Array(gaussianIndicesNpy.data))
    : null;

  return {
    numPoints,
    shDegree,
    xyz,
    opacity,
    opacityQ,
    scalingFactor,
    scalingFactorQ,
    scaling,
    scalingQ,
    rotation,
    rotationQ,
    featuresDc,
    featuresDcQ,
    featuresRest,
    featuresRestQ,
    featureIndices,
    gaussianIndices,
    quantization,
  };
}
