// Identitas uang diuji dengan ribuan kejadian acak, dibandingkan dengan hitungan lugu yang ditulis terpisah.
import test from 'node:test';
import assert from 'node:assert/strict';
import { warung, acak } from './helpers.js';

const CUT = '04:00';
function hariModel(ms) {
  const d = new Date(ms);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function jalankan(seed, langkah, metode, hitung) {
  const r = acak(seed);
  const w = warung([2027, 1, 1, 7, 0]);
  const { repo } = w;
  await repo.simpanPengaturan({ cutoff: CUT, method: metode });

  // model lugu
  const laci = { buka: null, lepas: 0, nLepas: 0 };
  const buku = new Map(); // hari -> angka
  const utang = new Map();
  const jual = [];
  const keluar = [];
  const kas = [];
  const bayar = [];
  const tertutup = []; // [id, expected, beku]
  const laporanBeku = new Map();
  const hari = () => hariModel(w.jam.t);
  const catat = (d, k, n) => {
    const x = buku.get(d) || { omzet: 0, diskon: 0, modal: 0, bahan: 0, biaya: 0, trx: 0, tunai: 0, qris: 0, transfer: 0, utang: 0, utangBaru: 0, bayarUtang: 0 };
    x[k] += n;
    buku.set(d, x);
  };
  const uang = (n) => { if (!n) return; if (laci.buka) laci.buka.isi += n; else { laci.lepas += n; laci.nLepas += 1; } };

  const aksi = {
    async jual() {
      const barang = Array.from({ length: r.int(1, 4) }, () => [r.int(1, 40) * 500, r.int(1, 5), r() < 0.15 ? null : r.int(0, 20) * 500]);
      const kotor = barang.reduce((a, [p, q]) => a + p * q, 0);
      const diskon = r() < 0.3 ? r.int(0, Math.floor(kotor / 2)) : 0;
      const total = kotor - diskon;
      const method = r.pick(['tunai', 'tunai', 'qris', 'transfer', 'utang']);
      const cust = r.pick(['Bu Rina', 'Pak Darto', 'Mas Ujang']);
      const dp = method === 'utang' && r() < 0.4 ? r.int(0, total - 1) : 0;
      const sale = await w.jual(barang, { method, received: total + r.int(0, 3) * 1000, custName: cust, dp }, diskon);
      assert.equal(sale.total, total);
      assert.equal(sale.lines.reduce((a, l) => a + l.price * l.qty - l.disc, 0), total);
      const tunai = method === 'tunai' ? total : method === 'utang' ? dp : 0;
      uang(tunai);
      const s = { id: sale.id, day: hari(), total, diskon, method, dp, cust: cust.toLowerCase(), modal: barang.reduce((a, [, q, c]) => a + (c ?? 0) * q, 0), batal: false };
      jual.push(s);
      if (method === 'utang') utang.set(s.cust, (utang.get(s.cust) || 0) + total - dp);
      posting(s, 1, s.day);
    },
    async batalJual() {
      const sisa = jual.filter((s) => !s.batal);
      if (!sisa.length) return;
      // sering pilih struk utang, karena di situ uang bisa terbalik dua kali
      const ngutang = sisa.filter((x) => x.method === 'utang');
      const s = ngutang.length && r() < 0.5 ? r.pick(ngutang) : r() < 0.5 ? sisa.at(-1) : r.pick(sisa);
      const info = await repo.infoBatal('jual', s.id);
      let kembali = s.total;
      let lebih = 0;
      if (s.method === 'utang') {
        lebih = Math.max(0, s.total - s.dp - utang.get(s.cust));
        kembali = s.dp + lebih;
      }
      assert.equal(info.refund, kembali);
      const tunai = r() < 0.6;
      await repo.batal('jual', s.id, 'salah', { tunai, lihat: kembali });
      await assert.rejects(repo.batal('jual', s.id, 'lagi', { tunai }), /sudah dibatalkan/);
      s.batal = true;
      s.lebih = lebih;
      if (tunai) uang(-kembali);
      if (s.method === 'utang') utang.set(s.cust, utang.get(s.cust) - (s.total - s.dp) + lebih);
      posting(s, -1, hari() < s.day ? s.day : hari());
    },
    async keluar() {
      const e = { kind: r.pick(['bahan', 'biaya']), amount: r.int(1, 100) * 1000, drawer: r() < 0.7 };
      const rec = await repo.tambahKeluar(e);
      if (e.drawer) uang(-e.amount);
      keluar.push({ ...e, id: rec.id, day: hari(), batal: false });
      catat(hari(), e.kind, e.amount);
    },
    async batalKeluar() {
      const sisa = keluar.filter((e) => !e.batal);
      if (!sisa.length) return;
      const e = r.pick(sisa);
      await repo.batal('keluar', e.id, 'salah ketik');
      e.batal = true;
      if (e.drawer) uang(e.amount);
      catat(hari(), e.kind, -e.amount);
    },
    async kas() {
      const m = { dir: r.pick(['masuk', 'keluar']), amount: r.int(1, 50) * 1000 };
      const rec = await repo.tambahKas({ ...m, reason: 'x' });
      uang(m.dir === 'masuk' ? m.amount : -m.amount);
      kas.push({ ...m, id: rec.id, batal: false });
    },
    async batalKas() {
      const sisa = kas.filter((m) => !m.batal);
      if (!sisa.length) return;
      const m = r.pick(sisa);
      await repo.batal('kas', m.id, 'salah');
      m.batal = true;
      uang(m.dir === 'masuk' ? -m.amount : m.amount);
    },
    async bayar() {
      const hutang = [...utang].filter(([, n]) => n > 0);
      if (!hutang.length) return;
      const [cust, sisa] = r.pick(hutang);
      await assert.rejects(repo.bayarUtang({ cust, amount: sisa + 1, cash: true }), /lebih besar|belum benar/);
      const amount = r() < 0.4 ? sisa : r.int(1, sisa);
      const cash = r() < 0.6;
      const rec = await repo.bayarUtang({ cust, amount, cash });
      utang.set(cust, sisa - amount);
      catat(hari(), 'bayarUtang', amount);
      if (cash) uang(amount);
      bayar.push({ id: rec.id, cust, amount, cash, batal: false });
    },
    async batalBayar() {
      const sisa = bayar.filter((p) => !p.batal);
      if (!sisa.length) return;
      const p = r.pick(sisa);
      // uang yang sudah dikembalikan lewat batal struk tidak boleh dibalik sekali lagi
      const dipegang = sisa.filter((x) => x.cust === p.cust).reduce((a, x) => a + x.amount, 0)
        - jual.filter((s) => s.batal && s.cust === p.cust).reduce((a, s) => a + s.lebih, 0);
      if (dipegang < p.amount) {
        await assert.rejects(repo.batal('bayar', p.id, 'belum jadi bayar'), /sudah tercatat dikembalikan/);
        hitung.batalBayarDitolak = (hitung.batalBayarDitolak || 0) + 1;
        return;
      }
      await repo.batal('bayar', p.id, 'belum jadi bayar');
      catat(hari(), 'bayarUtang', -p.amount);
      p.batal = true;
      utang.set(p.cust, utang.get(p.cust) + p.amount);
      if (p.cash) uang(-p.amount);
    },
    async bukaTutup() {
      if (!laci.buka) {
        const awal = r.int(0, 20) * 10000;
        const tambahkan = r() < 0.5;
        const sesi = await repo.bukaLaci({ opening: awal, tambahkan, lihat: laci.lepas });
        assert.equal(sesi.loose.total, laci.lepas);
        assert.equal(sesi.loose.count, laci.nLepas);
        laci.buka = { id: sesi.id, isi: awal + (laci.nLepas && tambahkan ? laci.lepas : 0) };
        laci.lepas = 0;
        laci.nLepas = 0;
      } else {
        const v = await repo.sesi(laci.buka.id);
        assert.equal(v.expected, laci.buka.isi, 'isi laci');
        const counted = Math.max(0, v.expected + r.pick([0, 0, -2000, 5000]));
        const done = await repo.tutupLaci(laci.buka.id, { counted, lihat: v.expected });
        tertutup.push([done.id, v.expected, JSON.stringify(await repo.sesi(done.id))]);
        laci.buka = null;
      }
    },
    async waktu() { w.maju(r.pick([3, 17, 95, 400, 1500])); },
  };

  function posting(s, tanda, d) {
    catat(d, 'omzet', tanda * s.total);
    catat(d, 'diskon', tanda * s.diskon);
    catat(d, 'modal', tanda * s.modal);
    catat(d, 'trx', tanda);
    catat(d, s.method, tanda * s.total);
    if (s.method === 'utang') catat(d, 'utangBaru', tanda * (s.total - s.dp));
  }

  const BOBOT = ['jual', 'jual', 'jual', 'jual', 'batalJual', 'keluar', 'batalKeluar', 'kas', 'batalKas', 'bayar', 'bayar', 'batalBayar', 'bukaTutup', 'waktu', 'waktu'];
  for (let i = 0; i < langkah; i += 1) {
    const nama = r.pick(BOBOT);
    await aksi[nama]();
    hitung[nama] = (hitung[nama] || 0) + 1;
    if (laci.buka && i % 25 === 0) assert.equal((await repo.sesi(laci.buka.id)).expected, laci.buka.isi);
    if (i % 60 === 59) {
      // laporan tanggal lama tidak boleh berubah oleh kejadian sesudahnya
      for (const [d, foto] of laporanBeku) assert.equal(await potret(d), foto, `laporan ${d} berubah`);
      for (const d of buku.keys()) if (d < hari() && !laporanBeku.has(d)) laporanBeku.set(d, await potret(d));
    }
  }
  async function potret(d) {
    const l = await repo.laporan(d, d);
    return JSON.stringify([l.omzet, l.diskon, l.modal, l.bahan, l.biaya, l.trx, l.laba, l.per, l.utangBaru, l.bayarUtang]);
  }

  for (const [d, x] of buku) {
    const l = await repo.laporan(d, d);
    assert.deepEqual([l.omzet, l.diskon, l.kotor, l.bahan, l.biaya, l.trx, l.utangBaru, l.modal, l.bayarUtang],
      [x.omzet, x.diskon, x.omzet + x.diskon, x.bahan, x.biaya, x.trx, x.utangBaru, x.modal, x.bayarUtang], d);
    assert.deepEqual(l.per, { tunai: x.tunai, qris: x.qris, transfer: x.transfer, utang: x.utang }, d);
    assert.equal(l.laba, metode === 'kas' ? x.omzet - x.bahan - x.biaya : x.omzet - x.modal - x.biaya, d);
    assert.equal(l.laris.reduce((a, i) => a + i.total, 0), l.omzet, 'jumlah per barang = omzet');
  }
  const semua = await repo.laporan('2000-01-01', '2099-12-31');
  assert.equal(semua.omzet, jual.filter((s) => !s.batal).reduce((a, s) => a + s.total, 0));
  for (const o of await repo.utang()) { assert.equal(o.saldo, utang.get(o.cust), o.cust); assert.ok(o.saldo >= 0);
    const belanja = jual.filter((s) => !s.batal && s.cust === o.cust && s.method === 'utang').reduce((a, s) => a + s.total - s.dp, 0);
    assert.ok(o.saldo <= belanja, 'utang tidak boleh lebih besar dari belanja yang masih berlaku');
  }
  for (const [id, expected, foto] of tertutup) {
    const v = await repo.sesi(id);
    assert.equal(v.expected, expected);
    assert.equal(JSON.stringify(v), foto, 'sesi tertutup berubah');
    // catatan sesi itu, dihitung ulang sekarang, tetap sama dengan angka bekunya
    const { hitungLaci } = await import('../js/core.js');
    assert.equal(hitungLaci(v.sesi, await repo.rincianSesi(id)).expected, expected);
  }
  assert.equal(repo.rusak.size, 0);
  const { bacaCadangan } = await import('../js/schema.js');
  assert.equal(bacaCadangan(await repo.cadangan()).problem, '', 'data hasil acak harus lolos pemeriksaan cadangan');
  // semua struk utang dibatalkan: tidak ada yang boleh masih berutang, dan sisa pembayaran tidak bisa dibalik lagi
  for (const s of jual) if (!s.batal && s.method === 'utang') await repo.batal('jual', s.id, 'bersih', { tunai: true });
  for (const p of bayar) if (!p.batal) await assert.rejects(repo.batal('bayar', p.id, 'bersih'), /sudah tercatat dikembalikan/);
  for (const o of await repo.utang()) assert.equal(o.saldo, 0, o.cust);
  return { jual: jual.length, tertutup: tertutup.length, hari: buku.size };
}

test('identitas uang tahan ribuan kejadian acak', async (t) => {
  const hitung = {};
  const total = { jual: 0, tertutup: 0, hari: 0 };
  for (let seed = 1; seed <= 8; seed += 1) {
    const h = await jalankan(seed, 700, seed % 2 ? 'modal' : 'kas', hitung);
    for (const k of Object.keys(total)) total[k] += h[k];
  }
  t.diagnostic(JSON.stringify({ ...total, ...hitung }));
  assert.ok(total.jual > 1000 && total.tertutup > 100 && hitung.batalJual > 200 && hitung.batalBayar > 100 && hitung.batalBayarDitolak > 20);
});
