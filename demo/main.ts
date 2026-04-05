import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { C3DGSSplatMesh } from '../src/index';

// --- Setup ---
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(0, 1.5, 3);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.1;

const infoEl = document.getElementById('info')!;
const loaderEl = document.getElementById('loader')!;
const dropZone = document.getElementById('drop-zone')!;

let splatMesh: C3DGSSplatMesh | null = null;

// --- Load ---
async function loadFile(source: string | ArrayBuffer) {
  dropZone.classList.add('hidden');
  loaderEl.classList.remove('hidden');
  loaderEl.textContent = 'Loading...';

  try {
    const mesh = new C3DGSSplatMesh();
    await mesh.load(source);

    if (splatMesh) {
      scene.remove(splatMesh);
      splatMesh.dispose();
    }
    splatMesh = mesh;
    scene.add(splatMesh);

    loaderEl.classList.add('hidden');
    infoEl.textContent = `Splats: ${mesh.ready ? 'ready' : 'loading'}`;
  } catch (e) {
    console.error(e);
    loaderEl.textContent = `Error: ${e}`;
  }
}

// URL parameter
const params = new URLSearchParams(window.location.search);
const url = params.get('url');
if (url) {
  loadFile(url);
}

// Drag & drop
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});
dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});
dropZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const file = e.dataTransfer?.files[0];
  if (file) {
    const buffer = await file.arrayBuffer();
    loadFile(buffer);
  }
});

// --- Render loop ---
const clock = new THREE.Clock();
let frameCount = 0;
let fpsTime = 0;

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);

  // FPS counter
  frameCount++;
  fpsTime += clock.getDelta();
  if (fpsTime >= 1.0) {
    const fps = Math.round(frameCount / fpsTime);
    const numSplats = splatMesh?.ready ? (splatMesh.geometry as THREE.InstancedBufferGeometry).instanceCount : 0;
    infoEl.textContent = `${fps} FPS | ${numSplats.toLocaleString()} splats`;
    frameCount = 0;
    fpsTime = 0;
  }
}

animate();

// --- Resize ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
