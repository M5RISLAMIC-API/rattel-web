import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Every build carries an id. `index.html` may sit in a host's cache for a few
 * minutes; the inline loader in it compares its own id with `build.json`
 * (fetched with cache: 'no-store') and reloads once when they differ, so a
 * republish is picked up without asking anyone to hard-refresh.
 */
const buildId = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)

function buildStamp() {
  return {
    name: 'rattel-build-stamp',
    transformIndexHtml(html: string) {
      const head = [
        `<script>window.__BUILD__='${buildId}';</script>`,
        `<script>(function(){try{fetch('./build.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(j){if(!j||!j.id||j.id===window.__BUILD__)return;var k='rattel:build';if(sessionStorage.getItem(k)===j.id)return;sessionStorage.setItem(k,j.id);location.replace(location.pathname+'?v='+j.id+location.hash)}).catch(function(){})}catch(e){}})();</script>`,
      ].join('\n    ')
      return html.replace('</head>', `  ${head}\n  </head>`)
    },
    generateBundle(this: unknown) {
      const ctx = this as { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }
      ctx.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ id: buildId }) })
    },
  }
}

export default defineConfig({
  plugins: [react(), buildStamp()],
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0 },
})
