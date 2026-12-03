import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'node:path'

// 프로그램(Electron)이 dist/index.html 을 파일로 여므로 상대 경로(./)로 빌드한다.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 4000 },
});
