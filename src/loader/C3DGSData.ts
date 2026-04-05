export interface Quantization {
  scale: number;
  zeroPoint: number;
}

export interface C3DGSData {
  numPoints: number;
  shDegree: number;

  // Per-gaussian positions: Float32Array(N*3), converted from float16
  xyz: Float32Array;

  // Per-gaussian quantized opacity: Int8Array(N)
  opacity: Int8Array;
  opacityQ: Quantization;

  // Per-gaussian quantized scaling factor: Int8Array(N) or null
  scalingFactor: Int8Array | null;
  scalingFactorQ: Quantization;

  // Codebook or per-gaussian scaling: Int8Array(K*3) where K = codebook size or N
  scaling: Int8Array;
  scalingQ: Quantization;

  // Codebook or per-gaussian rotation: Int8Array(K*4)
  rotation: Int8Array;
  rotationQ: Quantization;

  // Codebook or per-gaussian SH DC: Int8Array(M*1*3) where M = codebook size or N
  featuresDc: Int8Array;
  featuresDcQ: Quantization;

  // Codebook or per-gaussian SH rest: Int8Array(M*R*3)
  featuresRest: Int8Array;
  featuresRestQ: Quantization;

  // Codebook indices (null if not compressed)
  featureIndices: Uint32Array | null;
  gaussianIndices: Uint32Array | null;

  // Whether quantization was used
  quantization: boolean;
}
