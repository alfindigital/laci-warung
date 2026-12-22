// Bentuk setiap catatan. Data dari penyimpanan atau berkas cadangan tidak dipercaya begitu saja.
import { uangSah, MAKS_JUMLAH } from './uang.js';
import { hariSah, jamSah } from './tanggal.js';
import { MAKS_QTY, MAKS_BARIS, subtotal, bagiDiskon, kunciNama, hitungUtang, sisaUtang } from './core.js';

const bad = () => { throw new Error('tidak sah'); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (max, min = 0) => (v) => (typeof v === 'string' && v.length <= max && v.length >= min && !/[\uD800-\uDFFF]/u.test(v) ? v : bad()); // emoji separuh ditolak
const id = (v) => (typeof v === 'string' && /^[a-z0-9-]{4,40}$/.test(v) ? v : bad());
const idOr = (v) => (v === '' ? v : id(v));
const int = (lo, hi) => (v) => (Number.isSafeInteger(v) && v >= lo && v <= hi ? v : bad());
const money = (v) => (uangSah(v) ? v : bad());
const sum = int(0, MAKS_JUMLAH);
const signed = int(-MAKS_JUMLAH, MAKS_JUMLAH);
const time = int(0, 8640000000000000);
const day = (v) => (hariSah(v) ? v : bad());
const bool = (v) => (typeof v === 'boolean' ? v : bad());
const oneOf = (...l) => (v) => (l.includes(v) ? v : bad());
const nul = (check) => (v) => (v === null ? null : check(v));
const opt = (check) => Object.assign((v) => (v === undefined ? undefined : check(v)), { optional: true });
const shape = (spec) => (v) => {
  if (!isObj(v)) bad();
  const out = {};
  for (const [k, check] of Object.entries(spec)) {
    const x = check(v[k]);
    if (x !== undefined || !check.optional) out[k] = x;
  }
  return out;
};
const list = (check, max) => (v) => (Array.isArray(v) && v.length <= max ? v.map(check) : bad());

const stamp = { at: time, day, sid: idOr };
const saleLine = shape({ name: str(80, 1), price: money, cost: nul(money), qty: int(1, MAKS_QTY), note: str(120), disc: sum });
const saleShape = shape({ id, no: int(1, 1e12), ...stamp, label: str(40), lines: list(saleLine, MAKS_BARIS), discount: sum, total: sum,
  method: oneOf('tunai', 'qris', 'transfer', 'utang'), received: sum, dp: sum, cust: opt(str(60, 1)), custName: opt(str(60, 1)) });

function sale(v) {
  const s = saleShape(v);
  const gross = subtotal(s.lines);
  if (!s.lines.length || s.total !== gross - s.discount) bad();
  const bagi = bagiDiskon(s.lines.map((l) => l.price * l.qty), s.discount);
  if (s.lines.some((l, i) => l.disc !== bagi[i])) bad();
  if (s.method === 'tunai' && s.received < s.total) bad();
  if (s.method === 'utang') { if (!s.cust || !s.custName || s.cust !== kunciNama(s.custName) || s.dp >= s.total) bad(); }
  else if (s.dp || s.cust !== undefined) bad();
  return s;
}

const cartLine = shape({ key: id, itemId: idOr, name: str(80, 1), price: money, cost: nul(money), qty: int(1, MAKS_QTY), note: str(120) });
const parts = shape({ modal: signed, sebelumBuka: signed, jualTunai: signed, dpUtang: signed, bayarUtang: signed, masuk: signed, belanja: signed, keluar: signed, batalJual: signed, batalLain: signed });

export const RECORDS = {
  menu: shape({ id, name: str(80, 1), price: money, cost: nul(money), cat: str(40), order: int(0, 1e9), sold: bool, arch: bool }),
  carts: shape({ id, rev: int(0, 1e12), label: str(40), lines: list(cartLine, MAKS_BARIS), discount: sum, at: time }),
  sales: sale,
  voids: shape({ id, kind: oneOf('jual', 'keluar', 'kas', 'bayar'), ...stamp, reason: str(200, 1), cash: signed, refund: sum, payback: sum, cust: opt(str(60, 1)), settled: opt(list(id, 1e6)) }),
  payments: shape({ id, ...stamp, cust: str(60, 1), custName: str(60, 1), amount: int(1, MAKS_JUMLAH), cash: bool }),
  expenses: shape({ id, ...stamp, kind: oneOf('bahan', 'biaya'), cat: str(40), note: str(120), amount: int(1, MAKS_JUMLAH), drawer: bool }),
  moves: shape({ id, ...stamp, dir: oneOf('masuk', 'keluar'), reason: str(120, 1), amount: int(1, MAKS_JUMLAH) }),
  sessions: shape({ id, openedAt: time, day, opening: money, place: str(40), person: str(40), closedAt: time, counted: sum, expected: signed, note: str(400),
    loose: shape({ total: signed, count: int(0, 1e12), added: bool }), parts: nul(parts) }),
};

export const KV = {
  settings: shape({ shop: str(60), footer: str(200), cutoff: (v) => (jamSah(v) ? v : bad()), method: oneOf('modal', 'kas') }),
  counter: int(0, 1e12),
  lastAt: time,
  firstAt: time,
  open: idOr,
  loose: shape({ total: signed, count: int(0, 1e12) }),
  backup: shape({ at: time, counter: int(0, 1e12) }),
  hilang: int(0, 1e12), // catatan rusak yang tidak ikut saat pemulihan
};

export const STORES = Object.keys(RECORDS);
export const VERSI_CADANGAN = 1;

export function sah(store, v) {
  try { return RECORDS[store](v); } catch { return null; }
}

const NAMA = { menu: 'menu', carts: 'pesanan', sales: 'penjualan', voids: 'pembatalan', payments: 'bayar utang', expenses: 'pengeluaran', moves: 'kas lain', sessions: 'sesi laci' };

const TARGET = { jual: 'sales', keluar: 'expenses', kas: 'moves', bayar: 'payments' };
const BERSESI = ['sales', 'voids', 'payments', 'expenses', 'moves'];

// Pembatalan harus persis membalik catatan aslinya.
function batalCocok(v, asli) {
  if (v.day < asli.day || v.cust !== asli.cust) return false;
  if (v.kind === 'jual') {
    if (v.payback > sisaUtang(asli)) return false;
    return v.refund === (asli.method === 'utang' ? asli.dp : asli.total) + v.payback && (v.cash === 0 || v.cash === -v.refund);
  }
  const cash = v.kind === 'keluar' ? (asli.drawer ? asli.amount : 0) : v.kind === 'kas' ? (asli.dir === 'masuk' ? -asli.amount : asli.amount) : asli.cash ? -asli.amount : 0;
  return v.cash === cash && !v.refund && !v.payback;
}

// Kalau ada catatan rusak, catatan yang bergantung padanya dirapikan supaya cadangannya tetap bisa dipulihkan.
// Mengubah data (salinan dari penyimpanan) dan mengembalikan catatan yang dikeluarkan.
export function lepaskanYatim(data) {
  const keluar = [];
  const ada = Object.fromEntries([...Object.values(TARGET), 'sessions'].map((s) => [s, new Set(data[s].map((r) => r.id))]));
  data.voids = data.voids.filter((v) => ada[TARGET[v.kind]].has(v.id) || !keluar.push({ store: 'voids', row: v }));
  for (const s of BERSESI) data[s] = data[s].map((r) => (r.sid && !ada.sessions.has(r.sid) ? { ...r, sid: '' } : r));
  if (data.kv.open && !ada.sessions.has(data.kv.open)) data.kv.open = '';
  data.kv.counter = data.sales.reduce((m, s) => Math.max(m, s.no), data.kv.counter || 0);
  return keluar;
}

// Periksa seluruh berkas cadangan. Satu saja yang salah, seluruhnya ditolak.
export function bacaCadangan(obj) {
  const gagal = (m) => ({ data: null, problem: m });
  if (!isObj(obj) || obj.app !== 'laci-warung') return gagal('Ini bukan berkas cadangan Laci Warung.');
  if (obj.v !== VERSI_CADANGAN) return gagal('Versi cadangan ini tidak dikenal aplikasi.');
  if (!isObj(obj.data) || !isObj(obj.data.kv)) return gagal('Isi cadangan tidak lengkap.');
  const data = { kv: {} };
  for (const store of STORES) {
    const rows = obj.data[store];
    if (!Array.isArray(rows)) return gagal(`Daftar ${NAMA[store]} tidak ada.`);
    const seen = new Set();
    data[store] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = sah(store, rows[i]);
      if (!row) return gagal(`Baris ${i + 1} di ${NAMA[store]} rusak.`);
      if (seen.has(row.id)) return gagal(`Ada ${NAMA[store]} kembar.`);
      seen.add(row.id);
      data[store].push(row);
    }
  }
  for (const [k, check] of Object.entries(KV)) {
    if (obj.data.kv[k] === undefined) continue;
    try { data.kv[k] = check(obj.data.kv[k]); } catch { return gagal(`Pengaturan ${k} rusak.`); }
  }
  const nos = new Set();
  let maxNo = 0;
  for (const s of data.sales) {
    if (nos.has(s.no)) return gagal('Ada nomor struk kembar.');
    nos.add(s.no);
    if (s.no > maxNo) maxNo = s.no;
  }
  // Penghitung = banyaknya struk yang pernah dibuat. Selisihnya hanya dari struk rusak, jadi tidak mungkin jutaan.
  const counter = data.kv.counter || 0;
  if (counter < maxNo || counter > data.sales.length + 1e6) return gagal('Penghitung nomor struk tidak cocok.');
  // Berkas yang membawa catatan rusak bisa punya saldo atau sesi yang timpang. Itu tidak boleh menghalangi pemulihan.
  const bolong = Array.isArray(obj.rusak) ? obj.rusak.length : 0;
  if (bolong) data.kv.hilang = (data.kv.hilang || 0) + bolong;
  const timpang = !!data.kv.hilang;
  const asli = Object.fromEntries(Object.values(TARGET).map((s) => [s, new Map(data[s].map((r) => [r.id, r]))]));
  if (data.voids.some((v) => !asli[TARGET[v.kind]].has(v.id))) return gagal('Ada pembatalan tanpa catatan aslinya.');
  if (data.voids.some((v) => !batalCocok(v, asli[TARGET[v.kind]].get(v.id)))) return gagal('Ada pembatalan yang tidak cocok dengan catatan aslinya.');
  // tiap pembayaran hanya boleh dikembalikan sekali, dan bukan pembayaran yang dibatalkan atau milik orang lain
  const dibatalkan = new Set(data.voids.map((v) => v.id));
  const terpakai = new Set();
  for (const v of data.voids) {
    if (!v.payback !== !v.settled) return gagal('Ada pengembalian uang yang tidak cocok.');
    for (const p of v.settled || []) {
      const cust = asli.payments.get(p)?.cust;
      if (terpakai.has(p) || dibatalkan.has(p) || (cust === undefined ? !timpang : cust !== v.cust)) return gagal('Ada pengembalian uang yang tidak cocok.');
      terpakai.add(p);
    }
  }
  const sid = new Set(data.sessions.map((s) => s.id));
  for (const store of BERSESI) {
    if (data[store].some((r) => r.sid && !sid.has(r.sid))) return gagal('Ada catatan yang menunjuk sesi laci yang tidak ada.');
  }
  const terbuka = data.sessions.filter((s) => !s.closedAt);
  const buka = data.kv.open || '';
  if (buka ? !terbuka.some((s) => s.id === buka) : terbuka.length && !timpang) return gagal('Status sesi laci tidak cocok.');
  if (terbuka.length > 1 && !timpang) return gagal('Status sesi laci tidak cocok.');
  if (data.sessions.some((s) => s.closedAt && (!s.parts || Object.values(s.parts).reduce((a, b) => a + b, 0) !== s.expected))) return gagal('Ada sesi laci tertutup yang rinciannya tidak cocok.');
  const per = new Map();
  const orang = (c) => per.get(c) || per.set(c, { s: [], v: [], p: [] }).get(c);
  for (const s of data.sales) if (s.cust) orang(s.cust).s.push(s);
  for (const v of data.voids) if (v.cust) orang(v.cust).v.push(v);
  for (const p of data.payments) orang(p.cust).p.push(p);
  for (const x of per.values()) {
    const { saldo, sisaBayar } = hitungUtang(x.s, x.v, x.p);
    if ((saldo < 0 || sisaBayar < 0) && !timpang) return gagal('Ada utang pelanggan yang hitungannya tidak cocok.');
  }
  return { data, problem: '' };
}
