// Aturan keras proyek, diperiksa otomatis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const list = (dir) => readdirSync(new URL(dir + '/', root)).map((f) => `${dir}/${f}`);
const js = list('js');
const all = [...js, ...list('css'), ...list('tests'), ...list('tools'), 'index.html', 'sw.js', 'manifest.webmanifest', '_headers', 'README.md', 'package.json', 'LICENSE'];
const LOGIC = ['uang', 'tanggal', 'core', 'schema', 'repo', 'teks', 'sample', 'db'];

test('tidak ada innerHTML, eval, penulisan HTML mentah, atau atribut style', () => {
  for (const f of js) assert.doesNotMatch(read(f), /innerHTML|outerHTML|insertAdjacentHTML|DOMParser|document\.write|\beval\(|new Function|[{,]\s*style:|setAttribute\(['"]style|\.style\b/, f);
});

test('tidak ada em dash di berkas mana pun', () => {
  for (const f of all) assert.ok(!read(f).includes('\u2014'), f);
});

test('tidak ada permintaan keluar; satu-satunya alamat luar adalah wa.me', () => {
  for (const f of [...js, ...list('css'), 'index.html', 'manifest.webmanifest']) {
    const urls = read(f).match(/https?:\/\/[^\s'"`)$]+/g) || [];
    assert.deepEqual(urls, f === 'js/uang.js' ? ['https://wa.me/'] : [], f);
    assert.doesNotMatch(read(f), /XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bfetch\(|@import|url\(/, f);
  }
  // wa.me hanya dipasang sebagai tautan yang diketuk pengguna
  for (const f of js) assert.doesNotMatch(read(f), /window\.open|location\.(assign|replace|href\s*=)\s*\(?\s*linkWa/, f);
});

test('CSP ketat di halaman dan header', () => {
  const want = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
  assert.ok(read('index.html').includes(`content="${want}"`));
  assert.ok(read('_headers').includes(`Content-Security-Policy: ${want}; frame-ancestors 'none'`));
  assert.doesNotMatch(read('index.html'), /<script(?![^>]*src=)|\son\w+=|\sstyle=/);
});

test('tidak ada dependensi', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('service worker menyimpan semua berkas aplikasi', () => {
  const sw = read('sw.js');
  for (const f of [...js, 'css/style.css', 'index.html', 'manifest.webmanifest', ...list('icons')]) assert.ok(sw.includes(`'${f}'`), f);
  assert.ok(sw.includes("startsWith('laci-warung-')"));
});

test('setiap nama yang diimpor memang diekspor', () => {
  for (const f of js) {
    for (const [, names, from] of read(f).matchAll(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([^']+)';/gm)) {
      assert.ok(existsSync(new URL(`js/${from}`, root)), from);
      const src = read(`js/${from}`);
      for (const n of names.split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
        assert.match(src, new RegExp(`export\\s+(async\\s+)?(function|const|let|class)\\s+${n}\\b|export\\s*\\{[^}]*\\b${n}\\b`), `${f} mengimpor ${n} dari ${from}`);
      }
    }
  }
});

test('logika murni tidak menyentuh halaman', () => {
  for (const f of LOGIC) assert.doesNotMatch(read(`js/${f}.js`), /\bdocument\.|\bwindow\.|localStorage|sessionStorage|from '\.\/(ui|ctx|view-)/, f);
  for (const f of js) if (f !== 'js/db.js') assert.doesNotMatch(read(f), /indexedDB|IDBKeyRange|\.transaction\(/, f);
});

test('uang tidak pernah lewat pecahan', () => {
  for (const f of js) assert.doesNotMatch(read(f), /parseFloat|\.toFixed\(/, f);
});

test('catatan uang hanya ditambah: tidak ada ubah atau hapus di penyimpanan', () => {
  const repo = read('js/repo.js');
  for (const s of ['sales', 'voids', 'payments', 'expenses', 'moves']) assert.doesNotMatch(repo, new RegExp(`t\\.(put|del)\\('${s}'`), s);
});

test('pesan singkat tidak menutupi tombol, sasaran ketuk minimal 44px', () => {
  const css = read('css/style.css');
  assert.match(css, /\.toast\s*\{[^}]*pointer-events: none/);
  assert.match(css, /\.btn\s*\{[^}]*min-height: 44px; min-width: 44px/);
});

test('warna teks cukup kontras (AA) di tema terang dan gelap', () => {
  const css = read('css/style.css');
  const tema = (sel) => Object.fromEntries([...css.slice(css.indexOf(sel)).split('}')[0].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const rasio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const gelap = tema(':root[data-theme="gelap"]');
  assert.deepEqual(tema(':root:not([data-theme="terang"])'), gelap, 'dua blok gelap harus sama');
  for (const t of [tema(':root {'), gelap]) {
    const pasangan = [['ink', 'bg'], ['ink', 'surface'], ['muted', 'bg'], ['muted', 'surface'], ['on-primary', 'primary'], ['bad', 'bg'], ['bad', 'surface'], ['bad', 'bad-bg'], ['ink', 'bad-bg'], ['ink', 'note-bg'], ['muted', 'note-bg'], ['ok', 'surface'], ['ok', 'bg'], ['on-head', 'head'], ['primary', 'surface']];
    for (const [a, b] of pasangan) assert.ok(rasio(t[a], t[b]) >= 4.5, `${a} di ${b}: ${rasio(t[a], t[b]).toFixed(2)}`);
  }
});
