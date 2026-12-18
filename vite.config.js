import { defineConfig } from 'vite';

const proxy = {
  '/api': { target: `http://127.0.0.1:${process.env.PORT || 4000}` },
};

export default defineConfig({
  server: { host: 'localhost', port: 5173, strictPort: true, proxy },
  preview: { host: 'localhost', port: 5173, strictPort: true, proxy },
});
