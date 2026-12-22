import test from 'node:test';
import assert from 'node:assert/strict';
import { warung } from './helpers.js';
import { perluCadangan, createRepo } from '../js/repo.js';
import { isiContoh } from '../js/sample.js';
import { memDb } from './memdb.js';

test('satu pesanan tidak pernah jadi dua penjualan', async () => {
  const w = warung();
  const id = await w.pesan([[5000, 2]]);
  const hasil = await Promise.all([w.repo.bayar(id, { method: 'qris' }), w.repo.bayar(id, { method: 'qris' }), w.repo.bayar(id, { method: 'tunai', received: 50000 })]);
  assert.deepEqual(hasil.map((h) => h.sudah), [false, true, true]);
  assert.equal(new Set(hasil.map((h) => h.sale.no)).size, 1);
  assert.equal(w.db.data.get('sales').size, 1);
  // tab lain yang masih memegang pesanan ini tidak bisa menghidupkannya lagi
  await assert.rejects(w.repo.tambahItem(id, { name: 'x', price: 1000 }), /sudah dibayar/);
  assert.equal(w.db.data.get('carts').size, 0);
});

test('nomor struk urut, juga kalau penghitungnya hilang', async () => {
  const w = warung();
  assert.equal((await w.jual([[1000]])).no, 1);
  assert.equal((await w.jual([[1000]])).no, 2);
  w.db.data.get('kv').delete('counter');
  assert.equal((await w.jual([[1000]])).no, 3);
});

test('ketukan cepat dan dua tab menambah, tidak saling menimpa', async () => {
  const w = warung();
  const item = { id: 'menu-1', name: 'Teh', price: 4000, cost: null };
  const lain = createRepo({ db: w.db });
  await Promise.all([w.repo.tambahItem('pesanan-x', item), lain.tambahItem('pesanan-x', item), w.repo.tambahItem('pesanan-x', item)]);
  assert.equal((await w.repo.cart('pesanan-x')).lines[0].qty, 3);
});

test('bayar ditolak kalau pesanan berubah sejak dilihat', async () => {
  const w = warung();
  const id = await w.pesan([[5000]]);
  const { rev } = await w.repo.cart(id);
  await w.repo.tambahItem(id, { name: 'Tambahan', price: 2000 });
  await assert.rejects(w.repo.bayar(id, { method: 'qris' }, rev), /berubah/);
  assert.equal(w.db.data.get('sales').size, 0);
});

test('diskon tidak pernah melebihi belanjaan, pesanan kosong dibuang', async () => {
  const w = warung();
  const id = await w.pesan([[5000], [2000]], 6000);
  await w.repo.ubahCart(id, (c) => { c.lines.shift(); });
  assert.equal((await w.repo.cart(id)).discount, 2000);
  await w.repo.ubahCart(id, (c) => { c.lines = []; });
  assert.equal(await w.repo.cart(id), null);
});

test('harga menu berubah tidak menyentuh penjualan lama', async () => {
  const w = warung();
  const m = await w.repo.simpanMenu({ name: 'Teh', price: 4000, cost: 1500 });
  await w.repo.tambahItem('pesanan-a', m);
  const { sale } = await w.repo.bayar('pesanan-a', { method: 'qris' });
  await w.repo.simpanMenu({ ...m, price: 9000, cost: 8000 });
  const lama = (await w.repo.jual(sale.id)).sale;
  assert.deepEqual([lama.lines[0].price, lama.lines[0].cost], [4000, 1500]);
});

// Siapkan warung dengan satu dari tiap jenis catatan, lalu gagalkan tiap penulisan satu per satu.
async function siap() {
  const w = warung();
  await w.repo.simpanMenu({ name: 'Teh', price: 4000, cost: 1500 });
  w.hutang = await w.jual([[20000]], { method: 'utang', custName: 'Bu Rina', dp: 5000 });
  w.byr = await w.repo.bayarUtang({ cust: 'bu rina', amount: 3000, cash: true });
  w.bon = await w.repo.tambahKeluar({ kind: 'biaya', amount: 1000, drawer: true });
  w.sesi = await w.repo.bukaLaci({ opening: 50000, tambahkan: true });
  w.cart = await w.pesan([[7000, 2]]);
  return w;
}

test('gagal simpan di titik mana pun tidak meninggalkan catatan setengah', async (t) => {
  const cadangan = await (await siap()).repo.cadangan();
  const operasi = {
    bayar: (w) => w.repo.bayar(w.cart, { method: 'tunai', received: 20000 }),
    batalUtang: (w) => w.repo.batal('jual', w.hutang.id, 'salah', { tunai: true }),
    batalKeluar: (w) => w.repo.batal('keluar', w.bon.id, 'salah'),
    batalBayar: (w) => w.repo.batal('bayar', w.byr.id, 'salah'),
    keluar: (w) => w.repo.tambahKeluar({ kind: 'bahan', amount: 1000, drawer: true }),
    kas: (w) => w.repo.tambahKas({ dir: 'masuk', amount: 1000, reason: 'x' }),
    bayarUtang: (w) => w.repo.bayarUtang({ cust: 'bu rina', amount: 1000, cash: true }),
    tutup: (w) => w.repo.tutupLaci(w.sesi.id, { counted: 1 }),
    pesanan: (w) => w.repo.tambahItem(w.cart, { name: 'x', price: 1 }),
    menu: (w) => w.repo.simpanMenu({ name: 'Baru', price: 1 }),
    urutan: async (w) => { await w.repo.geserMenu((await w.repo.menu())[0].id, 1); await w.repo.simpanPengaturan({ shop: 'x' }); },
    pengaturan: (w) => w.repo.simpanPengaturan({ shop: 'x' }),
    pulihkan: (w) => w.repo.pulihkan(cadangan),
    hapus: (w) => w.repo.hapusSemua(),
  };
  const jumlah = {};
  for (const [nama, fn] of Object.entries(operasi)) {
    if (nama === 'urutan') continue;
    let n = 1;
    for (; ; n += 1) {
      const w = await siap();
      const sebelum = w.db.snapshot();
      w.db.arm(n);
      let gagal = false;
      try { await fn(w); } catch (err) { assert.match(err.message, /tiruan/, nama); gagal = true; }
      if (!gagal) break;
      assert.equal(w.db.snapshot(), sebelum, `${nama} meninggalkan sisa pada penulisan ke-${n}`);
    }
    jumlah[nama] = n - 1;
    assert.ok(n > 1, `${nama} tidak diuji`);
    const w = await siap();
    const sebelum = w.db.snapshot();
    w.db.failCommit = true;
    await assert.rejects(fn(w), /tiruan/);
    assert.equal(w.db.snapshot(), sebelum, `${nama} gagal commit meninggalkan sisa`);
  }
  t.diagnostic('titik gagal per operasi: ' + JSON.stringify(jumlah));
});

test('buka laci: tunai sebelum dibuka harus dipilih, tidak hilang diam-diam', async () => {
  const w = warung();
  await w.jual([[10000]], { method: 'tunai', received: 10000 });
  await w.repo.tambahKeluar({ kind: 'bahan', amount: 3000, drawer: true });
  await assert.rejects(w.repo.bukaLaci({ opening: 50000 }), /Pilih dulu/);
  const s = await w.repo.bukaLaci({ opening: 50000, tambahkan: true });
  assert.deepEqual(s.loose, { total: 7000, count: 2, added: true });
  assert.equal((await w.repo.sesi(s.id)).expected, 57000);
  await assert.rejects(w.repo.bukaLaci({ opening: 1 }), /sudah terbuka/);
});

test('tutup laci ditolak kalau ada catatan baru sejak angka tampil; sesi tertutup beku', async () => {
  const w = warung();
  const s = await w.repo.bukaLaci({ opening: 50000 });
  const a = await w.jual([[10000]], { method: 'tunai', received: 20000 });
  const lihat = (await w.repo.sesi(s.id)).expected;
  await w.jual([[5000]], { method: 'tunai', received: 5000 });
  await assert.rejects(w.repo.tutupLaci(s.id, { counted: lihat, lihat }), /catatan baru/);
  await w.repo.tutupLaci(s.id, { counted: 65000, lihat: 65000 });
  const baru = await w.repo.bukaLaci({ opening: 20000 });
  await w.repo.batal('jual', a.id, 'salah', { tunai: true });
  assert.equal((await w.repo.sesi(s.id)).expected, 65000);
  assert.equal((await w.repo.sesi(baru.id)).expected, 10000);
});

test('batal penjualan hari lama dicatat hari ini, laporan lama tetap', async () => {
  const w = warung();
  const a = await w.jual([[10000, 1, 4000]]);
  const hari1 = await w.repo.hariIni();
  w.maju(3 * 1440);
  await w.repo.batal('jual', a.id, 'salah', { tunai: false });
  assert.equal((await w.repo.laporan(hari1, hari1)).omzet, 10000);
  const h4 = await w.repo.laporan(await w.repo.hariIni(), await w.repo.hariIni());
  assert.deepEqual([h4.omzet, h4.modal, h4.laba, h4.batal, h4.belumLengkap], [-10000, -4000, -6000, 1, false]);
});

test('jam HP mundur: pembatalan tidak pernah bertanggal sebelum penjualannya', async () => {
  const w = warung([2027, 0, 10, 9, 0]);
  const a = await w.jual([[10000]]);
  w.set(2027, 0, 8, 9, 0);
  const v = await w.repo.batal('jual', a.id, 'salah', { tunai: false });
  assert.equal(v.day, '2027-01-10');
  assert.ok((await w.repo.status()).lastAt > w.jam.t);
});

test('status batal di daftar tetap benar walau dibatalkan jauh hari kemudian', async () => {
  const w = warung();
  const hari1 = await w.repo.hariIni();
  const a = await w.jual([[1000]]);
  const bon = await w.repo.tambahKeluar({ kind: 'biaya', amount: 500 });
  w.maju(40 * 1440);
  await w.repo.batal('jual', a.id, 'x', { tunai: false });
  await w.repo.batal('keluar', bon.id, 'x');
  const l = await w.repo.laporan(hari1, hari1);
  assert.ok(l.isi.batal.has(a.id) && l.isi.batal.has(bon.id));
  assert.equal(l.omzet, 1000);
  assert.ok((await w.repo.keluarHari(hari1)).batal.has(bon.id));
});

test('batal utang yang sudah dibayar sebagian: uangnya harus dikembalikan', async () => {
  const w = warung();
  const a = await w.jual([[30000]], { method: 'utang', custName: 'Bu  Rina ', dp: 5000 });
  await w.repo.bayarUtang({ cust: 'bu rina', amount: 10000, cash: true });
  const info = await w.repo.infoBatal('jual', a.id);
  assert.deepEqual([info.payback, info.refund], [10000, 15000]);
  await assert.rejects(w.repo.batal('jual', a.id, 'x'), /dikembalikan dari mana/);
  await assert.rejects(w.repo.batal('jual', a.id, 'x', { tunai: true, lihat: 5000 }), /berubah/);
  await assert.rejects(w.repo.batal('jual', a.id, '  ', { tunai: true }), /alasan/);
  const v = await w.repo.batal('jual', a.id, 'barang salah', { tunai: true });
  assert.equal(v.cash, -15000);
  assert.equal((await w.repo.utang())[0].saldo, 0);
});

test('tanggal usaha disimpan: ganti pengaturan atau zona waktu tidak memindahkan catatan lama', async () => {
  const w = warung([2027, 0, 10, 2, 0]);
  await w.repo.simpanPengaturan({ cutoff: '04:00' });
  const a = await w.jual([[10000]]);
  assert.equal(a.day, '2027-01-09');
  await w.repo.simpanPengaturan({ cutoff: '00:00' });
  const tz = process.env.TZ;
  process.env.TZ = 'Pacific/Kiritimati';
  assert.equal((await w.repo.jual(a.id)).sale.day, '2027-01-09');
  assert.equal((await w.repo.laporan('2027-01-09', '2027-01-09')).omzet, 10000);
  if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
});

test('penjualan tanpa modal membuat laba berlabel belum lengkap', async () => {
  const w = warung();
  const hari = await w.repo.hariIni();
  await w.jual([[10000, 1, 4000]]);
  const x = await w.jual([[8000, 1, null]]);
  let l = await w.repo.laporan(hari, hari);
  assert.deepEqual([l.belumLengkap, l.tanpaModal], [true, 8000]);
  await w.repo.batal('jual', x.id, 'x', { tunai: false });
  l = await w.repo.laporan(hari, hari);
  assert.deepEqual([l.belumLengkap, l.tanpaModal, l.laba], [false, 0, 6000]);
});

test('catatan rusak tidak ikut dihitung dan dilaporkan', async () => {
  const w = warung();
  const a = await w.jual([[10000]]);
  await w.jual([[5000]]);
  w.db.data.get('sales').get(a.id).total = 1.5;
  const hari = await w.repo.hariIni();
  assert.equal((await w.repo.laporan(hari, hari)).omzet, 5000);
  assert.equal(w.repo.rusak.size, 1);
  assert.equal((await w.repo.cadangan()).rusak.length, 1);
});

test('ingatkan cadangan: ada penjualan baru dan sudah lebih dari 7 hari', () => {
  const hari = 86400000;
  assert.equal(perluCadangan({ counter: 0, backup: null, firstAt: 0, now: 100 * hari }), false);
  assert.equal(perluCadangan({ counter: 3, backup: null, firstAt: hari, now: 9 * hari }), true);
  assert.equal(perluCadangan({ counter: 3, backup: null, firstAt: hari, now: 5 * hari }), false);
  assert.equal(perluCadangan({ counter: 3, backup: { at: hari, counter: 3 }, firstAt: hari, now: 30 * hari }), false);
  assert.equal(perluCadangan({ counter: 4, backup: { at: hari, counter: 3 }, firstAt: hari, now: 9 * hari }), true);
});

test('data contoh konsisten', async () => {
  const db = memDb();
  await isiContoh(db, new Date(2027, 0, 20, 14, 0).getTime());
  const repo = createRepo({ db });
  const { bacaCadangan } = await import('../js/schema.js');
  assert.equal(bacaCadangan(await repo.cadangan()).problem, '');
  assert.ok((await repo.daftarSesi()).length === 4 && (await repo.sesiTerbuka()) && (await repo.carts()).length === 1);
  assert.equal((await repo.utang()).length, 2);
});

test('pembayaran yang sudah dikembalikan lewat batal struk tidak bisa dibalik dua kali', async () => {
  const w = warung();
  const a = await w.jual([[100000]], { method: 'utang', custName: 'Budi' });
  const p = await w.repo.bayarUtang({ cust: 'budi', amount: 100000, cash: true });
  await w.repo.batal('jual', a.id, 'salah', { tunai: true });
  await assert.rejects(w.repo.infoBatal('bayar', p.id), /sudah tercatat dikembalikan/);
  await assert.rejects(w.repo.batal('bayar', p.id, 'x'), /sudah tercatat dikembalikan/);
  assert.equal((await w.repo.utang())[0].saldo, 0);
  assert.deepEqual((await w.repo.status()).loose, { total: 0, count: 2 });
  // sebagian: utang 100rb dan 50rb, bayar 100rb, struk pertama batal
  const w2 = warung();
  const b = await w2.jual([[100000]], { method: 'utang', custName: 'Budi' });
  await w2.jual([[50000]], { method: 'utang', custName: 'Budi' });
  const q = await w2.repo.bayarUtang({ cust: 'budi', amount: 100000, cash: true });
  assert.equal((await w2.repo.batal('jual', b.id, 'salah', { tunai: true })).payback, 50000);
  await assert.rejects(w2.repo.batal('bayar', q.id, 'x'), /sudah tercatat dikembalikan/);
  assert.equal((await w2.repo.utang())[0].saldo, 0);
  // urutan yang benar tetap jalan: pembayaran dulu, baru struknya
  const w3 = warung();
  const c = await w3.jual([[100000]], { method: 'utang', custName: 'Budi' });
  const r = await w3.repo.bayarUtang({ cust: 'budi', amount: 40000, cash: true });
  await w3.repo.batal('bayar', r.id, 'salah catat');
  assert.equal((await w3.repo.utang())[0].saldo, 100000);
  assert.equal((await w3.repo.batal('jual', c.id, 'salah', { tunai: true })).refund, 0);
  assert.equal((await w3.repo.utang())[0].saldo, 0);
});

test('utang diterima di laporan lama tidak berubah oleh pembatalan besoknya', async () => {
  const w = warung();
  await w.jual([[100000]], { method: 'utang', custName: 'Budi' });
  const p = await w.repo.bayarUtang({ cust: 'budi', amount: 60000, cash: false });
  const kemarin = await w.repo.hariIni();
  w.maju(1440);
  await w.repo.batal('bayar', p.id, 'transfernya gagal');
  const hari = await w.repo.hariIni();
  assert.notEqual(hari, kemarin);
  assert.equal((await w.repo.laporan(kemarin, kemarin)).bayarUtang, 60000);
  assert.equal((await w.repo.laporan(hari, hari)).bayarUtang, -60000);
  assert.equal((await w.repo.laporan(kemarin, hari)).bayarUtang, 0);
});

test('pembayaran baru tidak membuka lagi pembayaran lama yang uangnya sudah dikembalikan', async () => {
  const w = warung();
  await w.repo.bukaLaci({ opening: 0 });
  const isi = async () => (await w.repo.sesiTerbuka()).expected;
  const a = await w.jual([[100000]], { method: 'utang', custName: 'Budi' });
  const p1 = await w.repo.bayarUtang({ cust: 'budi', amount: 100000, cash: true });
  await w.repo.batal('jual', a.id, 'salah', { tunai: true });
  await w.jual([[100000]], { method: 'utang', custName: 'Budi' });
  const p2 = await w.repo.bayarUtang({ cust: 'budi', amount: 100000, cash: true });
  await assert.rejects(w.repo.batal('bayar', p1.id, 'x'), /sudah tercatat dikembalikan/);
  assert.equal((await w.repo.utang())[0].saldo, 0);
  assert.equal(await isi(), 100000);
  // pembayaran barunya sendiri tetap boleh dibatalkan
  await w.repo.batal('bayar', p2.id, 'x');
  assert.equal((await w.repo.utang())[0].saldo, 100000);
  assert.equal(await isi(), 0);
});
