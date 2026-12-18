import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/',
  optimizeDeps: {
    exclude: ['pdfjs-dist']
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-core': ['@cantoo/pdf-lib', 'pdfjs-dist'],
          'office-conv': ['docx', 'mammoth', 'pptxgenjs', 'xlsx'],
          'pdf-gen': ['jspdf', 'jspdf-autotable', 'html2canvas', 'jszip']
        }
      }
    }
  }
});
