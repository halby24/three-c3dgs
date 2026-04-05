import * as THREE from 'three';

/**
 * Create an InstancedBufferGeometry with a base quad and a splatIndex attribute.
 */
export function createSplatGeometry(maxSplatCount: number): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();

  // Base quad: 4 vertices, 2 triangles
  const vertices = new Float32Array([
    -1, -1, 0,
    1, -1, 0,
    1, 1, 0,
    -1, 1, 0,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  // Per-instance splat index (updated by sort)
  const splatIndexArray = new Uint32Array(maxSplatCount);
  for (let i = 0; i < maxSplatCount; i++) splatIndexArray[i] = i;

  const splatIndexAttr = new THREE.InstancedBufferAttribute(splatIndexArray, 1, false);
  splatIndexAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('splatIndex', splatIndexAttr);

  geometry.instanceCount = maxSplatCount;

  return geometry;
}
