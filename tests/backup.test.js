import test from 'node:test';
import assert from 'node:assert/strict';
import { warung } from './helpers.js';
import { bacaCadangan, STORES } from '../js/schema.js';
import { linkWa } from '../js/uang.js';
import { struk, pengingat, csvJual, csvKeluar, csvUtang, selCsv, LEBAR } from '../js/teks.js';

async function isi() {
  const w = warung();
  await w.repo.simpanMenu({ name: '=CMD()', price: 4000, cost: 1500, cat: '@kat' });
  await w.repo.simpanPengaturan({ shop: 'Warung Uji', footer: 'Makasih' });
  await w.repo.tambahKeluar({ kind: 'bahan', amount: 9000, cat: '+sayur', note: '-catatan', drawer: true });
  await w.repo.bukaLaci({ opening: 50000, tambahkan: true });
  w.a = await w.jual([[4000, 3, 1500, '=HYPERLINK("x")'], [12000, 1, null, 'Nasi uduk komplit dengan telur dadar dan sambal']], { method: 'tunai', received: 50000 }, 1000);
  w.b = await w.jual([[20000, 1, 8000]], { method: 'utang', custName: '@Jahat', dp: 2000 });
  await w.repo.bayarUtang({ cust: '@jahat', amount: 5000, cash: false });
  w.maju(1500);
  await w.repo.batal('jual', w.b.id, '=1+1', { tunai: true });
  await w.repo.tambahKas({ dir: 'keluar', amount: 1000, reason: 'setor' });
  await w.pesan([[3000]]);
  return w;
}

test('cadangan bolak-balik menghasilkan data yang sama', async () => {
  const w = await isi();
  const file = JSON.parse(JSON.stringify(await w.repo.cadangan()));
  const baru = warung();
  await baru.jual([[1]]);
  await baru.repo.pulihkan(file);
  assert.deepEqual(JSON.parse(baru.db.snapshot()), JSON.parse(w.db.snapshot()));
  assert.equal((await baru.jual([[1000]])).no, 3, 'nomor struk lanjut dari cadangan');
});

test('berkas rusak ditolak dan tidak mengubah apa pun', async () => {
  const w = await isi();
  const asli = JSON.stringify(await w.repo.cadangan());
  const tujuan = warung();
  await tujuan.jual([[7000]]);
  const sebelum = tujuan.db.snapshot();
  const rusak = [
    () => null, () => [], () => 'x', (f) => { f.app = 'lain'; }, (f) => { f.v = 2; }, (f) => { delete f.data; }, (f) => { delete f.data.kv; },
    ...STORES.map((s) => (f) => { delete f.data[s]; }),
    (f) => { f.data.sales[0].total += 1; },
    (f) => { f.data.sales[0].lines[0].price = 1.5; },
    (f) => { f.data.sales[0].lines[0].disc += 1; },
    (f) => { f.data.sales[0].day = '2027-13-01'; },
    (f) => { f.data.sales[0].received = 0; },
    (f) => { f.data.sales[1].no = f.data.sales[0].no; },
    (f) => { f.data.sales.push({ ...f.data.sales[0] }); },
    (f) => { f.data.sales[0].sid = 'tidak-ada'; },
    (f) => { f.data.voids[0].id = 'tidak-ada'; },
    (f) => { f.data.voids[0].day = '2020-01-01'; },
    (f) => { f.data.payments[0].amount = 1e9; f.data.voids = []; },
    (f) => { f.data.payments[0].amount = -1; },
    (f) => { f.data.expenses[0].kind = 'lain'; },
    (f) => { f.data.menu[0].price = '4000'; },
    (f) => { f.data.sessions[0].opening = null; },
    (f) => { f.data.kv.open = ''; },
    (f) => { f.data.kv.counter = 1; },
    (f) => { f.data.kv.settings.cutoff = '25:00'; },
    (f) => { f.data.carts[0].lines[0].qty = 0; },
    (f) => { f.data.kv.counter = 1e12; },
    (f) => { delete f.data.voids[0].cust; },
    (f) => { delete f.data.voids[0].settled; },
    (f) => { f.data.voids[0].settled = ['tidak-ada']; },
    (f) => { f.data.voids[0].settled.push(f.data.voids[0].settled[0]); },
    (f) => { f.data.voids[0].cust = 'orang lain'; },
    (f) => { f.data.voids[0].payback = 1e14; },
    (f) => { f.data.voids[0].payback += 1; f.data.voids[0].refund += 1; },
    (f) => { f.data.voids[0].refund -= 1; },
    (f) => { f.data.voids[0].cash = -1; },
    (f) => { f.data.voids.push({ ...f.data.voids[0], id: f.data.expenses[0].id, kind: 'keluar', cust: undefined, refund: 0, payback: 0, cash: 1 }); },
    (f) => { f.data.voids.push({ ...f.data.voids[0], id: f.data.payments[0].id, kind: 'bayar', refund: 0, payback: 0, cash: 0 }); },
  ];
  for (const [i, ubah] of rusak.entries()) {
    const f = JSON.parse(asli);
    const out = ubah(f);
    const obj = out === undefined ? f : out;
    assert.notEqual(bacaCadangan(obj).problem, '', `kasus ${i}`);
    await assert.rejects(tujuan.repo.pulihkan(obj), undefined, `kasus ${i}`);
  }
  assert.equal(tujuan.db.snapshot(), sebelum);
  assert.equal(bacaCadangan(JSON.parse(asli)).problem, '');
  // properti asing tidak ikut masuk
  const f = JSON.parse(asli);
  f.data.sales[0].jahat = '<script>';
  assert.equal(bacaCadangan(f).data.sales[0].jahat, undefined);
});

test('struk 32 huruf per baris dan memuat angka yang benar', async () => {
  const w = await isi();
  const set = await w.repo.pengaturan();
  const teks = struk(w.a, set);
  for (const b of teks.split('\n')) assert.ok(b.length <= LEBAR, b);
  for (const x of ['Warung Uji', 'No. 1', 'TOTAL', 'Rp 23.000', 'Kembali', '27.000', 'Diskon', '-1.000', 'Makasih']) assert.ok(teks.includes(x), x);
  const b = struk(w.b, set, { id: w.b.id });
  assert.ok(b.includes('DIBATALKAN') && b.includes('Sisa utang') && b.includes('Rp 18.000'));
  assert.match(pengingat('Bu Rina', 15000, 'Warung Uji'), /Bu Rina.*Rp 15\.000/);
});

test('CSV: rumus dinetralkan, angka utuh', async () => {
  for (const x of ['=1+1', '+62', '-x', '@a', ' =A1', '\t=1', '\r=1']) assert.match(selCsv(x), /^"?'/, JSON.stringify(x));
  assert.equal(selCsv(-5000), '-5000');
  assert.equal(selCsv('a,"b"'), '"a,""b"""');
  const data = await (await isi()).repo.dump();
  for (const teks of [csvJual(data), csvKeluar(data), csvUtang(data)]) {
    assert.ok(teks.startsWith('\uFEFF'));
    assert.doesNotMatch(teks, /(^|,|\r\n)"?[=+@]/);
    assert.doesNotMatch(teks, /(^|,|\r\n)"?-(?!\d)/);
  }
});

test('jumlah kolom CSV cocok dengan laporan, termasuk baris pembalik', async () => {
  const w = await isi();
  const data = await w.repo.dump();
  const semua = await w.repo.laporan('2000-01-01', '2099-12-31');
  const sel = (teks) => teks.slice(1).trim().split('\r\n').slice(1).map((b) => b.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g).map((s) => s.replace(/,$/, '')));
  assert.equal(sel(csvJual(data)).reduce((a, r) => a + Number(r[10]), 0), semua.omzet);
  assert.equal(sel(csvKeluar(data)).reduce((a, r) => a + Number(r[6]), 0), semua.bahan + semua.biaya);
  assert.equal(sel(csvUtang(data)).reduce((a, r) => a + Number(r[4]), 0), (await w.repo.utang()).reduce((a, o) => a + o.saldo, 0));
});

test('satu catatan rusak tidak membuat cadangan sendiri gagal dipulihkan', async () => {
  // rusakkan tiap jenis catatan langsung di penyimpanan, bergantian
  const kasus = [['sales', (w) => w.b.id], ['sales', (w) => w.a.id], ['payments'], ['expenses'], ['moves'], ['sessions'], ['voids'], ['menu'], ['carts']];
  for (const [store, pilih] of kasus) {
    const w = await isi();
    await w.db.tx('readwrite', async (t) => {
      const rows = await t.all(store);
      const row = pilih ? rows.find((r) => r.id === pilih(w)) : rows[0];
      await t.put(store, { ...row, at: 'rusak', name: 7, openedAt: 'x' });
    });
    const file = JSON.parse(JSON.stringify(await w.repo.cadangan()));
    assert.ok(file.rusak.length >= 1, store);
    assert.equal(bacaCadangan(file).problem, '', store);
    const omzet = (await w.repo.laporan('2000-01-01', '2099-12-31')).omzet;
    const baru = warung();
    await baru.repo.pulihkan(file);
    assert.equal((await baru.repo.laporan('2000-01-01', '2099-12-31')).omzet, omzet, store);
    // cadangan dari hasil pemulihan juga harus tetap bisa dipakai
    assert.equal(bacaCadangan(JSON.parse(JSON.stringify(await baru.repo.cadangan()))).problem, '', store);
    await baru.jual([[1000]]);
  }
});

test('emoji panjang di nama tidak merusak struk dan tautan WhatsApp', async () => {
  const w = warung();
  for (const n of [15, 16, 31, 32, 39, 40, 59, 79]) {
    const s = await w.jual([[5000, 1, null, 'a'.repeat(n) + '\u{1F35C}'.repeat(30)]], { method: 'utang', custName: 'b'.repeat(n) + '\u{1F600}'.repeat(20) });
    const teks = struk(s, { shop: 'c'.repeat(n) + '\u{1F35C}'.repeat(20), footer: '' });
    assert.doesNotMatch(teks, /[\uD800-\uDFFF]/u);
    for (const b of teks.split('\n')) assert.ok(b.length <= LEBAR, b);
    assert.ok(linkWa('', teks).startsWith('https://wa.me/'));
  }
  assert.doesNotThrow(() => linkWa('', 'putus \uD83C'));
});

test('CSV: rumus sesudah titik koma ikut dinetralkan', () => {
  for (const x of ['a;=1+1', 'a; @x', 'a;"=1+1', 'a\n-1+1']) {
    for (const bagian of selCsv(x).split(/[;\n]/).slice(1)) assert.match(bagian, /^'/, JSON.stringify(x));
  }
  assert.equal(selCsv('a;b'), '"a;b"');
});
