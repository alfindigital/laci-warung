// Kerangka aplikasi: rute, spanduk status, mulai.
import { h, fill, button, link, pageHead, toast, clearSheet } from './ui.js';
import { app, hooks, buka, tema, aksi, tutupContoh, unduhCadangan } from './ctx.js';
import { perluCadangan } from './repo.js';
import { tulisWaktu } from './tanggal.js';
import * as jual from './view-jual.js';
import * as laci from './view-laci.js';
import * as catatan from './view-catatan.js';
import * as lain from './view-lain.js';
import * as data from './view-data.js';

const main = document.getElementById('main');
const banners = document.getElementById('banners');
const ROUTES = {
  '': [jual.viewJual, 'jual'],
  jual: [jual.viewJual, 'jual'],
  struk: [jual.viewStruk, 'jual'],
  laci: [laci.viewLaci, 'laci'],
  keluar: [laci.viewKeluar, 'keluar'],
  utang: [catatan.viewUtang, 'utang'],
  laporan: [catatan.viewLaporan, 'laporan'],
  lain: [lain.viewLain, 'lain'],
  menu: [lain.viewMenu, 'lain'],
  gerobak: [lain.viewGerobak, 'lain'],
  layar: [lain.viewLayar, 'lain'],
  data: [data.viewData, 'lain'],
};

let currentHash = null;
let urutan = 0;
let basi = false; // ada perubahan dari tab lain yang belum ditampilkan
let cleanups = [];

async function render() {
  const giliran = (urutan += 1);
  const hash = location.hash;
  const [name, ...args] = hash.replace(/^#\/?/, '').split('/');
  const [view, tab] = Object.hasOwn(ROUTES, name) ? ROUTES[name] : [null, ''];
  const lama = cleanups;
  cleanups = [];
  const nanti = [];
  let content;
  try {
    content = view ? await view(args, (fn) => nanti.push(fn)) : [pageHead('Halaman tidak ada'), link('Ke halaman jual', '#/', 'btn--primary')];
  } catch (err) {
    console.warn(err);
    content = [pageHead('Data tidak bisa dibaca'), h('p', {}, 'Penyimpanan browser menolak dibuka. Muat ulang halaman. Jangan hapus data situs.')];
  }
  if (giliran !== urutan) { nanti.forEach((fn) => fn()); cleanups = lama; return; }
  lama.forEach((fn) => fn());
  cleanups = nanti;
  clearSheet();
  basi = false;
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const first = currentHash === null;
  const moved = currentHash !== hash;
  currentHash = hash;
  const y = window.scrollY;
  const focused = document.activeElement?.id;
  document.body.dataset.rute = name || 'jual';
  if (!(name === '' || name === 'jual')) delete document.body.dataset.keranjang;
  fill(main, content);
  await renderBanners();
  window.scrollTo(0, moved ? 0 : y);
  if (moved && !first) main.focus({ preventScroll: true });
  else if (!moved && focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

async function renderBanners() {
  const list = [];
  const banner = (text, cls, ...extra) => list.push(h('div', { class: 'banner ' + cls, role: cls ? 'alert' : null }, h('span', {}, text), ...extra));
  if (app.contoh) {
    banner('DATA CONTOH. Semuanya karangan. Data aslimu tidak tersentuh.', 'banner--contoh',
      button('Keluar dari contoh', () => aksi(async () => { await tutupContoh(); location.hash = '#/'; await render(); toast('Contoh ditutup.'); }), 'btn--small'));
  }
  const status = await app.repo.status();
  if (basi) banner('Data berubah di tab lain.', '', button('Muat ulang tampilan', () => render(), 'btn--small'));
  if (status.lastAt && status.now < status.lastAt - 60000) {
    banner(`Jam HP (${tulisWaktu(status.now)}) lebih awal dari catatan terakhir (${tulisWaktu(status.lastAt)}). Betulkan jam HP dulu.`, 'banner--bad');
  }
  if (app.repo.rusak.size) banner(`${app.repo.rusak.size} catatan rusak dan TIDAK ikut dihitung. Unduh cadangan, isinya tersimpan di situ.`, 'banner--bad', link('Menu Data', '#/data', 'btn--small'));
  if (!app.contoh && perluCadangan(status)) {
    banner(status.backup ? 'Cadangan terakhir sudah lebih dari 7 hari.' : 'Kamu belum pernah membuat cadangan.', '',
      button('Unduh cadangan', () => aksi(async () => { await unduhCadangan(); await render(); toast('Cadangan diunduh. Pindahkan ke tempat aman.'); }), 'btn--small'));
  }
  fill(banners, list);
}

const sedangNgetik = () => document.getElementById('dlg').open || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

hooks.render = render;
hooks.banners = renderBanners;
hooks.lain = async (jenis) => {
  if (jenis === 'mode') { document.getElementById('dlg').close(); await buka(); await render(); return; }
  if (sedangNgetik()) { basi = true; await renderBanners(); } else await render();
};

async function mulai() {
  tema.apply();
  document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  try {
    await buka();
  } catch (err) {
    console.warn(err);
    fill(main, pageHead('Penyimpanan diblokir'), h('p', {}, 'Browser ini tidak mengizinkan aplikasi menyimpan data, jadi kamu belum bisa mencatat jualan. Jangan pakai mode samaran. Lalu muat ulang.'));
    return;
  }
  try {
    app.persisted = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
  } catch { app.persisted = false; }
  window.addEventListener('hashchange', () => { const d = document.getElementById('dlg'); if (d.open) d.close(); render(); });
  window.addEventListener('afterprint', clearSheet);
  window.addEventListener('storage', (e) => { if (e.key === 'laciwarung:tema') tema.apply(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !sedangNgetik()) render(); });
  await render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* mode offline itu bonus */ });
  }
}
mulai();
