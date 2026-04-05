import { defineConfig } from 'vite';
import glsl from 'vite-plugin-glsl';

export default defineConfig({
  plugins: [glsl()],
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'ThreeC3DGS',
      fileName: 'three-c3dgs',
      formats: ['es'],
    },
    rollupOptions: {
      external: ['three'],
    },
  },
});
