import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

const certDir = path.resolve(__dirname, '../certs');
const keyPath = path.join(certDir, 'key.pem');
const certPath = path.join(certDir, 'cert.pem');

const httpsOptions = fs.existsSync(keyPath) && fs.existsSync(certPath)
  ? {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    }
  : undefined;

// Dev-only override so a test backend can be used instead of :5000 (e.g. DEV_BACKEND=https://localhost:5055).
const DEV_BACKEND = process.env.DEV_BACKEND ?? 'https://localhost:5000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
    open: false,
    https: httpsOptions,
    proxy: {
      '/socket.io': {
        target: DEV_BACKEND,
        ws: true,
        secure: false,
        changeOrigin: true
      },
      '/api': {
        target: DEV_BACKEND,
        secure: false,
        changeOrigin: true
      },
      '/casino': {
        target: DEV_BACKEND,
        secure: false,
        changeOrigin: true
      },
      '/uploads': {
        target: DEV_BACKEND,
        secure: false,
        changeOrigin: true
      }
    }
  }
});
