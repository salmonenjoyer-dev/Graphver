import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    // The manifest is the build-time proof that a share boot stays off Monaco.
    manifest: true,
  },
  server: {
    port: 5173,
  },
});
