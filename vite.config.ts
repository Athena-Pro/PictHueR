import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// If building on GitHub Actions for project pages, BASE_PATH will be like "/repo-name/"
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  plugins: [react()],
  base,
  define: {
    'process.env.API_KEY': JSON.stringify(process.env.VITE_GEMINI_API_KEY),
    'process.env.GEMINI_API_KEY': JSON.stringify(
      process.env.VITE_GEMINI_API_KEY
    ),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
