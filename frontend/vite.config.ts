import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Saves the products inside the published site, so the dresses show even while
// the free server is asleep or its database is off (see src/lib/useProducts.ts).
function savedProducts(): Plugin {
  return {
    name: 'saved-products',
    apply: 'build',
    async generateBundle() {
      const api = loadEnv('production', import.meta.dirname, 'VITE_').VITE_API_URL
      try {
        const response = await fetch(`${api}/products`, { signal: AbortSignal.timeout(90_000) })
        const { products } = await response.json() as { products?: unknown[] }
        if (!products?.length) throw new Error(`no products (status ${response.status})`)
        this.emitFile({ type: 'asset', fileName: 'saved-products.json', source: JSON.stringify({ products }) })
      } catch (err) {
        // The site works without it, so never stop a build for this.
        this.warn(`The products couldn't be saved: ${(err as Error).message}`)
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), savedProducts()],
  // In production Vercel forwards these two to the API (see vercel.json).
  server: {
    proxy: {
      '/robots.txt': 'http://localhost:4000',
      '/sitemap.xml': 'http://localhost:4000',
    },
  },
})
