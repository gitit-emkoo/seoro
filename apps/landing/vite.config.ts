import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const siteUrl = (env.VITE_SITE_URL || '').replace(/\/$/, '')

  return {
    plugins: [
      react(),
      {
        name: 'seoro-html-env',
        transformIndexHtml(html) {
          // Vite %ENV% 치환이 비어 있으면 깨지므로, 절대 URL이 없을 땐 origin-relative로 둔다.
          return html
            .replaceAll('%VITE_SITE_URL%/', siteUrl ? `${siteUrl}/` : '/')
            .replaceAll('%VITE_SITE_URL%', siteUrl)
        },
      },
    ],
    appType: 'spa',
    server: {
      // Keep clear of apps/web (Next on 3000) when `npm run dev` starts all workspaces.
      port: 5173,
      strictPort: true,
    },
    preview: {
      port: 5173,
      strictPort: true,
    },
  }
})
