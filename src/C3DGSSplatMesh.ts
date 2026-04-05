import * as THREE from 'three';
import { loadNpz } from './loader/NpzLoader';
import { decompressC3DGS, type DecompressedData } from './decompression/Codebook';
import { packTextures, type SplatTextures } from './rendering/TexturePacker';
import { createSplatGeometry } from './rendering/SplatGeometry';
import { createSplatMaterial } from './rendering/SplatMaterial';
import { SortManager } from './sorting/SortManager';

export class C3DGSSplatMesh extends THREE.Mesh {
  private splatTextures: SplatTextures | null = null;
  private decompressed: DecompressedData | null = null;
  private sortManager: SortManager | null = null;
  private _ready = false;

  constructor() {
    super();
    this.frustumCulled = false;
  }

  get ready(): boolean {
    return this._ready;
  }

  /**
   * Load a compressed NPZ file and prepare for rendering.
   */
  async load(source: string | ArrayBuffer): Promise<void> {
    // Parse NPZ
    const c3dgsData = await loadNpz(source);

    // Decompress codebooks → per-gaussian data
    this.decompressed = decompressC3DGS(c3dgsData);
    const { numPoints } = this.decompressed;

    // Pack into DataTextures
    this.splatTextures = packTextures(this.decompressed);

    // Create geometry
    this.geometry = createSplatGeometry(numPoints);

    // Create material
    this.material = createSplatMaterial(this.splatTextures);

    // Initialize sort manager
    this.sortManager = new SortManager(this.decompressed.positions, numPoints);

    this._ready = true;
  }

  onBeforeRender = (
    renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    camera: THREE.Camera,
  ): void => {
    if (!this._ready || !this.sortManager || !this.decompressed) return;

    const material = this.material as THREE.RawShaderMaterial;
    const size = renderer.getSize(new THREE.Vector2());
    const projMatrix = (camera as THREE.PerspectiveCamera).projectionMatrix;

    // Update viewport and focal length uniforms
    material.uniforms.viewport.value.set(size.x, size.y);

    // Extract focal length from projection matrix
    // P[0][0] = 2*fx/w, P[1][1] = 2*fy/h
    const fx = projMatrix.elements[0] * size.x * 0.5;
    const fy = projMatrix.elements[5] * size.y * 0.5;
    material.uniforms.focal.value.set(fx, fy);

    // Compute modelView * world matrix for sort
    const modelViewMatrix = new THREE.Matrix4()
      .multiplyMatrices(camera.matrixWorldInverse, this.matrixWorld);

    // Request sort and apply results
    const sorted = this.sortManager.sort(modelViewMatrix);
    if (sorted) {
      const geometry = this.geometry as THREE.InstancedBufferGeometry;
      const attr = geometry.getAttribute('splatIndex') as THREE.InstancedBufferAttribute;
      attr.set(sorted);
      attr.needsUpdate = true;
      geometry.instanceCount = sorted.length;
    }
  };

  dispose(): void {
    if (this.splatTextures) {
      this.splatTextures.centersColors.dispose();
      this.splatTextures.covariances.dispose();
    }
    if (this.geometry) {
      this.geometry.dispose();
    }
    if (this.material) {
      (this.material as THREE.RawShaderMaterial).dispose();
    }
    if (this.sortManager) {
      this.sortManager.dispose();
    }
    this._ready = false;
  }
}
