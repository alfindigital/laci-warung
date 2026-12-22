import { createRepo } from '../js/repo.js';
import { memDb } from './memdb.js';

// Jam tiruan: waktu lokal, jadi tes sama di zona waktu mana pun.
let c = 0;
export function warung(awal = [2026, 11, 1, 8, 0]) {
  const db = memDb();
  const jam = { t: new Date(...awal).getTime() };
  let n = 0;
  const repo = createRepo({ db, now: () => jam.t, newId: () => `id-${String((n += 1)).padStart(6, '0')}` });
  const set = (...p) => { jam.t = new Date(...p).getTime(); };
  const maju = (menit) => { jam.t += menit * 60000; };
  // buat pesanan dari daftar [harga, jumlah, modal] lalu kembalikan idnya
  async function pesan(barang, diskon = 0) {
    const id = `pesanan-${(c += 1)}`;
    for (const [price, qty = 1, cost = null, name = `Barang ${price}`] of barang) {
      await repo.tambahItem(id, { name, price, cost });
      if (qty > 1) await repo.ubahCart(id, (x) => { x.lines.at(-1).qty = qty; });
    }
    if (diskon) await repo.ubahCart(id, (x) => { x.discount = diskon; });
    return id;
  }
  const jual = async (barang, bayar = { method: 'qris' }, diskon = 0) => (await repo.bayar(await pesan(barang, diskon), bayar)).sale;
  return { db, jam, repo, set, maju, pesan, jual };
}

export function acak(seed) {
  let s = seed >>> 0;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  r.pick = (list) => list[Math.floor(r() * list.length)];
  return r;
}
