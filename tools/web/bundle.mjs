// Bundles the page scripts for the shared site.  node bundle.mjs <web folder> <share folder> <entry> [entry ...]
// Only the parts of three.js that a page uses are kept, code used by two pages is stored once, and Rapier's wasm moves out of the script into shared/rapier.bin.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve, dirname, relative } from 'node:path';
const [, , WEB, OUT, ...entries] = process.argv, web = resolve(WEB), out = resolve(OUT), V = `${web}/shared/vendor`;
const paths = { name: 'paths', setup(b) {
  b.onResolve({ filter: /^three$/ }, () => ({ path: resolve(`${V}/three/three.module.js`), sideEffects: false }));
  b.onResolve({ filter: /^three\/addons\// }, a => ({ path: resolve(`${V}/three/addons/${a.path.slice(13)}`), sideEffects: false }));
  b.onResolve({ filter: /^\/(shared|inspect|play)\// }, a => ({ path: resolve(web + a.path) }));
  b.onLoad({ filter: /rapier\.mjs$/ }, a => {
    let s = readFileSync(a.path, 'utf8'); const m = s.match(/module_or_path:\w+\.toByteArray\("([A-Za-z0-9+/=_-]+)"\)\.buffer/); if (!m) throw new Error('rapier.mjs: embedded wasm not found');
    mkdirSync(`${out}/shared`, { recursive: true }); writeFileSync(`${out}/shared/rapier.bin`, gzipSync(Buffer.from(m[1], 'base64'), { level: 9 }));
    s = s.replace(m[0], () => 'module_or_path:rapierWasm()') + `
async function rapierWasm() { const u = '../shared/rapier.bin', e = globalThis.early?.[u], b = e ? await e.bytes : new Uint8Array(await fetch(u).then(r => { if (!r.ok) throw new Error(u + ': ' + r.status); return r.arrayBuffer(); })); return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b.buffer; }`; return { contents: s.replace(/\n\/\/# sourceMappingURL.*/, ''), loader: 'js' };
  });
} };
// three.js keeps its shaders as text: drop their comments and indentation
const slim = { name: 'slim', setup(b) { b.onLoad({ filter: /three\.(module|core)\.js$/ }, a => ({ loader: 'js', contents: readFileSync(a.path, 'utf8').replace(/^(\s*(?:const|var|let) \w+ = )"((?:[^"\\\n]|\\.)*\\n(?:[^"\\\n]|\\.)*)";$/gm, (_, h, t) => `${h}"${t.replace(/\\t/g, ' ').replace(/ *\/\/(?:(?!\\n).)*/g, '').replace(/ {2,}/g, ' ').replace(/(?:\\n ?)+/g, '\\n')}";`) })); } };
const r = await build({ entryPoints: Object.fromEntries(entries.map(e => [e.replace(/\.m?js$/, ''), `${web}/${e}`])), outdir: out, bundle: true, format: 'esm', splitting: true, chunkNames: 'shared/js/[hash]', minify: true, target: 'es2022', legalComments: 'none', charset: 'utf8', define: { __PACKED__: 'true' }, plugins: [paths, slim], metafile: true, logLevel: 'warning' });
const files = Object.entries(r.metafile.outputs).map(([f, o]) => ({ file: relative(out, resolve(f)).replaceAll('\\', '/'), bytes: o.bytes, entry: o.entryPoint && relative(web, resolve(o.entryPoint)).replaceAll('\\', '/'), needs: o.imports.filter(i => i.kind === 'import-statement').map(i => relative(out, resolve(i.path)).replaceAll('\\', '/')), later: o.imports.filter(i => i.kind === 'dynamic-import').map(i => relative(out, resolve(i.path)).replaceAll('\\', '/')) }));
console.log(JSON.stringify(files));
