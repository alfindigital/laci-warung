// Layar jualan: menu, pesanan, bayar, struk, dan batal.
import { h, fill, button, link, hint, actions, pageHead, empty, field, textInput, moneyInput, radios, radioValue, toast,
  formDialog, confirmDialog, guardForm, uangDari, printSheet, angkaList } from './ui.js';
import { app, aksi, simpan, hooks, mulaiContoh } from './ctx.js';
import { subtotal, saranUang, kembalian, sisaUtang, METODE } from './core.js';
import { rupiah, angka, bacaRupiah, nomorWa, linkWa } from './uang.js';
import { tulisHari } from './tanggal.js';
import { struk as teksStruk } from './teks.js';
import { idBaru } from './repo.js';

const jumlahItem = (c) => c.lines.reduce((a, l) => a + l.qty, 0);
const total = (c) => subtotal(c.lines) - c.discount;
const nama = (c, i) => c.label || `Pesanan ${i + 1}`;
let kategori = '';

export function viewJual(args) {
  if (args[0] === 'pesanan') return viewPesanan();
  if (args[0] === 'bayar') return viewBayar();
  return viewMenuJual();
}

// Id pesanan dibuat saat ketukan pertama, sebelum menunggu penyimpanan.
function idAktif() {
  if (!app.aktif) app.aktif = idBaru();
  return app.aktif;
}

function hargaBebas(sesudah) {
  const n = textInput('', { maxlength: '80', autofocus: true });
  const p = moneyInput(null);
  const c = moneyInput(null);
  formDialog('Harga bebas', [field('Nama barang', n), field('Harga (Rp)', p), field('Modal per satuan (boleh kosong)', c)], 'Masukkan', () => simpan(async () => {
    const item = { name: n.value, price: uangDari(p, 'Harga'), cost: uangDari(c, 'Modal', false) };
    if (!item.name.trim()) throw new Error('Nama barang harus diisi.');
    sesudah(await app.repo.tambahItem(idAktif(), item));
  }));
}

async function viewMenuJual() {
  const menu = (await app.repo.menu()).filter((m) => !m.arch);
  const dijual = menu.filter((m) => !m.sold);
  let carts = await app.repo.carts();
  const status = await app.repo.status();
  if (app.aktif && !carts.some((c) => c.id === app.aktif)) app.aktif = '';
  if (!menu.length && !carts.length) {
    delete document.body.dataset.keranjang;
    return [pageHead('Laci Warung'), empty('Isi menu dulu',
      h('p', {}, 'Masukkan barang jualanmu dan harganya. Sekali saja, lalu jualan tinggal ketuk.'),
      actions(link('Isi menu', '#/menu', 'btn--primary'), button('Coba contoh', () => aksi(async () => { await mulaiContoh(); await hooks.render(); }))),
      hint('Tanpa akun. Data tersimpan di HP ini saja. Jalan tanpa internet.'))];
  }

  const pesananBar = h('div', { class: 'chips orders', role: 'group', 'aria-label': 'Pesanan terbuka' });
  const lencana = new Map();
  const bar = h('div', { class: 'cartbar' });
  let cari = '';

  const gambar = () => {
    const aktif = carts.find((c) => c.id === app.aktif);
    pesananBar.hidden = !carts.length;
    fill(pesananBar,
      carts.map((c, i) => button(`${nama(c, i)} · ${angka(total(c))}`, () => { app.aktif = c.id; gambar(); }, 'chip', { 'aria-pressed': String(c.id === app.aktif) })),
      button('+ Pesanan lain', () => { app.aktif = idBaru(); gambar(); toast('Ketuk menu untuk mengisi pesanan baru.'); }, 'chip chip--new', { 'aria-pressed': String(!aktif && !!app.aktif) }));
    for (const [id, el] of lencana) {
      const n = aktif ? aktif.lines.filter((l) => l.itemId === id).reduce((a, l) => a + l.qty, 0) : 0;
      el.textContent = n ? `${n}x` : '';
    }
    if (aktif && aktif.lines.length) {
      document.body.dataset.keranjang = '1';
      fill(bar,
        h('a', { href: '#/jual/pesanan', class: 'cartbar__info', id: 'lihat-pesanan' },
          h('span', {}, `${jumlahItem(aktif)} item · ubah`), h('strong', {}, rupiah(total(aktif)))),
        link('Bayar', '#/jual/bayar', 'btn--primary cartbar__pay'));
    } else {
      delete document.body.dataset.keranjang;
      fill(bar);
    }
  };

  const terima = (cart) => {
    if (cart) {
      const i = carts.findIndex((c) => c.id === cart.id);
      if (i < 0) carts.push(cart);
      else if (carts[i].rev < cart.rev) carts[i] = cart;
    }
    gambar();
  };
  const tambah = (m) => aksi(async () => terima(await app.repo.tambahItem(idAktif(), m)));

  const cats = [...new Set(dijual.map((m) => m.cat).filter(Boolean))];
  if (!cats.includes(kategori)) kategori = '';
  const grid = h('div', { class: 'tiles' });
  const gambarMenu = () => {
    lencana.clear();
    const q = cari.trim().toLowerCase();
    fill(grid, dijual.filter((m) => (!kategori || m.cat === kategori) && (!q || m.name.toLowerCase().includes(q))).map((m) => {
      const n = h('span', { class: 'tile__n' });
      lencana.set(m.id, n);
      return h('button', { type: 'button', class: 'tile', onclick: () => tambah(m) },
        h('span', { class: 'tile__name' }, m.name), h('span', { class: 'tile__price' }, angka(m.price)), n);
    }), h('button', { type: 'button', class: 'tile tile--free', onclick: () => hargaBebas(terima) }, h('span', { class: 'tile__name' }, '+ Harga bebas'), h('span', { class: 'tile__price' }, 'ketik sendiri')));
  };
  const chipCats = cats.length > 1 ? h('div', { class: 'chips chips--row', role: 'group', 'aria-label': 'Kategori' }) : null;
  const gambarCats = () => chipCats && fill(chipCats, [['', 'Semua'], ...cats.map((c) => [c, c])].map(([v, l]) =>
    button(l, () => { kategori = v; gambarCats(); gambarMenu(); gambar(); }, 'chip', { 'aria-pressed': String(v === kategori) })));
  gambarCats();
  gambarMenu();
  gambar();

  return [
    h('h1', { class: 'sr' }, 'Jual'),
    status.open ? null : h('p', { class: 'note note--slim' }, h('span', {}, 'Laci belum dibuka.'), link('Buka laci', '#/laci', 'btn--small')),
    pesananBar,
    chipCats,
    dijual.length > 12 ? field('Cari menu', textInput('', { type: 'search', oninput: (e) => { cari = e.target.value; gambarMenu(); gambar(); } })) : null,
    grid,
    dijual.length ? null : hint('Semua menu sedang habis atau belum ada. Buka Lain, lalu Menu.'),
    bar,
  ];
}

async function cartAktif() {
  return app.aktif ? app.repo.cart(app.aktif) : null;
}
const takAda = () => [pageHead('Pesanan'), empty('Belum ada pesanan', h('p', {}, 'Ketuk menu di halaman Jual.'), link('Ke halaman Jual', '#/', 'btn--primary'))];

async function viewPesanan() {
  const cart = await cartAktif();
  if (!cart) return takAda();
  const id = cart.id;
  const daftar = h('ul', { class: 'lines' });
  const jumlah = h('div', {});
  let now = cart;
  const diskon = moneyInput(cart.discount || null, { placeholder: '0' });
  const gambarTotal = () => fill(jumlah, angkaList([['Subtotal', subtotal(now.lines)], now.discount ? ['Diskon', -now.discount] : null, ['Total', total(now), 'sum__big']]));
  const ubah = (fn, semua = true) => aksi(async () => {
    const next = await app.repo.ubahCart(id, fn);
    if (!next) { app.aktif = ''; location.hash = '#/'; return; }
    now = next;
    if (semua) gambarBaris();
    gambarTotal();
  });
  const baris = (key, fn) => (c) => { const l = c.lines.find((x) => x.key === key); if (l) fn(l, c); };
  function gambarBaris() {
    const fokus = document.activeElement?.id;
    fill(daftar, now.lines.map((l) => h('li', { class: 'line' },
      h('div', { class: 'line__head' }, h('strong', {}, l.name), h('span', {}, rupiah(l.price * l.qty))),
      h('div', { class: 'line__tools' },
        button(l.qty > 1 ? '-' : 'Hapus', () => ubah(baris(l.key, (x, c) => { if (x.qty > 1) x.qty -= 1; else c.lines.splice(c.lines.indexOf(x), 1); })), 'step', { id: `min-${l.key}`, 'aria-label': `Kurangi ${l.name}` }),
        h('span', { class: 'qty', 'aria-label': `Jumlah ${l.name}` }, String(l.qty)),
        button('+', () => ubah(baris(l.key, (x) => { x.qty = Math.min(999, x.qty + 1); })), 'step', { id: `plus-${l.key}`, 'aria-label': `Tambah ${l.name}` }),
        textInput(l.note, { class: 'note-input', placeholder: 'Catatan, mis. tanpa gula', maxlength: '120', id: `note-${l.key}`, 'aria-label': `Catatan untuk ${l.name}`,
          onchange: (e) => ubah(baris(l.key, (x) => { x.note = e.target.value.trim(); }), false) })))));
    document.getElementById(fokus)?.focus();
  }
  diskon.addEventListener('change', () => {
    const n = diskon.value.trim() ? bacaRupiah(diskon.value) : 0;
    if (n === null) { toast('Diskon: tulis angka saja.'); diskon.value = now.discount ? angka(now.discount) : ''; return; }
    if (n > subtotal(now.lines)) toast('Diskon dibatasi sebesar belanjaan.');
    ubah((c) => { c.discount = n; }, false).then(() => { diskon.value = now.discount ? angka(now.discount) : ''; });
  });
  gambarBaris();
  gambarTotal();
  return [
    pageHead('Pesanan', link('Tambah menu', '#/', 'btn--small')),
    field('Nama atau nomor meja', textInput(cart.label, { maxlength: '40', placeholder: 'Meja 3, Bu Rina', onchange: (e) => ubah((c) => { c.label = e.target.value; }, false) })),
    daftar,
    actions(button('+ Harga bebas', () => hargaBebas((c) => { now = c; gambarBaris(); gambarTotal(); }))),
    field('Diskon (Rp)', diskon),
    jumlah,
    link('Bayar', '#/jual/bayar', 'btn--primary btn--block'),
    hint('Belum mau bayar? Biarkan saja. Pesanan ini tersimpan.'),
    actions(button('Hapus pesanan ini', () => confirmDialog('Hapus pesanan?', 'Pesanan belum dibayar ini akan dibuang.', 'Hapus', () => simpan(async () => {
      await app.repo.buangCart(id);
      app.aktif = '';
      location.hash = '#/';
    }), 'btn--danger'), 'btn--danger')),
  ];
}

let metode = 'tunai';

async function viewBayar() {
  const cart = await cartAktif();
  if (!cart || !cart.lines.length) return takAda();
  const t = total(cart);
  const orang = (await app.repo.utang()).map((u) => u.name);
  const status = await app.repo.status();
  metode = 'tunai';
  const panel = h('div', {});
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  const kirim = h('button', { type: 'submit', class: 'btn btn--primary btn--block' });
  const diterima = moneyInput(null, { enterkeyhint: 'done' });
  const hasil = h('p', { class: 'change', 'aria-live': 'polite' });
  const pembeli = textInput(cart.label && !/^meja\b/i.test(cart.label) ? cart.label : '', { list: 'pelanggan', maxlength: '60' });
  const dp = moneyInput(null, { placeholder: '0' });
  const hitung = () => {
    const n = bacaRupiah(diterima.value);
    hasil.textContent = n === null ? '' : n >= t ? `Kembalian ${rupiah(n - t)}` : `Kurang ${rupiah(t - n)}`;
    hasil.classList.toggle('change--bad', n !== null && n < t);
  };
  diterima.addEventListener('input', hitung);
  const gambar = () => {
    pesan.textContent = '';
    hasil.textContent = '';
    kirim.textContent = { tunai: 'Terima tunai dan simpan', qris: 'Uang sudah masuk, simpan', transfer: 'Uang sudah masuk, simpan', utang: 'Catat utang' }[metode];
    if (metode === 'tunai') {
      fill(panel,
        h('div', { class: 'quick', role: 'group', 'aria-label': 'Uang cepat' }, saranUang(t).map((v, i) => button(i === 0 ? 'Uang pas' : angka(v), () => { diterima.value = angka(v); hitung(); }, '', { id: `uang-${i}` }))),
        field('Uang diterima (Rp)', diterima));
      hitung();
    } else if (metode === 'utang') {
      fill(panel, field('Nama pelanggan', pembeli), h('datalist', { id: 'pelanggan' }, orang.map((o) => h('option', { value: o }))),
        field('Dibayar tunai sekarang (boleh kosong)', dp, 'Sisanya jadi utang.'));
    } else {
      fill(panel, h('p', { class: 'note' }, `Aplikasi tidak mengecek pembayaran ${METODE[metode]}. Cek uangnya sudah masuk sebelum simpan.`));
    }
  };
  const cara = radios('Cara bayar', 'metode', Object.entries(METODE), 'tunai', (v) => { metode = v; gambar(); });
  cara.classList.add('radios--grid');
  const form = guardForm(async () => {
    pesan.textContent = '';
    kirim.disabled = true;
    try {
      let data = { method: metode };
      if (metode === 'tunai') data = { method: metode, received: uangDari(diterima, 'Uang diterima') };
      if (metode === 'utang') data = { method: metode, custName: pembeli.value, dp: uangDari(dp, 'Uang muka', false) ?? 0 };
      const { sale, sudah } = await app.repo.bayar(cart.id, data, cart.rev);
      // baru sampai di sini berarti transaksi penyimpanan sudah selesai
      app.aktif = '';
      location.replace(`#/struk/${sale.id}/${sudah ? 'sudah' : 'baru'}`);
    } catch (err) {
      pesan.textContent = (await simpan(async () => { throw err; }).catch((e) => e.pesan));
      kirim.disabled = false;
    }
  },
  cara,
  panel,
  // kembalian dan tombol simpan selalu kelihatan, juga di HP pendek
  h('div', { class: 'pay-foot' }, hasil, pesan, kirim));
  gambar();
  return [
    pageHead('Bayar', link('Kembali', '#/jual/pesanan', 'btn--small')),
    h('p', { class: 'total' }, h('span', {}, `${cart.label || 'Total'} · ${jumlahItem(cart)} item`), h('strong', {}, rupiah(t))),
    status.open ? null : h('p', { class: 'note' }, 'Laci belum dibuka. Tetap bisa simpan, tunainya ditanyakan saat buka laci.'),
    form,
  ];
}

// ---------- batal ----------
export async function mintaBatal(kind, id, sesudah) {
  const info = await aksi(() => app.repo.infoBatal(kind, id));
  if (!info) return;
  const alasan = textInput('', { maxlength: '200' });
  const hari = await app.repo.hariIni();
  const isi = [];
  if (info.target.day < hari) isi.push(h('p', { class: 'note' }, `Ini catatan tanggal ${tulisHari(info.target.day)}. Pembatalannya dicatat hari ini, jadi laporan tanggal lama tidak berubah.`));
  if (kind === 'jual' && info.refund) {
    isi.push(h('p', { class: 'total' }, h('span', {}, 'Uang yang harus kamu kembalikan'), h('strong', {}, rupiah(info.refund))));
    if (info.payback) isi.push(hint(`Termasuk ${rupiah(info.payback)} utang struk ini yang sudah terlanjur dibayar. Kalau pembayaran itu sebenarnya salah catat, tutup dulu ini dan batalkan pembayarannya di halaman Utang.`));
    isi.push(radios('Dikembalikan dari mana?', 'dari', [['laci', 'Tunai dari laci'], ['lain', 'Bukan dari laci', '(transfer, QRIS, dompet sendiri)']], ''));
  } else if (kind === 'jual' && info.target.method === 'utang') isi.push(hint('Utang dari struk ini ikut hilang. Tidak ada uang yang perlu dikembalikan.'));
  isi.push(field('Alasan batal', alasan));
  formDialog(kind === 'jual' ? `Batalkan struk ${info.target.no}?` : 'Batalkan catatan ini?', isi, 'Batalkan', (form) => simpan(async () => {
    const dari = radioValue(form, 'dari');
    await app.repo.batal(kind, id, alasan.value, { tunai: dari ? dari === 'laci' : undefined, lihat: info.refund });
    toast('Dibatalkan. Catatan aslinya tetap tersimpan.');
    sesudah();
  }), 'btn--danger');
}

// ---------- struk ----------
export async function viewStruk([id, keadaan]) {
  const got = await app.repo.jual(id);
  if (!got) return [pageHead('Struk'), empty('Struk tidak ditemukan', link('Ke halaman Jual', '#/', 'btn--primary'))];
  const { sale, batal } = got;
  const teks = teksStruk(sale, await app.repo.pengaturan(), batal);
  const nomor = textInput('', { inputmode: 'tel', maxlength: '20', placeholder: '0812...' });
  const wa = h('a', { class: 'btn', target: '_blank', rel: 'noopener noreferrer', href: linkWa('', teks) }, 'Kirim lewat WhatsApp');
  nomor.addEventListener('input', () => { wa.setAttribute('href', linkWa(nomor.value, teks)); });
  const salin = () => aksi(async () => {
    try { await navigator.clipboard.writeText(teks); } catch { throw new Error('Tidak bisa menyalin otomatis. Tekan lama teks struk lalu salin.'); }
    toast('Struk disalin.');
  });
  const baru = keadaan === 'baru' || keadaan === 'sudah';
  return [
    pageHead(batal ? `Struk ${sale.no} (batal)` : baru ? 'Tersimpan' : `Struk ${sale.no}`),
    keadaan === 'sudah' ? h('p', { class: 'note' }, 'Pesanan ini sudah tersimpan sebelumnya. Tidak dicatat dua kali.') : null,
    batal ? h('p', { class: 'problems-box' }, `Dibatalkan ${tulisHari(batal.day)}: ${batal.reason}`) : null,
    h('p', { class: 'total' }, h('span', {}, `Total · ${METODE[sale.method]}`), h('strong', {}, rupiah(sale.total))),
    sale.method === 'tunai' ? h('p', { class: 'kembali' }, h('span', {}, 'Kembalian'), h('strong', {}, rupiah(kembalian(sale)))) : null,
    sale.method === 'utang' ? h('p', { class: 'kembali' }, h('span', {}, `Utang ${sale.custName}`), h('strong', {}, rupiah(sisaUtang(sale)))) : null,
    sale.method === 'qris' || sale.method === 'transfer' ? h('p', { class: 'note' }, 'Cek uangnya sudah masuk.') : null,
    link('Pesanan baru', '#/', 'btn--primary btn--block'),
    h('pre', { class: 'struk', tabindex: '0', 'aria-label': 'Teks struk' }, teks),
    actions(button('Salin', salin), button('Cetak 58 mm', () => printSheet('struk', h('pre', { class: 'struk-cetak' }, teks)))),
    field('Nomor WhatsApp pembeli (boleh kosong)', nomor, nomorWa(nomor.value) ? null : 'Kalau kosong, kamu pilih kontaknya di WhatsApp.'),
    actions(wa),
    batal ? null : actions(button('Batalkan penjualan', () => mintaBatal('jual', sale.id, () => hooks.render()), 'btn--danger')),
  ];
}
