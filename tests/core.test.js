import test from 'node:test';
import assert from 'node:assert/strict';
import { bagiDiskon, saranUang, susunJual, laporan } from '../js/core.js';
import { bacaRupiah, rupiah, nomorWa, linkWa, MAKS } from '../js/uang.js';
import { hariUsaha, hariSah, geserHari } from '../js/tanggal.js';
import { acak } from './helpers.js';

test('diskon dibagi pas, tiap bagian tidak melebihi nilai barisnya', () => {
  const r = acak(7);
  for (let i = 0; i < 5000; i += 1) {
    const nilai = Array.from({ length: r.int(1, 8) }, () => r.pick([0, 1, 3, 500, 7777, 15000, MAKS]));
    const total = nilai.reduce((a, b) => a + b, 0);
    const diskon = r.pick([0, total, Math.floor(total * r()), Math.min(total, 1)]);
    const bagi = bagiDiskon(nilai, diskon);
    assert.equal(bagi.reduce((a, b) => a + b, 0), diskon);
    bagi.forEach((x, k) => { assert.ok(Number.isSafeInteger(x) && x >= 0 && x <= nilai[k], `${x} > ${nilai[k]}`); });
  }
  assert.throws(() => bagiDiskon([1000], 1001), /Diskon/);
  assert.throws(() => bagiDiskon([1000], -1), /Diskon/);
  assert.throws(() => bagiDiskon([1000], 0.5), /Diskon/);
});

test('uang hanya bilangan bulat', () => {
  assert.equal(bacaRupiah('15.000'), 15000);
  assert.equal(bacaRupiah('Rp 1.250.000,00'), 1250000);
  for (const x of ['', '15,5', '1.5', '-5', '1e5', 'abc', '1000000000', '12.34']) assert.equal(bacaRupiah(x), null, x);
  assert.equal(rupiah(-1234567), '-Rp 1.234.567');
});

test('nomor WhatsApp dinormalkan', () => {
  assert.equal(nomorWa('0812-0000-0001'), '6281200000001');
  assert.equal(nomorWa('+62 812 0000 0001'), '6281200000001');
  assert.equal(nomorWa('halo'), '');
  assert.equal(nomorWa('+81 90 1234 5678'), '819012345678');
  assert.equal(nomorWa('812 0000 0001'), '6281200000001');
  assert.equal(linkWa('', 'a b'), 'https://wa.me/?text=a%20b');
});

test('tombol uang cepat: uang pas lalu pecahan di atas total', () => {
  assert.deepEqual(saranUang(13000), [13000, 15000, 20000, 50000, 100000]);
  assert.deepEqual(saranUang(100000), [100000]);
});

const cart = { id: 'abcd', label: '', discount: 0, lines: [{ name: 'Teh', price: 4000, cost: 1500, qty: 2, note: '' }] };
test('aturan bayar', () => {
  assert.throws(() => susunJual(cart, { method: 'tunai', received: 7999 }, {}), /kurang/);
  assert.throws(() => susunJual(cart, { method: 'utang', custName: '  ' }, {}), /nama/);
  assert.throws(() => susunJual(cart, { method: 'utang', custName: 'A', dp: 8000 }, {}), /lebih kecil/);
  assert.throws(() => susunJual(cart, { method: 'gratis' }, {}), /tidak dikenal/);
  assert.equal(susunJual(cart, { method: 'tunai', received: 10000 }, {}).total, 8000);
});

test('laba tidak pernah menghitung belanja bahan dan modal sekaligus', () => {
  const sales = [susunJual(cart, { method: 'qris' }, {})];
  const expenses = [{ kind: 'bahan', amount: 5000 }, { kind: 'biaya', amount: 1000 }];
  const isi = { sales, undoneSales: [], expenses, undoneExpenses: [] };
  assert.equal(laporan(isi, 'modal').laba, 8000 - 3000 - 1000);
  assert.equal(laporan(isi, 'kas').laba, 8000 - 5000 - 1000);
});

test('ganti hari jam dan tanggal', () => {
  const at = (h, m) => new Date(2027, 2, 14, h, m).getTime();
  assert.equal(hariUsaha(at(0, 30)), '2027-03-14');
  assert.equal(hariUsaha(at(3, 59), '04:00'), '2027-03-13');
  assert.equal(hariUsaha(at(4, 0), '04:00'), '2027-03-14');
  assert.equal(hariUsaha(new Date(2027, 0, 1, 1, 0).getTime(), '04:00'), '2026-12-31');
  assert.equal(geserHari('2027-03-01', -1), '2027-02-28');
  assert.ok(hariSah('2028-02-29'));
  assert.ok(!hariSah('2027-02-29'));
});
