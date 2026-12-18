import { defineConfig } from 'vite'

// One inline bundle lets the runner retain a single approved document and API.
export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    lib: { entry: 'src/main.tsx', name: 'Fixture', formats: ['iife'], fileName: () => 'fixture.js', cssFileName: 'fixture' },
  },
})
