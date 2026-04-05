import * as THREE from 'three';
import { radixSort } from './radixSort';

/**
 * Manages depth sorting of gaussians.
 * Computes distances on main thread and sorts using radix sort.
 */
export class SortManager {
  private positions: Float32Array;
  private numPoints: number;
  private sortedIndices: Uint32Array;
  private distances: Int32Array;
  private indices: Uint32Array;

  constructor(positions: Float32Array, numPoints: number) {
    this.positions = positions;
    this.numPoints = numPoints;
    this.sortedIndices = new Uint32Array(numPoints);
    this.distances = new Int32Array(numPoints);
    this.indices = new Uint32Array(numPoints);

    for (let i = 0; i < numPoints; i++) {
      this.sortedIndices[i] = i;
    }
  }

  /**
   * Sort gaussians by depth given the current modelView matrix.
   * Returns sorted indices array.
   */
  private floatBuf = new Float32Array(1);
  private intBuf = new Int32Array(this.floatBuf.buffer);

  sort(modelViewMatrix: THREE.Matrix4): Uint32Array {
    const e = modelViewMatrix.elements;
    const n = this.numPoints;
    const pos = this.positions;
    const dist = this.distances;
    const idx = this.indices;
    const fb = this.floatBuf;
    const ib = this.intBuf;

    // Compute depth (z in view space) for each gaussian.
    // Row 2 of modelView: depth = e[2]*x + e[6]*y + e[10]*z + e[14]
    const e2 = e[2], e6 = e[6], e10 = e[10], e14 = e[14];
    for (let i = 0; i < n; i++) {
      const off = i * 3;
      fb[0] = e2 * pos[off] + e6 * pos[off + 1] + e10 * pos[off + 2] + e14;

      // Float-to-sortable-int: flip all bits if negative, else flip only sign bit
      let bits = ib[0];
      bits = bits < 0 ? ~bits : bits ^ 0x80000000;
      dist[i] = bits;
      idx[i] = i;
    }

    radixSort(dist, idx, n);

    // Copy sorted indices
    this.sortedIndices.set(idx);

    return this.sortedIndices;
  }

  dispose(): void {
    // Nothing to clean up for now (no worker)
  }
}
