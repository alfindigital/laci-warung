// Menu jualan, layar menu, lembar gerobak.
import { h, fill, button, link, hint, actions, pageHead, empty, field, textInput, moneyInput, toast, formDialog, uangDari, printSheet, table } from './ui.js';
import { app, aksi, simpan, hooks, mulaiContoh } from './ctx.js';
import { rupiah, angka } from './uang.js';
import { tulisHari, hariSah } from './tanggal.js';

export function viewLain() {
  const item = (label, href, note) => h('li', {}, h('a', { href }, h('strong', {}, label), h('span', { class: 'hint' }, note)));
  return [
    pageHead('Lainnya'),
    h('ul', { class: 'hub' },
      item('Menu', '#/menu', 'Barang, harga, modal, habis'),
      item('Layar menu', '#/layar', 'Papan harga layar penuh'),
      item('Lembar gerobak', '#/gerobak', 'Kertas isian untuk dicetak'),
      item('Data', '#/data', 'Cadangan, CSV, nama toko, tema, hapus')),
    app.contoh ? null : actions(button('Coba contoh', () => aksi(async () => { await mulaiContoh(); location.hash = '#/'; }))),
  ];
}

function formMenu(item, cats) {
  const n = textInput(item?.name || '', { maxlength: '80' });
  const p = moneyInput(item?.price ?? null);
  const c = moneyInput(item?.cost ?? null);
  const k = textInput(item?.cat || '', { maxlength: '40', list: 'kat-menu' });
  const warn = h('p', { class: 'field-msg', 'aria-live': 'polite' });
  const cek = () => {
    const a = Number(p.value.replace(/\D/g, ''));
    const b = Number(c.value.replace(/\D/g, ''));
    warn.textContent = c.value && p.value && b >= a ? 'Modal sama atau lebih besar dari harga. Barang ini tidak untung. Cek lagi.' : '';
  };
  p.addEventListener('input', cek);
  c.addEventListener('input', cek);
  cek();
  formDialog(item ? 'Ubah menu' : 'Menu baru', [
    field('Nama', n), field('Harga jual (Rp)', p), field('Modal per porsi (boleh kosong)', c, 'Kira-kira biaya bahan satu porsi. Dipakai untuk menghitung laba.'), warn,
    field('Kategori (boleh kosong)', k), h('datalist', { id: 'kat-menu' }, cats.map((x) => h('option', { value: x }))),
    item ? hint('Harga baru hanya berlaku untuk penjualan berikutnya.') : null,
  ], 'Simpan', () => simpan(async () => {
    await app.repo.simpanMenu({ ...item, name: n.value, price: uangDari(p, 'Harga'), cost: uangDari(c, 'Modal', false), cat: k.value });
    toast('Menu tersimpan.');
    await hooks.render();
  }));
}

export async function viewMenu() {
  const menu = await app.repo.menu();
  const aktif = menu.filter((m) => !m.arch);
  const arsip = menu.filter((m) => m.arch);
  const cats = [...new Set(menu.map((m) => m.cat).filter(Boolean))];
  const jalan = (fn) => aksi(async () => { await fn(); await hooks.render(); });
  return [
    pageHead('Menu', button('+ Tambah', () => formMenu(null, cats), 'btn--primary')),
    aktif.length ? h('ul', { class: 'cards' }, aktif.map((m, i) => h('li', { class: 'card' },
      h('div', { class: 'card__head' }, h('h3', {}, m.name), h('strong', {}, rupiah(m.price))),
      hint([m.cat, m.cost === null ? 'modal belum diisi' : `modal ${angka(m.cost)}`].filter(Boolean).join(' · ')),
      m.cost !== null && m.cost >= m.price ? h('p', { class: 'field-msg' }, 'Modal sama atau di atas harga.') : null,
      actions(
        button(m.sold ? 'Habis (ketuk kalau ada lagi)' : 'Tandai habis', () => jalan(() => app.repo.ubahMenu(m.id, { sold: !m.sold })), m.sold ? 'btn--small btn--danger' : 'btn--small', { id: `habis-${m.id}`, 'aria-pressed': String(m.sold) }),
        button('Ubah', () => formMenu(m, cats), 'btn--small', { 'aria-label': `Ubah ${m.name}` }),
        button('Naik', () => jalan(() => app.repo.geserMenu(m.id, -1)), 'btn--small', { id: `naik-${m.id}`, disabled: i === 0, 'aria-label': `Naikkan ${m.name}` }),
        button('Turun', () => jalan(() => app.repo.geserMenu(m.id, 1)), 'btn--small', { id: `turun-${m.id}`, disabled: i === aktif.length - 1, 'aria-label': `Turunkan ${m.name}` }),
        button('Arsipkan', () => jalan(async () => { await app.repo.ubahMenu(m.id, { arch: true }); toast('Diarsipkan. Bisa dikembalikan di bawah.'); }), 'btn--small', { 'aria-label': `Arsipkan ${m.name}` })))))
      : empty('Menu masih kosong', h('p', {}, 'Tambah barang pertamamu.')),
    arsip.length ? h('details', {}, h('summary', {}, `Arsip (${arsip.length})`), h('ul', { class: 'list' }, arsip.map((m) => h('li', {},
      h('span', {}, m.name), h('strong', {}, rupiah(m.price)), button('Kembalikan', () => jalan(() => app.repo.ubahMenu(m.id, { arch: false })), 'btn--small'))))) : null,
  ];
}

// ---------- layar menu ----------
const PER_HALAMAN = 6;

export async function viewLayar(args, bersih) {
  const menu = (await app.repo.menu()).filter((m) => !m.arch && !m.sold);
  const toko = (await app.repo.pengaturan()).shop;
  const halaman = Math.max(1, Math.ceil(menu.length / PER_HALAMAN));
  let i = 0;
  let kunci = null;
  let selesai = false;
  const isi = h('ul', { class: 'layar__list' });
  const nomor = h('span', {});
  const gambar = () => {
    fill(isi, menu.slice(i * PER_HALAMAN, (i + 1) * PER_HALAMAN).map((m) => h('li', {}, h('span', {}, m.name), h('strong', {}, angka(m.price)))));
    nomor.textContent = halaman > 1 ? `${i + 1} / ${halaman}` : '';
  };
  gambar();
  const timer = setInterval(() => { i = (i + 1) % halaman; gambar(); }, 8000);
  const keluar = () => { location.hash = '#/lain'; };
  const tombol = (e) => { if (e.key === 'Escape') keluar(); };
  const jagaLayar = async () => {
    try {
      const k = await navigator.wakeLock?.request('screen');
      if (selesai) k?.release(); else kunci = k;
    } catch { /* tidak didukung atau ditolak */ }
  };
  const terlihat = () => { if (!document.hidden) jagaLayar(); };
  jagaLayar();
  document.addEventListener('keydown', tombol);
  document.addEventListener('visibilitychange', terlihat);
  bersih(() => {
    selesai = true;
    clearInterval(timer);
    kunci?.release().catch(() => {});
    document.removeEventListener('keydown', tombol);
    document.removeEventListener('visibilitychange', terlihat);
  });
  return h('button', { type: 'button', class: 'layar', onclick: keluar, 'aria-label': 'Papan menu. Ketuk untuk keluar.' },
    h('span', { class: 'layar__head' }, h('span', {}, toko || 'Menu'), nomor),
    menu.length ? isi : h('span', {}, 'Belum ada menu yang bisa ditampilkan.'),
    h('span', { class: 'layar__foot' }, 'Ketuk untuk keluar'));
}

// ---------- lembar gerobak ----------
export async function viewGerobak() {
  const menu = (await app.repo.menu()).filter((m) => !m.arch);
  const buka = await app.repo.sesiTerbuka();
  const toko = (await app.repo.pengaturan()).shop;
  const tgl = textInput(await app.repo.hariIni(), { type: 'date' });
  const gerobak = textInput(buka?.sesi.place || '', { maxlength: '40' });
  const orang = textInput(buka?.sesi.person || '', { maxlength: '40' });
  const awal = moneyInput(buka?.sesi.opening ?? null);
  const KOLOM = ['Menu', 'Dibawa', 'Sisa', 'Rusak', 'Terjual', 'Harga', 'Setoran'];
  const lembar = () => h('div', { class: 'lembar' },
    h('h1', {}, `Lembar gerobak${toko ? ' · ' + toko : ''}`),
    h('p', {}, `Tanggal: ${hariSah(tgl.value) ? tulisHari(tgl.value) : '................'}    Gerobak: ${gerobak.value || '................'}    Penjaga: ${orang.value || '................'}`),
    h('p', {}, `Uang awal: ${awal.value ? 'Rp ' + awal.value : 'Rp ................'}`),
    h('table', {}, h('thead', {}, h('tr', {}, KOLOM.map((k) => h('th', { scope: 'col' }, k)))),
      h('tbody', {}, [...menu.map((m) => [m.name, '', '', '', '', angka(m.price), '']), ['', '', '', '', '', '', ''], ['', '', '', '', '', '', ''], ['TOTAL', '', '', '', '', '', '']]
        .map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))),
    h('p', {}, 'Uang disetor: Rp ................    Selisih: Rp ................'),
    h('div', { class: 'ttd' }, h('span', {}, 'Yang menyerahkan'), h('span', {}, 'Yang menerima')));
  return [
    pageHead('Lembar gerobak'),
    hint('Satu kertas A4 per gerobak. Kolom kosong diisi pakai pulpen.'),
    field('Tanggal', tgl), field('Gerobak', gerobak), field('Penjaga', orang), field('Uang awal (Rp)', awal),
    menu.length > 28 ? h('p', { class: 'note' }, 'Menumu banyak, lembarnya bisa jadi lebih dari satu halaman.') : null,
    actions(button('Cetak lembar', () => printSheet('a4', lembar()), 'btn--primary')),
    menu.length ? table('Isi tabel', ['Menu', 'Harga'], menu.map((m) => [m.name, angka(m.price)])) : empty('Menu masih kosong', link('Isi menu', '#/menu', 'btn--primary')),
  ];
}
