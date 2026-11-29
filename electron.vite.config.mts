import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const root = import.meta.dirname
const alias = { '@shared': resolve(root, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias }
  },
  preload: {
    resolve: { alias },
    build: {
      // Sandboxed preloads can't require() sibling files, so each one must be a single standalone file.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: {
          settings: resolve(root, 'src/preload/settings.ts'),
          tracker: resolve(root, 'src/preload/tracker.ts')
        }
      }
    }
  },
  renderer: {
    resolve: { alias },
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          settings: resolve(root, 'src/renderer/settings.html'),
          tracker: resolve(root, 'src/renderer/tracker.html')
        }
      }
    }
  }
})
