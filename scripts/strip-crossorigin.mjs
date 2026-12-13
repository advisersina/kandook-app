import { readFileSync, writeFileSync } from 'fs';
const p = 'dist/index.html';
let html = readFileSync(p, 'utf8');
html = html.replace(/<script type="module" crossorigin>/g, '<script type="module">');
html = html.replace(/<link([^>]*?) crossorigin(="[^"]*")?/g, '<link$1');
writeFileSync(p, html);
console.log('stripped crossorigin from dist/index.html');
