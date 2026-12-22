// Aturan hitung. Murni: tanpa halaman, tanpa penyimpanan, tanpa jam.
import { uangSah, MAKS, utuh } from './uang.js';

export class Ditolak extends Error {}
export const tolak = (pesan) => { throw new Ditolak(pesan); };

export const MAKS_QTY = 999;
export const MAKS_BARIS = 100;
export const METODE = { tunai: 'Tunai', qris: 'QRIS', transfer: 'Transfer', utang: 'Utang' };

export const bersih = (s, max = 80) => utuh(String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)).trim();
export const kunciNama = (s) => bersih(s, 60).toLowerCase();

const jumlah = (list, fn) => list.reduce((a, x) => a + fn(x), 0);
export const subtotal = (lines) => jumlah(lines, (l) => l.price * l.qty);

// Diskon dibagi ke tiap baris sebanding nilainya. Sisa pembulatan ke sisa terbesar, jadi jumlahnya pas.
export function bagiDiskon(nilai, diskon) {
  const total = nilai.reduce((a, b) => a + b, 0);
  if (!uangSah(diskon, 0, total)) tolak('Diskon tidak boleh lebih besar dari belanjaan.');
  if (!diskon) return nilai.map(() => 0);
  const T = BigInt(total);
  const bagian = nilai.map((v) => Number((BigInt(v) * BigInt(diskon)) / T));
  const sisa = nilai.map((v, i) => [(BigInt(v) * BigInt(diskon)) % T, i]);
  sisa.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] > b[0] ? -1 : 1));
  let kurang = diskon - bagian.reduce((a, b) => a + b, 0);
  for (let i = 0; kurang > 0; i += 1, kurang -= 1) bagian[sisa[i][1]] += 1;
  return bagian;
}

// Tombol uang cepat: uang pas lalu pecahan yang masuk akal di atas total.
export function saranUang(total) {
  const out = [total];
  for (const p of [5000, 10000, 20000, 50000, 100000]) {
    const v = Math.ceil(total / p) * p;
    if (v > total && !out.includes(v) && v <= MAKS) out.push(v);
  }
  return out.slice(0, 5);
}

// Susun penjualan dari pesanan. meta: { no, at, day, sid }.
export function susunJual(cart, bayar, meta) {
  if (!cart.lines.length) tolak('Pesanan masih kosong.');
  const bagian = bagiDiskon(cart.lines.map((l) => l.price * l.qty), cart.discount);
  const lines = cart.lines.map((l, i) => ({ name: l.name, price: l.price, cost: l.cost, qty: l.qty, note: l.note, disc: bagian[i] }));
  const total = subtotal(lines) - cart.discount;
  const sale = { id: cart.id, ...meta, label: cart.label, lines, discount: cart.discount, total, method: bayar.method, received: 0, dp: 0 };
  if (bayar.method === 'tunai') {
    if (!uangSah(bayar.received) || bayar.received < total) tolak('Uang yang diterima kurang dari total.');
    sale.received = bayar.received;
  } else if (bayar.method === 'utang') {
    const nama = bersih(bayar.custName, 60);
    if (!nama) tolak('Utang harus pakai nama pelanggan.');
    const dp = bayar.dp ?? 0;
    if (total <= 0) tolak('Total nol tidak bisa jadi utang.');
    if (!uangSah(dp) || dp >= total) tolak('Uang muka harus lebih kecil dari total. Kalau lunas, pilih Tunai.');
    sale.dp = dp;
    sale.received = dp;
    sale.cust = kunciNama(nama);
    sale.custName = nama;
  } else if (bayar.method !== 'qris' && bayar.method !== 'transfer') tolak('Cara bayar tidak dikenal.');
  return sale;
}

// Uang tunai yang masuk laci karena satu penjualan (sudah dikurangi kembalian).
export const tunaiJual = (s) => (s.method === 'tunai' ? s.total : s.method === 'utang' ? s.dp : 0);
export const kembalian = (s) => (s.method === 'tunai' ? s.received - s.total : 0);
export const sisaUtang = (s) => (s.method === 'utang' ? s.total - s.dp : 0);

// Utang satu pelanggan sekarang. voids dipakai untuk penjualan dan pembayaran yang dibatalkan.
// sisaBayar = pembayaran yang masih berlaku dan belum dikembalikan. Harus selalu 0 atau lebih:
// kalau minus, uang yang sama dibalik dua kali dan pelanggan jadi berutang tanpa belanja.
export function hitungUtang(sales, voids, payments) {
  const batal = new Set(voids.map((v) => v.id));
  const sisaBayar = jumlah(payments, (p) => (batal.has(p.id) ? 0 : p.amount)) - jumlah(voids, (v) => v.payback);
  return { saldo: jumlah(sales, (s) => (batal.has(s.id) ? 0 : sisaUtang(s))) - sisaBayar, sisaBayar };
}
// Pembayaran yang sudah diperhitungkan waktu uangnya dikembalikan (terpakai) tidak boleh dibatalkan lagi.
export function nasibBayar(voids, payments) {
  const batal = new Set(voids.map((v) => v.id));
  const terpakai = new Set(voids.flatMap((v) => v.settled || []));
  return { terpakai, bebas: payments.filter((p) => !batal.has(p.id) && !terpakai.has(p.id)).map((p) => p.id) };
}
export const saldoUtang = (...isi) => hitungUtang(...isi).saldo;

// Isi laci satu sesi: tiap komponen dicantumkan supaya bisa dilacak.
export function hitungLaci(sesi, { sales = [], voids = [], payments = [], expenses = [], moves = [] }) {
  const parts = {
    modal: sesi.opening,
    sebelumBuka: sesi.loose.added ? sesi.loose.total : 0,
    jualTunai: jumlah(sales, (s) => (s.method === 'tunai' ? s.total : 0)),
    dpUtang: jumlah(sales, (s) => (s.method === 'utang' ? s.dp : 0)),
    bayarUtang: jumlah(payments, (x) => (x.cash ? x.amount : 0)),
    masuk: jumlah(moves, (m) => (m.dir === 'masuk' ? m.amount : 0)),
    belanja: 0 - jumlah(expenses, (e) => (e.drawer ? e.amount : 0)),
    keluar: 0 - jumlah(moves, (m) => (m.dir === 'keluar' ? m.amount : 0)),
    batalJual: jumlah(voids, (v) => (v.kind === 'jual' ? v.cash : 0)),
    batalLain: jumlah(voids, (v) => (v.kind !== 'jual' ? v.cash : 0)),
  };
  return { parts, expected: jumlah(Object.values(parts), (v) => v) };
}

export const LABEL_LACI = {
  modal: 'Uang awal',
  sebelumBuka: 'Tunai sebelum laci dibuka',
  jualTunai: 'Penjualan tunai (sudah dikurangi kembalian)',
  dpUtang: 'Uang muka dari penjualan utang',
  bayarUtang: 'Utang dibayar tunai',
  masuk: 'Uang masuk lain',
  belanja: 'Pengeluaran dari laci',
  keluar: 'Uang keluar lain',
  batalJual: 'Uang dikembalikan (penjualan batal)',
  batalLain: 'Koreksi catatan batal (pengeluaran, bayar utang, kas)',
};

// Laporan rentang tanggal.
// sales, expenses: yang dicatat di rentang. undone*: yang DIBATALKAN di rentang (catatan aslinya boleh lebih lama).
export function laporan({ sales, undoneSales, expenses, undoneExpenses, payments = [], undonePayments = [] }, metode) {
  const r = { kotor: 0, diskon: 0, omzet: 0, trx: 0, batal: undoneSales.length, modal: 0, tanpaModal: 0, bahan: 0, biaya: 0, utangBaru: 0, dpTunai: 0, per: { tunai: 0, qris: 0, transfer: 0, utang: 0 } };
  const items = new Map();
  const dibatalkan = new Set(undoneSales.map((s) => s.id));
  const dicatat = new Set(sales.map((s) => s.id));
  let kurangLengkap = 0;
  const tambah = (s, tanda, diLuar) => {
    r.trx += tanda;
    r.diskon += tanda * s.discount;
    r.omzet += tanda * s.total;
    r.kotor += tanda * (s.total + s.discount);
    r.per[s.method] += tanda * s.total;
    r.utangBaru += tanda * sisaUtang(s);
    r.dpTunai += tanda * s.dp;
    for (const l of s.lines) {
      const net = l.price * l.qty - l.disc;
      const it = items.get(l.name) || { name: l.name, qty: 0, total: 0 };
      it.qty += tanda * l.qty;
      it.total += tanda * net;
      items.set(l.name, it);
      if (l.cost === null) {
        r.tanpaModal += tanda * net;
        // jual lalu batal di rentang yang sama saling menghapus; selain itu angkanya belum lengkap
        if (diLuar) kurangLengkap += 1;
      } else r.modal += tanda * l.cost * l.qty;
    }
  };
  for (const s of sales) tambah(s, 1, !dibatalkan.has(s.id));
  for (const s of undoneSales) tambah(s, -1, !dicatat.has(s.id));
  const keluar = (e, tanda) => { r[e.kind] += tanda * e.amount; };
  for (const e of expenses) keluar(e, 1);
  for (const e of undoneExpenses) keluar(e, -1);
  // Pembayaran yang dibatalkan kemudian dikurangkan di tanggal batalnya, jadi laporan lama tidak berubah.
  r.bayarUtang = jumlah(payments, (p) => p.amount) - jumlah(undonePayments, (p) => p.amount);
  r.metode = metode;
  // Satu tempat saja yang menghitung laba: modal per porsi ATAU belanja bahan, tidak pernah dua-duanya.
  r.laba = metode === 'kas' ? r.omzet - r.bahan - r.biaya : r.omzet - r.modal - r.biaya;
  r.belumLengkap = metode !== 'kas' && kurangLengkap > 0;
  r.laris = [...items.values()].filter((i) => i.qty || i.total).sort((a, b) => b.qty - a.qty || b.total - a.total || a.name.localeCompare(b.name));
  return r;
}
