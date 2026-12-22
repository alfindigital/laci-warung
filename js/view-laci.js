// Laci (sesi uang tunai) dan pengeluaran.
import { h, button, link, hint, actions, pageHead, section, empty, field, textInput, moneyInput, check, radios, radioValue, toast, formDialog, guardForm, uangDari, angkaList } from './ui.js';
import { app, simpan, hooks } from './ctx.js';
import { LABEL_LACI, METODE, tunaiJual } from './core.js';
import { rupiah, angka, bacaRupiah } from './uang.js';
import { tulisHari, jamLokal, tulisWaktu, hariSah } from './tanggal.js';
import { mintaBatal } from './view-jual.js';

const PECAHAN = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];
const selisih = (d) => (d === 0 ? 'Pas' : d > 0 ? `Lebih ${rupiah(d)}` : `Kurang ${rupiah(-d)}`);

const rincian = (parts, expected) => angkaList([
  ...Object.entries(LABEL_LACI).filter(([k]) => k === 'modal' || k === 'jualTunai' || parts[k]).map(([k, label]) => [label, parts[k]]),
  ['Uang yang seharusnya ada', expected, 'sum__big'],
]);

// Daftar catatan satu per satu supaya angka laci bisa dilacak.
function lacak(isi) {
  const rows = [
    ...isi.sales.map((s) => [s.at, `Struk ${s.no}, ${METODE[s.method]}`, tunaiJual(s), `#/struk/${s.id}`]),
    ...isi.payments.map((p) => [p.at, `${p.custName} bayar utang${p.cash ? '' : ' (non-tunai)'}`, p.cash ? p.amount : 0]),
    ...isi.expenses.map((e) => [e.at, `${e.kind === 'bahan' ? 'Belanja' : 'Biaya'} ${e.cat || e.note}${e.drawer ? '' : ' (bukan dari laci)'}`, e.drawer ? -e.amount : 0]),
    ...isi.moves.map((m) => [m.at, `Uang ${m.dir}: ${m.reason}`, m.dir === 'masuk' ? m.amount : -m.amount]),
    ...isi.voids.map((v) => [v.at, `Batal: ${v.reason}`, v.cash]),
  ].filter((r) => r[2]).sort((a, b) => b[0] - a[0]);
  if (!rows.length) return hint('Belum ada uang tunai yang bergerak di sesi ini.');
  const list = h('ul', { class: 'list' });
  let tampil = 0;
  const lagi = button('Tampilkan lagi', () => tambah());
  function tambah() {
    list.append(...rows.slice(tampil, tampil + 50).map(([at, label, n, href]) => h('li', {},
      href ? h('a', { href }, `${jamLokal(at)} ${label}`) : h('span', {}, `${jamLokal(at)} ${label}`), h('strong', {}, rupiah(n)))));
    tampil += 50;
    lagi.hidden = tampil >= rows.length;
  }
  tambah();
  return h('details', {}, h('summary', {}, `Lihat ${rows.length} catatan tunai`), list, lagi);
}

async function sesiLengkap(id) {
  const v = await app.repo.sesi(id);
  return v && { ...v, isi: v.isi || await app.repo.rincianSesi(id) };
}

export async function viewLaci([id]) {
  if (id) {
    const v = await sesiLengkap(id);
    if (!v) return [pageHead('Laci'), empty('Sesi tidak ditemukan', link('Ke Laci', '#/laci'))];
    const s = v.sesi;
    return [
      pageHead(`Laci ${tulisHari(s.day)}`, link('Kembali', '#/laci', 'btn--small')),
      hint(`${s.place || 'Tanpa nama tempat'}${s.person ? ' · ' + s.person : ''} · buka ${tulisWaktu(s.openedAt)}${s.closedAt ? ' · tutup ' + tulisWaktu(s.closedAt) : ' · masih terbuka'}`),
      rincian(v.parts, v.expected),
      s.loose.count && !s.loose.added ? hint(`Ada ${rupiah(s.loose.total)} tunai sebelum laci dibuka (${s.loose.count} catatan) yang dipilih tidak ditambahkan.`) : null,
      s.closedAt ? angkaList([['Uang hasil hitung', s.counted], ['Selisih', selisih(s.counted - s.expected), 'sum__big']]) : null,
      s.note ? h('p', { class: 'note' }, s.note) : null,
      s.closedAt ? hint('Sesi tertutup tidak berubah lagi. Pembatalan sesudahnya masuk ke sesi yang sedang terbuka.') : null,
      lacak(v.isi),
    ];
  }

  const open = await app.repo.sesiTerbuka();
  const riwayat = (await app.repo.daftarSesi()).filter((s) => s.closedAt);
  const daftar = riwayat.length ? section('Sesi sebelumnya', h('ul', { class: 'list' }, riwayat.slice(0, 60).map((s) => h('li', {},
    h('a', { href: `#/laci/${s.id}` }, `${tulisHari(s.day)} ${jamLokal(s.openedAt)}${s.place ? ' · ' + s.place : ''}`),
    h('strong', { class: s.counted === s.expected ? 'ok' : 'bad' }, selisih(s.counted - s.expected)))))) : null;
  if (!open) return [pageHead('Laci'), await formBuka(), daftar];

  const s = open.sesi;
  const lalu = riwayat[0];
  return [
    pageHead('Laci terbuka'),
    hint(`${s.place ? s.place + ' · ' : ''}${s.person ? s.person + ' · ' : ''}dibuka ${tulisWaktu(s.openedAt)}`),
    lalu?.note ? h('p', { class: 'note' }, `Pesan serah terima: ${lalu.note}`) : null,
    rincian(open.parts, open.expected),
    actions(button('Uang masuk / keluar lain', dialogKas), link('Catat belanja atau biaya', '#/keluar')),
    lacak(open.isi),
    formTutup(open),
    daftar,
  ];
}

async function formBuka() {
  const { loose } = await app.repo.status();
  const awal = moneyInput(null);
  const tempat = textInput('', { maxlength: '40', placeholder: 'Gerobak 2' });
  const orang = textInput('', { maxlength: '40' });
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  return guardForm(async (form) => {
    pesan.textContent = '';
    try {
      await simpan(async () => {
        const pilih = radioValue(form, 'lepas');
        await app.repo.bukaLaci({ opening: uangDari(awal, 'Uang awal'), place: tempat.value, person: orang.value, tambahkan: pilih ? pilih === 'ya' : undefined, lihat: loose.total });
      });
      toast('Laci dibuka.');
      await hooks.render();
    } catch (err) { pesan.textContent = err.pesan || err.message; }
  },
  h('h2', {}, 'Buka laci'),
  field('Uang awal di laci (Rp)', awal, 'Hitung uang modal kembalian yang ada sekarang.'),
  field('Tempat atau gerobak (boleh kosong)', tempat),
  field('Yang jaga (boleh kosong)', orang),
  loose.count ? [
    h('p', { class: 'note' }, `Saat laci tertutup ada ${loose.count} catatan tunai, jumlah bersihnya ${rupiah(loose.total)}. Uang itu bagaimana?`),
    radios('Tunai sebelum laci dibuka', 'lepas', [['ya', 'Tambahkan', '(uangnya ada di laci dan BELUM kuhitung di uang awal)'], ['tidak', 'Jangan tambahkan', '(sudah termasuk uang awal, atau sudah diambil)']], ''),
  ] : null,
  pesan, h('button', { type: 'submit', class: 'btn btn--primary btn--block' }, 'Buka laci'));
}

function dialogKas() {
  const jml = moneyInput(null);
  const alasan = textInput('', { maxlength: '120' });
  formDialog('Uang masuk / keluar lain', [
    radios('Arah', 'arah', [['keluar', 'Keluar', '(mis. diambil pemilik, setor bank)'], ['masuk', 'Masuk', '(mis. tambah uang kembalian)']], 'keluar'),
    field('Jumlah (Rp)', jml), field('Alasan', alasan),
    hint('Belanja bahan dan biaya jangan di sini. Catat di halaman Belanja.'),
  ], 'Simpan', (form) => simpan(async () => {
    await app.repo.tambahKas({ dir: radioValue(form, 'arah'), amount: uangDari(jml, 'Jumlah'), reason: alasan.value });
    toast('Tersimpan.');
    await hooks.render();
  }));
}

function formTutup(open) {
  const hitung = moneyInput(null);
  const catatan = textInput('', { maxlength: '400' });
  const hasil = h('p', { class: 'change', 'aria-live': 'polite' });
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  const lembar = PECAHAN.map((p) => textInput('', { inputmode: 'numeric', maxlength: '5', 'data-pecahan': String(p) }));
  const cek = () => {
    const n = bacaRupiah(hitung.value);
    hasil.textContent = n === null ? '' : selisih(n - open.expected);
    hasil.classList.toggle('change--bad', n !== null && n !== open.expected);
  };
  hitung.addEventListener('input', cek);
  const jumlahkan = () => {
    const salah = lembar.findIndex((el) => !/^\d*$/.test(el.value.trim()));
    pesan.textContent = salah < 0 ? '' : `Jumlah lembar ${angka(PECAHAN[salah])} belum benar. Isi angka saja, tanpa titik.`;
    hitung.value = salah < 0 ? angka(lembar.reduce((a, el, i) => a + PECAHAN[i] * Number(el.value), 0)) : '';
    cek();
  };
  lembar.forEach((el) => el.addEventListener('input', jumlahkan));
  return guardForm(async () => {
    pesan.textContent = '';
    try {
      const done = await simpan(() => app.repo.tutupLaci(open.sesi.id, { counted: uangDari(hitung, 'Uang hasil hitung'), lihat: open.expected, note: catatan.value }));
      toast('Laci ditutup.');
      location.hash = `#/laci/${done.id}`;
    } catch (err) { pesan.textContent = err.pesan || err.message; }
  },
  h('h2', {}, 'Tutup laci'),
  h('details', {}, h('summary', {}, 'Hitung per pecahan'), h('div', { class: 'pecahan' }, lembar.map((el, i) => field(`${angka(PECAHAN[i])} x`, el)))),
  field('Uang di laci setelah dihitung (Rp)', hitung), hasil,
  field('Pesan serah terima (boleh kosong)', catatan),
  pesan, h('button', { type: 'submit', class: 'btn btn--primary btn--block' }, 'Tutup laci'));
}

// ---------- pengeluaran ----------
let tanggalKeluar = '';

export async function viewKeluar() {
  const hari = await app.repo.hariIni();
  const lihat = tanggalKeluar || hari;
  const { rows, batal } = await app.repo.keluarHari(lihat);
  const jml = moneyInput(null);
  const kategori = textInput('', { maxlength: '40', list: 'kat-keluar' });
  const catatan = textInput('', { maxlength: '120' });
  const dariLaci = check('Dibayar pakai uang laci', true);
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  const { method } = await app.repo.pengaturan();
  const form = guardForm(async (f) => {
    pesan.textContent = '';
    try {
      await simpan(async () => {
        const kind = radioValue(f, 'jenis');
        if (!kind) throw new Error('Pilih dulu: Belanja bahan atau Biaya.');
        await app.repo.tambahKeluar({ kind, amount: uangDari(jml, 'Jumlah'), cat: kategori.value, note: catatan.value, drawer: dariLaci.querySelector('input').checked });
      });
      tanggalKeluar = '';
      toast('Pengeluaran tersimpan.');
      await hooks.render();
    } catch (err) { pesan.textContent = err.pesan || err.message; }
  },
  radios('Jenis', 'jenis', [
    ['bahan', 'Belanja bahan', method === 'kas' ? '(beras, teh, gula. Dengan cara kas, ini mengurangi laba.)' : '(beras, teh, gula. Uang berkurang, laba tidak, karena sudah dihitung lewat modal per porsi.)'],
    ['biaya', 'Biaya', '(gas, sewa, upah. Mengurangi laba.)'],
  ], ''),
  field('Jumlah (Rp)', jml),
  field('Kategori (boleh kosong)', kategori),
  h('datalist', { id: 'kat-keluar' }, ['Sayur dan bumbu', 'Gas', 'Es batu', 'Plastik dan bungkus', 'Sewa', 'Upah', 'Listrik', 'Parkir'].map((x) => h('option', { value: x }))),
  field('Catatan (boleh kosong)', catatan),
  dariLaci, pesan, h('button', { type: 'submit', class: 'btn btn--primary btn--block' }, 'Simpan pengeluaran'));
  const pilih = textInput(lihat, { type: 'date', max: hari });
  pilih.addEventListener('change', () => { if (hariSah(pilih.value)) { tanggalKeluar = pilih.value === hari ? '' : pilih.value; hooks.render(); } });
  const list = h('ul', { class: 'list' }, rows.map((e) => h('li', {},
    h('span', { class: batal.has(e.id) ? 'struck' : '' }, `${jamLokal(e.at)} ${e.kind === 'bahan' ? 'Belanja bahan' : 'Biaya'}${e.cat ? ' · ' + e.cat : ''}${e.note ? ' · ' + e.note : ''}${e.drawer ? '' : ' · bukan dari laci'}`),
    h('strong', { class: batal.has(e.id) ? 'struck' : '' }, rupiah(e.amount)),
    batal.has(e.id) ? h('span', { class: 'tag' }, 'batal') : button('Batalkan', () => mintaBatal('keluar', e.id, () => hooks.render()), 'btn--small', { 'aria-label': `Batalkan ${e.cat || e.kind} ${rupiah(e.amount)}` }))));
  return [
    pageHead('Pengeluaran'),
    form,
    section(lihat === hari ? 'Hari ini' : tulisHari(lihat), field('Lihat tanggal', pilih), rows.length ? list : hint('Belum ada pengeluaran di tanggal ini.')),
  ];
}
