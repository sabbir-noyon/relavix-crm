import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const proxy = { '/api': 'http://127.0.0.1:43101' };

export default defineConfig({
  plugins: [react()],
  envDir: false,
  envPrefix: 'RELAVIX_PUBLIC_',
  build: { license: { fileName: 'THIRD_PARTY_LICENSES.md' } },
  server: { host: '127.0.0.1', port: 43100, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 43102, strictPort: true, proxy },
});
