// Utang pelanggan dan laporan.
import { h, button, link, hint, actions, pageHead, section, empty, field, textInput, textArea, moneyInput, radios, radioValue, toast, guardForm, uangDari, angkaList, table } from './ui.js';
import { app, aksi, simpan, hooks } from './ctx.js';
import { METODE, sisaUtang } from './core.js';
import { rupiah, angka, linkWa } from './uang.js';
import { tulisHari, jamLokal, geserHari, hariSah } from './tanggal.js';
import { pengingat } from './teks.js';
import { mintaBatal } from './view-jual.js';

export async function viewUtang([kunci]) {
  if (kunci) return viewPelanggan(decodeURIComponent(kunci));
  const orang = await app.repo.utang();
  const belum = orang.filter((o) => o.saldo > 0);
  const lunas = orang.filter((o) => o.saldo <= 0);
  const item = (o) => h('li', {}, h('a', { href: `#/utang/${encodeURIComponent(o.cust)}` }, o.name), h('strong', {}, rupiah(o.saldo)));
  return [
    pageHead('Utang'),
    belum.length ? [angkaList([[`Belum dibayar, ${belum.length} orang`, belum.reduce((a, o) => a + o.saldo, 0), 'sum__big']]), h('ul', { class: 'list' }, belum.map(item))]
      : empty('Tidak ada utang', h('p', {}, 'Utang muncul kalau kamu pilih cara bayar Utang di halaman Jual.')),
    lunas.length ? h('details', {}, h('summary', {}, `Sudah lunas (${lunas.length})`), h('ul', { class: 'list' }, lunas.map(item))) : null,
  ];
}

async function viewPelanggan(cust) {
  const p = await app.repo.pelanggan(cust);
  if (!p.sales.length) return [pageHead('Utang'), empty('Pelanggan tidak ditemukan', link('Daftar utang', '#/utang'))];
  const batal = new Map(p.voids.map((v) => [v.id, v]));
  const jml = moneyInput(null);
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  const form = p.saldo > 0 ? guardForm(async (f) => {
    pesan.textContent = '';
    try {
      await simpan(async () => {
        const cara = radioValue(f, 'cara');
        if (!cara) throw new Error('Pilih tunai atau bukan.');
        await app.repo.bayarUtang({ cust, amount: uangDari(jml, 'Jumlah'), cash: cara === 'tunai' });
      });
      toast('Pembayaran tersimpan.');
      await hooks.render();
    } catch (err) { pesan.textContent = err.pesan || err.message; }
  },
  h('h2', {}, 'Terima bayaran'),
  field('Jumlah (Rp)', jml),
  actions(button(`Lunas ${angka(p.saldo)}`, () => { jml.value = angka(p.saldo); }, 'btn--small')),
  radios('Cara', 'cara', [['tunai', 'Tunai', '(masuk laci)'], ['lain', 'Transfer atau QRIS', '(cek uangnya sudah masuk)']], 'tunai'),
  pesan, h('button', { type: 'submit', class: 'btn btn--primary btn--block' }, 'Simpan pembayaran')) : null;

  let ingat = null;
  if (p.saldo > 0) {
    const teks = textArea(pengingat(p.name, p.saldo, (await app.repo.pengaturan()).shop), { rows: '5' });
    const nomor = textInput('', { inputmode: 'tel', maxlength: '20', placeholder: '0812...' });
    const wa = h('a', { class: 'btn', target: '_blank', rel: 'noopener noreferrer' }, 'Buka WhatsApp');
    const perbarui = () => wa.setAttribute('href', linkWa(nomor.value, teks.value));
    nomor.addEventListener('input', perbarui);
    teks.addEventListener('input', perbarui);
    perbarui();
    ingat = h('details', {}, h('summary', {}, 'Ingatkan lewat WhatsApp'), field('Pesan', teks), field('Nomor WhatsApp (boleh kosong)', nomor), actions(wa,
      button('Salin pesan', () => aksi(async () => {
        try { await navigator.clipboard.writeText(teks.value); } catch { throw new Error('Tidak bisa menyalin otomatis. Tekan lama teksnya lalu salin.'); }
        toast('Pesan disalin.');
      }))));
  }

  const riwayat = [
    ...p.sales.map((s) => ({ at: s.at, el: h('li', {},
      h('a', { href: `#/struk/${s.id}` }, `${tulisHari(s.day)} · utang struk ${s.no}${batal.has(s.id) ? ' (batal)' : ''}`),
      h('strong', { class: batal.has(s.id) ? 'struck' : '' }, '+' + rupiah(sisaUtang(s)))) })),
    ...p.payments.map((x) => ({ at: x.at, el: h('li', {},
      h('span', {}, `${tulisHari(x.day)} ${jamLokal(x.at)} · bayar ${x.cash ? 'tunai' : 'non-tunai'}${batal.has(x.id) ? ' (batal)' : ''}`),
      h('strong', { class: batal.has(x.id) ? 'struck' : '' }, '-' + rupiah(x.amount)),
      batal.has(x.id) ? null : button('Batalkan', () => mintaBatal('bayar', x.id, () => hooks.render()), 'btn--small', { 'aria-label': `Batalkan pembayaran ${rupiah(x.amount)}` })) })),
    ...p.voids.filter((v) => v.payback).map((v) => ({ at: v.at, el: h('li', {}, h('span', {}, `${tulisHari(v.day)} · kelebihan bayar dikembalikan`), h('strong', {}, '+' + rupiah(v.payback))) })),
  ].sort((a, b) => b.at - a.at);

  return [
    pageHead(p.name, link('Semua', '#/utang', 'btn--small')),
    angkaList([['Sisa utang', p.saldo, 'sum__big']]),
    form, ingat,
    section('Riwayat', h('ul', { class: 'list' }, riwayat.map((r) => r.el))),
    hint('Bayar utang bukan penjualan baru dan bukan laba. Labanya sudah dihitung waktu barangnya terjual.'),
  ];
}

// ---------- laporan ----------
let rentang = null; // null = hari ini
const BATAS = 50;

export async function viewLaporan() {
  const hari = await app.repo.hariIni();
  const [dari, sampai] = rentang || [hari, hari];
  const r = await app.repo.laporan(dari, sampai);
  const atur = (a, b) => { rentang = a === hari && b === hari ? null : [a, b]; hooks.render(); };
  const d1 = textInput(dari, { type: 'date', id: 'dari' });
  const d2 = textInput(sampai, { type: 'date', id: 'sampai' });
  const ganti = () => {
    if (!hariSah(d1.value) || !hariSah(d2.value)) return;
    const [a, b] = d1.value <= d2.value ? [d1.value, d2.value] : [d2.value, d1.value];
    atur(a, b);
  };
  d1.addEventListener('change', ganti);
  d2.addEventListener('change', ganti);
  const cepat = [['Hari ini', hari, hari], ['Kemarin', geserHari(hari, -1), geserHari(hari, -1)], ['7 hari', geserHari(hari, -6), hari], ['30 hari', geserHari(hari, -29), hari]];
  const banyakHari = dari !== sampai;
  const semua = [...r.isi.sales].sort((a, b) => b.at - a.at);
  const list = h('ul', { class: 'list' });
  let tampil = 0;
  const lagi = button('Tampilkan lagi', () => tambah());
  function tambah() {
    list.append(...semua.slice(tampil, tampil + BATAS).map((s) => {
      const x = r.isi.batal.has(s.id);
      return h('li', {}, h('a', { href: `#/struk/${s.id}` }, `${banyakHari ? tulisHari(s.day) + ' ' : ''}${jamLokal(s.at)} · ${s.no} · ${METODE[s.method]}${s.label ? ' · ' + s.label : ''}${x ? ' (batal)' : ''}`),
        h('strong', { class: x ? 'struck' : '' }, rupiah(s.total)));
    }));
    tampil += BATAS;
    lagi.hidden = tampil >= semua.length;
  }
  tambah();
  const asli = new Map(r.isi.undoneSales.map((s) => [s.id, s]));
  const dibatalkan = r.isi.voids.filter((v) => v.kind === 'jual' && asli.has(v.id));
  const lamaBatal = dibatalkan.filter((v) => asli.get(v.id).day < dari);

  return [
    pageHead('Laporan'),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Pilih rentang' }, cepat.map(([l, a, b]) => button(l, () => atur(a, b), 'chip', { 'aria-pressed': String(a === dari && b === sampai), id: `cepat-${l.replace(' ', '')}` }))),
    h('div', { class: 'pair' }, field('Dari', d1), field('Sampai', d2)),
    h('div', { class: 'laba' },
      h('span', {}, r.belumLengkap ? 'Laba (BELUM LENGKAP)' : 'Laba'),
      h('strong', {}, rupiah(r.laba)),
      r.belumLengkap ? h('p', {}, (r.isi.undoneSales.length
        ? 'Ada barang terjual atau dibatalkan yang modalnya belum diisi, jadi angka ini belum pas.'
        : `Penjualan ${rupiah(r.tanpaModal)} belum ada modalnya, jadi laba aslinya lebih kecil dari angka ini.`) + ' Isi modal per porsi di Menu untuk jualan berikutnya.') : null,
      h('p', {}, r.metode === 'kas'
        ? 'Cara kas: omzet dikurangi semua belanja bahan dan biaya.'
        : 'Cara modal per porsi: omzet dikurangi modal barang terjual dan biaya. Belanja bahan tidak dikurangkan lagi.')),
    angkaList([
      ['Penjualan sebelum diskon', r.kotor],
      ['Diskon', -r.diskon],
      ['Omzet', r.omzet, 'sum__big'],
      r.metode === 'kas' ? ['Belanja bahan', -r.bahan] : ['Modal barang terjual', -r.modal],
      ['Biaya', -r.biaya],
      ['Jumlah transaksi', String(r.trx)],
    ]),
    section('Cara bayar', angkaList([
      ['Tunai', r.per.tunai], ['QRIS', r.per.qris], ['Transfer', r.per.transfer], ['Utang (nilai struk)', r.per.utang],
      r.dpTunai ? ['di antaranya uang muka tunai', r.dpTunai] : null,
      ['Utang baru yang belum dibayar', r.utangBaru],
      r.bayarUtang ? ['Utang lama diterima (bukan omzet)', r.bayarUtang] : null,
      r.metode === 'kas' ? null : ['Belanja bahan (tidak mengurangi laba)', r.bahan],
    ])),
    lamaBatal.length ? h('p', { class: 'note' }, `Angka di atas sudah dikurangi ${lamaBatal.length} pembatalan struk dari tanggal sebelumnya.`) : null,
    section('Paling laris', r.laris.length ? table('Barang terjual, sesudah diskon', ['Barang', 'Jumlah', 'Rupiah'], r.laris.slice(0, 30).map((i) => [i.name, angka(i.qty), angka(i.total)])) : hint('Belum ada penjualan di rentang ini.')),
    semua.length ? section('Transaksi', list, lagi) : null,
    dibatalkan.length ? section('Dibatalkan di rentang ini', h('ul', { class: 'list' }, dibatalkan.map((v) => {
      const s = asli.get(v.id);
      return h('li', {}, h('a', { href: `#/struk/${s.id}` }, `Struk ${s.no} (${tulisHari(s.day)}): ${v.reason}`), h('strong', {}, rupiah(s.total)));
    }))) : null,
    actions(link('Unduh CSV di menu Data', '#/data')),
  ];
}
