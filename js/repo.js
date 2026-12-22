// Semua operasi usaha. Tiap perubahan satu transaksi. Catatan uang hanya ditambah, tidak diubah atau dihapus.
import * as C from './core.js';
import { uangSah, MAKS } from './uang.js';
import { hariUsaha, jamSah } from './tanggal.js';
import { STORES, KV, sah, bacaCadangan, lepaskanYatim, VERSI_CADANGAN } from './schema.js';

const { tolak, bersih } = C;
export const PENGATURAN = { shop: '', footer: 'Terima kasih sudah mampir.', cutoff: '00:00', method: 'modal' };
const TOKO = { jual: 'sales', keluar: 'expenses', kas: 'moves', bayar: 'payments' };
const AKHIR = '9999-99-99';
const CATATAN = ['sales', 'voids', 'payments', 'expenses', 'moves'];

export function idBaru() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

const uang = (n, label, min = 0) => (uangSah(n, min, MAKS) ? n : tolak(`${label} belum benar.`));

export function createRepo({ db, now = Date.now, newId = idBaru, onChange = () => {} }) {
  const rusak = new Map(); // catatan yang tidak terbaca, tidak ikut dihitung
  const saring = (store, rows) => rows.filter((r) => {
    const ok = sah(store, r);
    if (!ok) rusak.set(`${store}:${r?.id}`, { store, row: r });
    return ok;
  });
  const semua = async (t, store, index, lo, hi) => saring(store, await t.all(store, index, lo, hi));
  const baca = (fn) => db.tx('readonly', fn);
  async function tulis(fn) {
    const out = await db.tx('readwrite', fn);
    onChange();
    return out;
  }

  async function kv(t, k, def) {
    const row = await t.get('kv', k);
    if (row === undefined) return def;
    try { return KV[k](row.v); } catch { rusak.set(`kv:${k}`, { store: 'kv', row }); return def; }
  }
  const setKv = (t, k, v) => t.put('kv', { k, v });
  const pengaturan = async (t) => ({ ...PENGATURAN, ...(await kv(t, 'settings', {})) });

  // Waktu, tanggal usaha, dan sesi laci untuk catatan baru.
  async function cap(t) {
    const at = now();
    const setelan = await pengaturan(t);
    await setKv(t, 'lastAt', Math.max(at, await kv(t, 'lastAt', 0)));
    if (!(await kv(t, 'firstAt', 0))) await setKv(t, 'firstAt', at);
    return { at, day: hariUsaha(at, setelan.cutoff), sid: await kv(t, 'open', '') };
  }

  // Uang tunai yang bergerak saat laci belum dibuka dikumpulkan sampai sesi berikutnya dibuka.
  async function catatLepas(t, sid, cash) {
    if (sid || !cash) return;
    const l = await kv(t, 'loose', { total: 0, count: 0 });
    await setKv(t, 'loose', { total: l.total + cash, count: l.count + 1 });
  }

  async function utangOrang(t, cust) {
    const voids = await semua(t, 'voids', 'cust', cust, cust);
    const payments = await semua(t, 'payments', 'cust', cust, cust);
    return { ...C.hitungUtang(await semua(t, 'sales', 'cust', cust, cust), voids, payments), ...C.nasibBayar(voids, payments) };
  }

  async function catat(t, store, rec, cash) {
    const s = await cap(t);
    const full = { id: newId(), ...s, ...rec };
    if (!sah(store, full)) tolak('Isian belum benar.');
    await t.add(store, full);
    await catatLepas(t, s.sid, cash);
    return full;
  }

  async function infoBatal(t, kind, id) {
    const target = await t.get(TOKO[kind], id);
    if (!target) tolak('Catatan tidak ditemukan.');
    if (await t.get('voids', id)) tolak('Catatan ini sudah dibatalkan.');
    const info = { target, cash: 0, refund: 0, payback: 0, tanyaTunai: false };
    if (kind === 'jual') {
      if (target.method === 'utang') {
        // bagian utang struk ini yang sudah terlanjur dibayar harus dikembalikan
        const sisa = C.sisaUtang(target);
        const orang = await utangOrang(t, target.cust);
        info.payback = Math.min(sisa, Math.max(0, sisa - orang.saldo));
        // semua pembayaran yang masih berlaku ikut diperhitungkan di sini, jadi ditandai satu per satu
        if (info.payback) info.settled = orang.bebas;
        info.refund = target.dp + info.payback;
      } else info.refund = target.total;
      info.tanyaTunai = info.refund > 0;
    } else if (kind === 'keluar') info.cash = target.drawer ? target.amount : 0;
    else if (kind === 'kas') info.cash = target.dir === 'masuk' ? -target.amount : target.amount;
    else {
      if ((await utangOrang(t, target.cust)).terpakai.has(id)) {
        tolak('Pembayaran ini tidak bisa dibatalkan lagi, karena sesudahnya ada struk batal yang uangnya sudah tercatat dikembalikan. Kalau isi laci beda, betulkan lewat uang masuk / keluar lain di halaman Laci.');
      }
      info.cash = target.cash ? -target.amount : 0;
    }
    return info;
  }

  async function lihatSesi(t, id) {
    const sesi = await t.get('sessions', id);
    if (!sesi || !sah('sessions', sesi)) return null;
    if (sesi.closedAt) return { sesi, parts: sesi.parts, expected: sesi.expected }; // beku
    const isi = {};
    for (const s of CATATAN) isi[s] = await semua(t, s, 'sid', id, id);
    return { sesi, ...C.hitungLaci(sesi, isi), isi };
  }

  const repo = {
    rusak,
    pengaturan: () => baca(pengaturan),
    simpanPengaturan: (patch) => tulis(async (t) => {
      const next = { ...(await pengaturan(t)), ...patch };
      if (!jamSah(next.cutoff)) tolak('Jam ganti hari belum benar.');
      next.shop = bersih(next.shop, 60);
      next.footer = bersih(next.footer, 200);
      await setKv(t, 'settings', KV.settings(next));
    }),
    hariIni: () => baca(async (t) => hariUsaha(now(), (await pengaturan(t)).cutoff)),
    status: () => baca(async (t) => ({
      counter: await kv(t, 'counter', 0), lastAt: await kv(t, 'lastAt', 0), firstAt: await kv(t, 'firstAt', 0),
      backup: await kv(t, 'backup', null), open: await kv(t, 'open', ''), loose: await kv(t, 'loose', { total: 0, count: 0 }), hilang: await kv(t, 'hilang', 0), now: now(),
    })),

    // ---------- menu ----------
    menu: () => baca(async (t) => (await semua(t, 'menu')).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))),
    simpanMenu: (item) => tulis(async (t) => {
      const lama = item.id ? await t.get('menu', item.id) : null;
      const all = await semua(t, 'menu');
      const next = {
        id: item.id || newId(), name: bersih(item.name) || tolak('Nama menu harus diisi.'), price: uang(item.price, 'Harga'),
        cost: item.cost === null || item.cost === undefined ? null : uang(item.cost, 'Modal'), cat: bersih(item.cat, 40),
        order: lama ? lama.order : all.reduce((m, x) => Math.max(m, x.order), 0) + 1, sold: !!item.sold, arch: !!item.arch,
      };
      await t.put('menu', next);
      return next;
    }),
    ubahMenu: (id, patch) => tulis(async (t) => {
      const item = await t.get('menu', id);
      if (!item) tolak('Menu tidak ditemukan.');
      await t.put('menu', { ...item, ...patch });
    }),
    geserMenu: (id, arah) => tulis(async (t) => {
      const all = (await semua(t, 'menu')).filter((m) => !m.arch).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
      const i = all.findIndex((m) => m.id === id);
      const j = i + arah;
      if (i < 0 || j < 0 || j >= all.length) return;
      [all[i], all[j]] = [all[j], all[i]];
      for (let k = 0; k < all.length; k += 1) await t.put('menu', { ...all[k], order: k + 1 });
    }),

    // ---------- pesanan terbuka ----------
    carts: () => baca(async (t) => (await semua(t, 'carts')).sort((a, b) => a.at - b.at)),
    cart: (id) => baca(async (t) => {
      const c = await t.get('carts', id);
      return (c && saring('carts', [c])[0]) || null;
    }),
    // Baca, ubah, tulis dalam satu transaksi, jadi ketukan cepat dan tab lain tidak saling menimpa.
    ubahCart: (id, ubah) => tulis(async (t) => {
      if (await t.get('sales', id)) tolak('Pesanan ini sudah dibayar.');
      const cart = (await t.get('carts', id)) || { id, rev: 0, label: '', lines: [], discount: 0, at: now() };
      ubah(cart);
      cart.label = bersih(cart.label, 40);
      cart.discount = Math.min(cart.discount, C.subtotal(cart.lines));
      cart.rev += 1;
      if (!cart.lines.length && !cart.label) { await t.del('carts', id); return null; }
      if (cart.lines.length > C.MAKS_BARIS) tolak('Terlalu banyak baris dalam satu pesanan.');
      if (!sah('carts', cart)) tolak('Isian belum benar. Cek harga dan jumlahnya.');
      await t.put('carts', cart);
      return cart;
    }),
    tambahItem(cartId, item) {
      return repo.ubahCart(cartId, (c) => {
        const cost = item.cost ?? null;
        const ada = item.id && c.lines.find((l) => l.itemId === item.id && !l.note && l.price === item.price && l.cost === cost);
        if (ada) ada.qty = Math.min(C.MAKS_QTY, ada.qty + 1);
        else {
          c.lines.push({ key: newId(), itemId: item.id || '', name: bersih(item.name) || tolak('Nama barang harus diisi.'), price: uang(item.price, 'Harga'),
            cost: cost === null ? null : uang(cost, 'Modal'), qty: 1, note: '' });
        }
      });
    },
    buangCart: (id) => tulis((t) => t.del('carts', id)),

    // ---------- bayar ----------
    // Kunci unik penjualan = id pesanan: ketuk dua kali atau dua tab tetap satu penjualan.
    bayar: (cartId, bayar, revTerlihat) => tulis(async (t) => {
      const lama = await t.get('sales', cartId);
      if (lama) return { sale: lama, sudah: true };
      const cart = await t.get('carts', cartId);
      if (!cart) tolak('Pesanan ini sudah tidak ada. Mungkin dihapus di tab lain.');
      if (revTerlihat !== undefined && cart.rev !== revTerlihat) tolak('Pesanan ini baru saja berubah. Cek lagi totalnya.');
      const terakhir = (await t.last('sales', 'no'))?.no || 0;
      const no = Math.max(await kv(t, 'counter', 0), terakhir) + 1;
      const sale = C.susunJual(cart, bayar, { no, ...(await cap(t)) });
      if (!sah('sales', sale)) tolak('Isian pesanan belum benar.');
      await t.add('sales', sale);
      await setKv(t, 'counter', no);
      await t.del('carts', cartId);
      await catatLepas(t, sale.sid, C.tunaiJual(sale));
      return { sale, sudah: false };
    }),
    jual: (id) => baca(async (t) => {
      const sale = await t.get('sales', id);
      return sale && sah('sales', sale) ? { sale, batal: (await t.get('voids', id)) || null } : null;
    }),

    // ---------- batal ----------
    infoBatal: (kind, id) => baca((t) => infoBatal(t, kind, id)),
    batal: (kind, id, alasan, { tunai, lihat } = {}) => tulis(async (t) => {
      const reason = bersih(alasan, 200) || tolak('Tulis alasan batalnya.');
      const info = await infoBatal(t, kind, id);
      if (lihat !== undefined && lihat !== info.refund) tolak('Angka pengembalian baru saja berubah. Buka lagi dan cek.');
      if (info.tanyaTunai && typeof tunai !== 'boolean') tolak('Pilih dulu uangnya dikembalikan dari mana.');
      const cash = kind === 'jual' ? (tunai && info.refund ? -info.refund : 0) : info.cash;
      const s = await cap(t);
      // pembalikan tidak boleh bertanggal lebih lama dari catatan aslinya
      if (s.day < info.target.day) s.day = info.target.day;
      const rec = { id, kind, ...s, reason, cash, refund: info.refund, payback: info.payback };
      if (info.target.cust) rec.cust = info.target.cust;
      if (info.settled) rec.settled = info.settled;
      await t.add('voids', rec);
      await catatLepas(t, s.sid, cash);
      return rec;
    }),

    // ---------- pengeluaran, kas lain, utang ----------
    tambahKeluar: ({ kind, amount, cat = '', note = '', drawer }) => tulis((t) => catat(t, 'expenses',
      { kind, cat: bersih(cat, 40), note: bersih(note, 120), amount: uang(amount, 'Jumlah', 1), drawer: !!drawer }, drawer ? -amount : 0)),
    tambahKas: ({ dir, amount, reason }) => tulis((t) => catat(t, 'moves',
      { dir, amount: uang(amount, 'Jumlah', 1), reason: bersih(reason, 120) || tolak('Tulis alasannya.') }, dir === 'masuk' ? amount : -amount)),
    bayarUtang: ({ cust, amount, cash }) => tulis(async (t) => {
      uang(amount, 'Jumlah', 1);
      const owed = (await utangOrang(t, cust)).saldo;
      if (amount > owed) tolak('Tidak boleh lebih besar dari sisa utang.');
      const s = (await semua(t, 'sales', 'cust', cust, cust))[0];
      return catat(t, 'payments', { cust, custName: s.custName, amount, cash: !!cash }, cash ? amount : 0);
    }),
    utang: () => baca(async (t) => {
      const per = new Map();
      const orang = (c) => per.get(c) || per.set(c, { cust: c, name: c, s: [], v: [], p: [] }).get(c);
      for (const s of await semua(t, 'sales', 'cust')) { const o = orang(s.cust); o.s.push(s); o.name = s.custName; }
      for (const v of await semua(t, 'voids', 'cust')) orang(v.cust).v.push(v);
      for (const p of await semua(t, 'payments', 'cust')) orang(p.cust).p.push(p);
      return [...per.values()].map((o) => ({ cust: o.cust, name: o.name, saldo: C.saldoUtang(o.s, o.v, o.p) }))
        .sort((a, b) => b.saldo - a.saldo || a.name.localeCompare(b.name));
    }),
    pelanggan: (cust) => baca(async (t) => {
      const sales = await semua(t, 'sales', 'cust', cust, cust);
      const voids = await semua(t, 'voids', 'cust', cust, cust);
      const payments = await semua(t, 'payments', 'cust', cust, cust);
      const terbaru = [...sales].sort((a, b) => b.no - a.no)[0];
      return { name: terbaru?.custName || cust, sales, voids, payments, saldo: C.saldoUtang(sales, voids, payments) };
    }),

    // ---------- laci ----------
    bukaLaci: ({ opening, place = '', person = '', tambahkan, lihat }) => tulis(async (t) => {
      if (await kv(t, 'open', '')) tolak('Laci sudah terbuka.');
      uang(opening, 'Uang awal');
      const l = await kv(t, 'loose', { total: 0, count: 0 });
      if (l.count && typeof tambahkan !== 'boolean') tolak('Pilih dulu: tunai sebelum laci dibuka mau ditambahkan atau tidak.');
      if (lihat !== undefined && lihat !== l.total) tolak('Ada catatan baru. Cek lagi angkanya.');
      const s = await cap(t);
      const sesi = { id: newId(), openedAt: s.at, day: s.day, opening, place: bersih(place, 40), person: bersih(person, 40), closedAt: 0, counted: 0, expected: 0, note: '',
        loose: { total: l.total, count: l.count, added: l.count ? tambahkan : false }, parts: null };
      await t.add('sessions', sesi);
      await setKv(t, 'open', sesi.id);
      await setKv(t, 'loose', { total: 0, count: 0 });
      return sesi;
    }),
    sesi: (id) => baca((t) => lihatSesi(t, id)),
    sesiTerbuka: () => baca(async (t) => {
      const id = await kv(t, 'open', '');
      return id ? lihatSesi(t, id) : null;
    }),
    // catatan milik satu sesi, untuk dilacak satu per satu
    rincianSesi: (id) => baca(async (t) => {
      const isi = {};
      for (const s of CATATAN) isi[s] = await semua(t, s, 'sid', id, id);
      return isi;
    }),
    daftarSesi: () => baca(async (t) => (await semua(t, 'sessions')).sort((a, b) => b.openedAt - a.openedAt)),
    tutupLaci: (id, { counted, lihat, note = '' }) => tulis(async (t) => {
      if ((await kv(t, 'open', '')) !== id) tolak('Sesi ini sudah ditutup.');
      if (!uangSah(counted, 0, MAKS * 10)) tolak('Isi dulu uang hasil hitunganmu.');
      const v = await lihatSesi(t, id);
      if (lihat !== undefined && lihat !== v.expected) tolak('Ada catatan baru sejak angka tadi tampil. Cek lagi lalu tutup.');
      const done = { ...v.sesi, closedAt: Math.max(now(), 1), counted, expected: v.expected, parts: v.parts, note: bersih(note, 400) };
      await t.put('sessions', done);
      await setKv(t, 'open', '');
      return done;
    }),

    // ---------- laporan ----------
    isiHari: (from, to) => baca(async (t) => {
      const rows = {};
      for (const s of CATATAN) rows[s] = await semua(t, s, 'day', from, to);
      // catatan asli dari yang dibatalkan di rentang ini, termasuk yang lebih lama
      const dekat = { jual: new Map(rows.sales.map((s) => [s.id, s])), keluar: new Map(rows.expenses.map((e) => [e.id, e])), bayar: new Map(rows.payments.map((p) => [p.id, p])) };
      const undone = { jual: [], keluar: [], bayar: [] };
      for (const v of rows.voids) {
        if (!undone[v.kind]) continue;
        const asli = dekat[v.kind].get(v.id) || saring(TOKO[v.kind], [await t.get(TOKO[v.kind], v.id)])[0];
        if (asli) undone[v.kind].push(asli);
      }
      // status batal (kapan pun) untuk daftar di layar.
      // Pembatalan tidak pernah bertanggal sebelum catatannya, jadi cukup cari dari tanggal awal ke depan.
      const batal = new Set((await t.all('voids', 'day', from, AKHIR)).map((v) => v.id));
      return { ...rows, undoneSales: undone.jual, undoneExpenses: undone.keluar, undonePayments: undone.bayar, batal, method: (await pengaturan(t)).method };
    }),
    async laporan(from, to) {
      const isi = await repo.isiHari(from, to);
      return { ...C.laporan(isi, isi.method), isi };
    },
    // catatan satu hari untuk layar pengeluaran, tanpa memuat penjualan
    keluarHari: (day) => baca(async (t) => {
      const rows = await semua(t, 'expenses', 'day', day, day);
      const batal = new Set((await t.all('voids', 'day', day, AKHIR)).map((v) => v.id));
      return { rows: rows.sort((a, b) => b.at - a.at), batal };
    }),

    // ---------- cadangan ----------
    dump: () => baca(async (t) => {
      const data = { kv: {} };
      for (const s of STORES) data[s] = await semua(t, s);
      for (const k of Object.keys(KV)) { const v = await kv(t, k, undefined); if (v !== undefined) data.kv[k] = v; }
      return data;
    }),
    async cadangan() {
      const data = await repo.dump();
      const lepas = rusak.size ? lepaskanYatim(data) : [];
      const file = { app: 'laci-warung', v: VERSI_CADANGAN, made: now(), data };
      if (rusak.size) file.rusak = [...rusak.values(), ...lepas];
      return file;
    },
    // counter = isi berkas yang diunduh, jadi penjualan yang masuk sesudahnya tetap dianggap belum dicadangkan
    tandaiCadangan: (counter) => tulis((t) => setKv(t, 'backup', { at: now(), counter })),
    // Ganti semua isi. Berkas diperiksa dulu seluruhnya; penggantian satu transaksi.
    async pulihkan(obj) {
      const { data, problem } = bacaCadangan(obj);
      if (problem) tolak(problem);
      await tulis(async (t) => {
        for (const s of [...STORES, 'kv']) await t.clear(s);
        // dikirim per gerombol: jauh lebih cepat daripada menunggu satu per satu
        for (const s of STORES) {
          for (let i = 0; i < data[s].length; i += 2000) await Promise.all(data[s].slice(i, i + 2000).map((row) => t.add(s, row)));
        }
        for (const [k, v] of Object.entries(data.kv)) await setKv(t, k, v);
      });
      rusak.clear();
    },
    async hapusSemua() {
      await tulis(async (t) => { for (const s of [...STORES, 'kv']) await t.clear(s); });
      rusak.clear();
    },
  };

  return repo;
}

// Perlu ingatkan cadangan? Ada penjualan baru dan cadangan terakhir lebih dari 7 hari.
export function perluCadangan({ counter, backup, firstAt, now }) {
  const baru = counter > (backup?.counter || 0);
  const sejak = backup?.at || firstAt;
  return baru && !!sejak && now - sejak > 7 * 86400000;
}
