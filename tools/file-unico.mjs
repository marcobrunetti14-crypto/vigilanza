// Crea dist/Vigilanza_Francesca.html: un solo file che si apre con doppio clic, senza server.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const b64 = p => readFileSync(new URL('../' + p, import.meta.url)).toString('base64');
const css = (read('css/theme.css') + read('css/app.css')).replace(/url\(\.\.\/(fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${b64(f)})`);
const data = `window.DATI={quesiti:${read('data/quesiti.json').trim()},fonti:${read('data/fonti.json').trim()}}`.replace(/</g, '\\u003c');
const html = read('index.html')
  .replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n/g, '')
  .replace(/href="icons\/icon.svg"/, () => `href="data:image/svg+xml;base64,${b64('icons/icon.svg')}"`)
  .replace(/<link rel="stylesheet" href="css\/theme.css">\n<link rel="stylesheet" href="css\/app.css">/, () => `<style>${css}</style>`)
  .replace(/<script src="(js\/[^"]+)"><\/script>/g, (_, f) => (f.endsWith('logic.js') ? `<script>${data}</script>\n` : '') + `<script>${read(f)}</script>`);
mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/Vigilanza_Francesca.html', import.meta.url), html);
