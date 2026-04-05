/**
 * Parse a single .npy buffer (NumPy array format).
 * Returns the raw typed array and shape information.
 */

export interface NpyArray {
  dtype: string;
  fortranOrder: boolean;
  shape: number[];
  data: ArrayBuffer;
}

/**
 * Parse a .npy formatted buffer.
 * Format: \x93NUMPY + version(2 bytes) + header_len + header_str + raw_data
 */
export function parseNpy(buffer: ArrayBuffer): NpyArray {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Magic: \x93NUMPY
  if (bytes[0] !== 0x93 || bytes[1] !== 0x4e || bytes[2] !== 0x55 ||
      bytes[3] !== 0x4d || bytes[4] !== 0x50 || bytes[5] !== 0x59) {
    throw new Error('Invalid .npy magic bytes');
  }

  const major = bytes[6];
  let headerLen: number;
  let headerOffset: number;

  if (major === 1) {
    headerLen = view.getUint16(8, true);
    headerOffset = 10;
  } else if (major === 2) {
    headerLen = view.getUint32(8, true);
    headerOffset = 12;
  } else {
    throw new Error(`Unsupported .npy version: ${major}`);
  }

  const headerStr = new TextDecoder().decode(
    bytes.slice(headerOffset, headerOffset + headerLen),
  );

  const { dtype, fortranOrder, shape } = parseHeader(headerStr);

  const dataOffset = headerOffset + headerLen;
  const data = buffer.slice(dataOffset);

  return { dtype, fortranOrder, shape, data };
}

function parseHeader(header: string): {
  dtype: string;
  fortranOrder: boolean;
  shape: number[];
} {
  // Header is a Python dict literal, e.g.:
  // {'descr': '<f2', 'fortran_order': False, 'shape': (100, 3), }

  const descrMatch = header.match(/'descr'\s*:\s*'([^']+)'/);
  const orderMatch = header.match(/'fortran_order'\s*:\s*(True|False)/);
  const shapeMatch = header.match(/'shape'\s*:\s*\(([^)]*)\)/);

  if (!descrMatch || !shapeMatch) {
    throw new Error(`Failed to parse .npy header: ${header}`);
  }

  const dtype = descrMatch[1];
  const fortranOrder = orderMatch ? orderMatch[1] === 'True' : false;
  const shapeStr = shapeMatch[1].trim();
  const shape = shapeStr.length === 0
    ? []
    : shapeStr.split(',').map(s => s.trim()).filter(s => s.length > 0).map(Number);

  return { dtype, fortranOrder, shape };
}

/**
 * Get a typed array from parsed npy data.
 */
export function npyToTypedArray(npy: NpyArray): {
  data: Int8Array | Int32Array | Float32Array | Float64Array | Uint16Array;
  shape: number[];
} {
  const { dtype, data, shape } = npy;

  // Strip byte order prefix
  const dt = dtype.replace(/^[<>=|]/, '');

  switch (dt) {
    case 'i1':
    case 'b1':
      return { data: new Int8Array(data), shape };
    case 'u1':
    case 'B1':
      return { data: new Int8Array(data), shape }; // treat as signed for dequant
    case 'i4':
      return { data: new Int32Array(data), shape };
    case 'f2':
      return { data: new Uint16Array(data), shape }; // float16 as raw uint16
    case 'f4':
      return { data: new Float32Array(data), shape };
    case 'f8':
      return { data: new Float64Array(data), shape };
    default:
      throw new Error(`Unsupported numpy dtype: ${dtype}`);
  }
}

/**
 * Read a scalar value from an npy array.
 */
export function npyScalar(npy: NpyArray): number {
  const { dtype, data } = npy;
  const dt = dtype.replace(/^[<>=|]/, '');
  const view = new DataView(data);

  switch (dt) {
    case 'f4':
      return view.getFloat32(0, true);
    case 'f8':
      return view.getFloat64(0, true);
    case 'i4':
      return view.getInt32(0, true);
    case 'i8':
      return Number(view.getBigInt64(0, true));
    case 'i1':
    case 'b1':
      return view.getInt8(0);
    case 'u1':
    case 'B1':
      return view.getUint8(0);
    default:
      throw new Error(`Unsupported scalar dtype: ${dtype}`);
  }
}

/**
 * Read a boolean value from an npy array.
 */
export function npyBool(npy: NpyArray): boolean {
  return new Uint8Array(npy.data)[0] !== 0;
}
