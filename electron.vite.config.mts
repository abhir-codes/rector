import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const root = import.meta.dirname
const alias = { '@shared': resolve(root, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      rollupOptions: {
        input: {
          index: resolve(root, 'src/main/index.ts'),
          // Run in their own processes: speech recognition, and the AI helper's tool server.
          'speech-worker': resolve(root, 'src/main/voice/speech-worker.ts'),
          'mcp-server': resolve(root, 'src/main/ai/mcp-server.ts')
        }
      }
    }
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
          tracker: resolve(root, 'src/preload/tracker.ts'),
          listener: resolve(root, 'src/preload/listener.ts'),
          overlay: resolve(root, 'src/preload/overlay.ts'),
          camera: resolve(root, 'src/preload/camera.ts')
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
          tracker: resolve(root, 'src/renderer/tracker.html'),
          listener: resolve(root, 'src/renderer/listener.html'),
          overlay: resolve(root, 'src/renderer/overlay.html'),
          camera: resolve(root, 'src/renderer/camera.html')
        }
      }
    }
  }
})
