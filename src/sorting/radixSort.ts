/**
 * 16-bit radix sort for 32-bit integer keys with associated values.
 * Sorts in ascending order (front-to-back by depth).
 */
export function radixSort(
  keys: Int32Array,
  values: Uint32Array,
  count: number,
): void {
  const RADIX_BITS = 8;
  const RADIX_SIZE = 1 << RADIX_BITS;
  const RADIX_MASK = RADIX_SIZE - 1;
  const NUM_PASSES = 4; // 32 bits / 8 bits

  const histogram = new Uint32Array(RADIX_SIZE);
  const tmpKeys = new Int32Array(count);
  const tmpValues = new Uint32Array(count);

  for (let pass = 0; pass < NUM_PASSES; pass++) {
    const shift = pass * RADIX_BITS;

    const srcKeys = pass % 2 === 0 ? keys : tmpKeys;
    const srcValues = pass % 2 === 0 ? values : tmpValues;
    const dstKeys = pass % 2 === 0 ? tmpKeys : keys;
    const dstValues = pass % 2 === 0 ? tmpValues : values;

    // Reset histogram
    histogram.fill(0);

    // Build histogram
    for (let i = 0; i < count; i++) {
      const radix = (srcKeys[i] >>> shift) & RADIX_MASK;
      histogram[radix]++;
    }

    // Prefix sum
    let sum = 0;
    for (let i = 0; i < RADIX_SIZE; i++) {
      const val = histogram[i];
      histogram[i] = sum;
      sum += val;
    }

    // Scatter
    for (let i = 0; i < count; i++) {
      const radix = (srcKeys[i] >>> shift) & RADIX_MASK;
      const dst = histogram[radix]++;
      dstKeys[dst] = srcKeys[i];
      dstValues[dst] = srcValues[i];
    }
  }

  // If NUM_PASSES is even, result is already in keys/values.
  // If odd, we'd need to copy back. With 4 passes, result is in keys/values.
}
