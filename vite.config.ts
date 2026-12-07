import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages: https://tyler-bit-ai.github.io/roamradar/
export default defineConfig({ base: '/roamradar/', plugins: [react()] });
