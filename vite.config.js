import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // ethers + supabase-js memang besar (~600 kB), naikkan batas peringatan ukuran chunk
    chunkSizeWarningLimit: 1000,
  },
})
