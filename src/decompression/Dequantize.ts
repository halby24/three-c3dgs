import type { Quantization } from '../loader/C3DGSData';

export function dequantize(value: number, q: Quantization): number {
  return (value - q.zeroPoint) * q.scale;
}

export function dequantizeArray(data: Int8Array, q: Quantization): Float32Array {
  const out = new Float32Array(data.length);
  const { scale, zeroPoint } = q;
  for (let i = 0; i < data.length; i++) {
    out[i] = (data[i] - zeroPoint) * scale;
  }
  return out;
}

export function sigmoid(x: number): number {
  return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
}

export function float16ToFloat32(u16: number): number {
  const sign = (u16 >> 15) & 0x1;
  const exponent = (u16 >> 10) & 0x1f;
  const mantissa = u16 & 0x3ff;

  if (exponent === 0) {
    // Subnormal or zero
    if (mantissa === 0) return sign ? -0 : 0;
    // Subnormal
    const val = mantissa / 1024 * Math.pow(2, -14);
    return sign ? -val : val;
  }
  if (exponent === 0x1f) {
    // Infinity or NaN
    return mantissa === 0
      ? (sign ? -Infinity : Infinity)
      : NaN;
  }
  const val = (1 + mantissa / 1024) * Math.pow(2, exponent - 15);
  return sign ? -val : val;
}

export function float16ArrayToFloat32(data: Uint16Array): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = float16ToFloat32(data[i]);
  }
  return out;
}

/**
 * Pack two float32 values into a single uint32 using IEEE 754 half-float format.
 */
export function packHalf2x16(x: number, y: number): number {
  return float32ToFloat16(x) | (float32ToFloat16(y) << 16);
}

function float32ToFloat16(val: number): number {
  const buf = new ArrayBuffer(4);
  new Float32Array(buf)[0] = val;
  const f32 = new Uint32Array(buf)[0];

  const sign = (f32 >> 31) & 0x1;
  const exponent = (f32 >> 23) & 0xff;
  const mantissa = f32 & 0x7fffff;

  if (exponent === 0xff) {
    // Inf / NaN
    return (sign << 15) | 0x7c00 | (mantissa ? 0x200 : 0);
  }
  if (exponent === 0) {
    // Zero / subnormal → flush to zero
    return sign << 15;
  }

  const newExponent = exponent - 127 + 15;
  if (newExponent >= 0x1f) {
    // Overflow → Inf
    return (sign << 15) | 0x7c00;
  }
  if (newExponent <= 0) {
    // Underflow → subnormal or zero
    if (newExponent < -10) return sign << 15;
    const m = (mantissa | 0x800000) >> (1 - newExponent + 13);
    return (sign << 15) | (m & 0x3ff);
  }

  return (sign << 15) | (newExponent << 10) | (mantissa >> 13);
}
