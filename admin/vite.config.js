import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.ADMIN_BASE || '/', // '/admin/' when the API serves the panel
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://localhost:5000',
      '/images': 'http://localhost:5000',
    },
  },
});
