import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  // Empty prefix so ARGOCD_* are readable here. They stay in the dev server:
  // the token is attached while proxying and never reaches the browser bundle.
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.ARGOCD_SERVER
  const token = env.ARGOCD_TOKEN

  if (!target) {
    console.warn('\n  ARGOCD_SERVER is not set — API calls will 404. Copy .env.example to .env.local.\n')
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5273,
      proxy: target
        ? {
            '/api/v1': {
              target,
              changeOrigin: true,
              // ArgoCD is routinely fronted by a self-signed cert.
              secure: false,
              configure: (proxy) => {
                proxy.on('proxyReq', (proxyReq) => {
                  if (token) proxyReq.setHeader('authorization', `Bearer ${token}`)
                })
              },
            },
          }
        : undefined,
    },
  }
})
