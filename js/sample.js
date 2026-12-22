// Warung contoh, semuanya karangan. Dibuat lewat operasi yang sama dengan data asli, jadi angkanya konsisten.
import { createRepo } from './repo.js';

const MENU = [
  ['Es Teh Manis', 4000, 1500, 'Minum'], ['Es Jeruk', 6000, 2500, 'Minum'], ['Kopi Tubruk', 5000, 2000, 'Minum'],
  ['Nasi Uduk', 12000, 7000, 'Makan'], ['Mie Goreng', 13000, 7500, 'Makan'], ['Ayam Geprek', 17000, 10500, 'Makan'],
  ['Gorengan', 2000, 1000, 'Camilan'], ['Kolak Pisang', 8000, 4000, 'Takjil'], ['Es Buah', 10000, null, 'Takjil'],
];

export async function isiContoh(db, sekarang) {
  let jam = 0;
  let n = 0;
  const repo = createRepo({ db, now: () => jam, newId: () => `contoh-${(n += 1)}` });
  const pesananBaru = () => `contoh-pesanan-${(n += 1)}`;
  const pada = (hariLalu, j, menit) => {
    const d = new Date(sekarang - hariLalu * 86400000);
    d.setHours(j, menit, 0, 0);
    jam = Math.min(d.getTime(), sekarang - 1000);
  };
  await repo.hapusSemua();
  pada(3, 6, 0);
  await repo.simpanPengaturan({ shop: 'Warung Contoh Bu Sari', footer: 'Data contoh, bukan warung sungguhan.' });
  const menu = [];
  for (const [name, price, cost, cat] of MENU) menu.push(await repo.simpanMenu({ name, price, cost, cat }));
  for (let lalu = 3; lalu >= 0; lalu -= 1) {
    pada(lalu, 6, 30);
    const sesi = await repo.bukaLaci({ opening: 100000, place: 'Gerobak 1', person: 'Sari', tambahkan: true });
    pada(lalu, 6, 45);
    await repo.tambahKeluar({ kind: 'bahan', amount: 60000, cat: 'Sayur dan bumbu', drawer: true });
    for (let i = 0; i < 12; i += 1) {
      pada(lalu, 7, i * 4);
      const id = pesananBaru();
      for (let k = 0; k <= (i + lalu) % 3; k += 1) await repo.tambahItem(id, menu[(i * 2 + k * 3 + lalu) % menu.length]);
      const total = (await repo.cart(id)).lines.reduce((a, l) => a + l.price * l.qty, 0);
      if (i === 7) await repo.bayar(id, { method: 'utang', custName: lalu % 2 ? 'Pak Darto' : 'Bu Rina', dp: 0 });
      else await repo.bayar(id, { method: ['tunai', 'tunai', 'qris', 'tunai', 'transfer'][i % 5], received: total });
    }
    pada(lalu, 9, 0);
    await repo.tambahKeluar({ kind: 'biaya', amount: 22000, cat: 'Gas', drawer: true });
    if (lalu) {
      pada(lalu, 10, 0);
      const v = await repo.sesi(sesi.id);
      await repo.tutupLaci(sesi.id, { counted: v.expected - (lalu === 2 ? 2000 : 0), note: lalu === 2 ? 'Kurang 2.000, mungkin salah kembalian.' : '' });
    }
  }
  pada(0, 9, 30);
  await repo.bayarUtang({ cust: 'pak darto', amount: 4000, cash: true });
  const meja = pesananBaru();
  await repo.tambahItem(meja, menu[3]);
  await repo.tambahItem(meja, menu[0]);
  await repo.ubahCart(meja, (c) => { c.label = 'Meja 3'; });
}
