// Teks struk, pengingat utang, dan CSV. Murni.
import { angka, rupiah } from './uang.js';
import { tulisWaktu, jamLokal, hariLokal } from './tanggal.js';
import { METODE, kembalian, sisaUtang } from './core.js';

export const LEBAR = 32; // huruf per baris di kertas 58 mm

function bungkus(teks, lebar = LEBAR) {
  const out = [];
  let baris = '';
  for (let kata of String(teks).split(' ')) {
    while (kata.length > lebar) {
      if (baris) out.push(baris);
      baris = '';
      const n = /[\uD800-\uDBFF]/.test(kata[lebar - 1]) ? lebar - 1 : lebar; // jangan membelah emoji
      out.push(kata.slice(0, n));
      kata = kata.slice(n);
    }
    if (baris && baris.length + 1 + kata.length > lebar) { out.push(baris); baris = kata; }
    else baris = baris ? `${baris} ${kata}` : kata;
  }
  if (baris) out.push(baris);
  return out;
}
const tengah = (t) => bungkus(t).map((b) => ' '.repeat(Math.floor((LEBAR - b.length) / 2)) + b);
const kiriKanan = (a, b) => (a.length + b.length + 1 <= LEBAR ? [a + ' '.repeat(LEBAR - a.length - b.length) + b] : [...bungkus(a), b.padStart(LEBAR)]);
const GARIS = '-'.repeat(LEBAR);

export function struk(sale, setelan, batal = null) {
  const out = [];
  if (setelan.shop) out.push(...tengah(setelan.shop));
  out.push(...kiriKanan(`No. ${sale.no}`, tulisWaktu(sale.at)));
  if (sale.label) out.push(...bungkus(sale.label));
  if (batal) out.push(...tengah('** DIBATALKAN **'));
  out.push(GARIS);
  for (const l of sale.lines) {
    out.push(...bungkus(l.name));
    out.push(...kiriKanan(`  ${l.qty} x ${angka(l.price)}`, angka(l.price * l.qty)));
    if (l.note) out.push(...bungkus(l.note, LEBAR - 2).map((b) => '  ' + b));
  }
  out.push(GARIS);
  if (sale.discount) out.push(...kiriKanan('Subtotal', angka(sale.total + sale.discount)), ...kiriKanan('Diskon', '-' + angka(sale.discount)));
  out.push(...kiriKanan('TOTAL', rupiah(sale.total)));
  out.push(...kiriKanan('Bayar', METODE[sale.method]));
  if (sale.method === 'tunai') out.push(...kiriKanan('Diterima', angka(sale.received)), ...kiriKanan('Kembali', angka(kembalian(sale))));
  if (sale.method === 'utang') {
    out.push(...bungkus(`Atas nama ${sale.custName}`));
    if (sale.dp) out.push(...kiriKanan('Dibayar dulu', angka(sale.dp)));
    out.push(...kiriKanan('Sisa utang', rupiah(sisaUtang(sale))));
  }
  if (setelan.footer) out.push(GARIS, ...tengah(setelan.footer));
  return out.join('\n');
}

export const pengingat = (nama, saldo, toko) =>
  `Halo ${nama}, maaf mengganggu. Di catatan kami${toko ? ` (${toko})` : ''} masih ada utang ${rupiah(saldo)}. Kalau sudah longgar, boleh dibayar ya. Kalau ada yang tidak cocok, kabari saja. Terima kasih banyak.`;

// ---------- CSV ----------
// Teks yang bisa dibaca Excel sebagai rumus diberi kutip tunggal. Angka asli dibiarkan.
export function selCsv(v) {
  if (typeof v === 'number') return String(v);
  let s = String(v ?? '');
  if (/^\s*[=+\-@]|^[\t\r\n]/.test(s)) s = "'" + s;
  // Excel berbahasa Indonesia memisah kolom di titik koma, jadi awal potongannya ikut dijaga.
  s = s.replace(/[;\t\r\n](?=[\s"]*[=+\-@])/g, "$&'");
  return /[",;\r\n\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export const csv = (rows) => '\uFEFF' + rows.map((r) => r.map(selCsv).join(',')).join('\r\n') + '\r\n';

const urut = (rows) => rows.sort((a, b) => a.at - b.at).map((r) => r.cells);
const peta = (rows) => new Map(rows.map((r) => [r.id, r]));

// Catatan batal muncul sebagai baris pembalik (angka minus) pada tanggal dibatalkan, jadi jumlah kolom cocok dengan laporan.
export function csvJual(data) {
  const batal = peta(data.voids);
  const rows = [];
  for (const s of data.sales) {
    const baris = (tanda, kapan, status, alasan) => s.lines.forEach((l) => rows.push({ at: kapan.at, cells: [
      kapan.day, jamLokal(kapan.at), s.no, status, l.name, tanda * l.qty, l.price, l.cost === null ? '' : l.cost,
      tanda * l.price * l.qty, tanda * l.disc, tanda * (l.price * l.qty - l.disc), METODE[s.method], s.custName || '', s.label, l.note, alasan,
    ] }));
    baris(1, s, 'jual', '');
    const v = batal.get(s.id);
    if (v) baris(-1, v, 'batal', v.reason);
  }
  return csv([['tanggal', 'jam', 'no struk', 'status', 'barang', 'jumlah', 'harga', 'modal per porsi', 'kotor', 'diskon', 'bersih', 'cara bayar', 'pelanggan', 'pesanan', 'catatan', 'alasan batal'], ...urut(rows)]);
}

export function csvKeluar(data) {
  const batal = peta(data.voids);
  const rows = [];
  for (const e of data.expenses) {
    const baris = (tanda, kapan, status, alasan) => rows.push({ at: kapan.at, cells: [
      kapan.day, jamLokal(kapan.at), status, e.kind === 'bahan' ? 'Belanja bahan' : 'Biaya', e.cat, e.note, tanda * e.amount, e.drawer ? 'ya' : 'tidak', alasan,
    ] });
    baris(1, e, 'catat', '');
    const v = batal.get(e.id);
    if (v) baris(-1, v, 'batal', v.reason);
  }
  return csv([['tanggal', 'jam', 'status', 'jenis', 'kategori', 'catatan', 'jumlah', 'dari laci', 'alasan batal'], ...urut(rows)]);
}

export function csvUtang(data) {
  const batal = peta(data.voids);
  const nama = new Map(data.sales.filter((s) => s.cust).map((s) => [s.cust, s.custName]));
  const rows = [];
  const baris = (r, cust, jenis, jumlah, alasan = '') => rows.push({ at: r.at, cells: [r.day, jamLokal(r.at), nama.get(cust) || cust, jenis, jumlah, alasan] });
  for (const s of data.sales) {
    if (!s.cust) continue;
    baris(s, s.cust, `utang struk ${s.no}`, sisaUtang(s));
    const v = batal.get(s.id);
    if (v) {
      baris(v, s.cust, `batal struk ${s.no}`, -sisaUtang(s), v.reason);
      if (v.payback) baris(v, s.cust, 'kelebihan bayar dikembalikan', v.payback, v.reason);
    }
  }
  for (const p of data.payments) {
    baris(p, p.cust, p.cash ? 'bayar tunai' : 'bayar non-tunai', -p.amount);
    const v = batal.get(p.id);
    if (v) baris(v, p.cust, 'batal bayar', p.amount, v.reason);
  }
  return csv([['tanggal', 'jam', 'pelanggan', 'jenis', 'jumlah (tambah utang)', 'alasan batal'], ...urut(rows)]);
}

export const namaBerkas = (awal, ms, akhiran) => `laci-warung-${awal}-${hariLokal(ms)}.${akhiran}`;
