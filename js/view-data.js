// Data: toko, aturan hitung, cadangan, CSV, penyimpanan, hapus.
import { h, button, hint, actions, pageHead, section, field, fileInput, textInput, select, toast, guardForm, formDialog, confirmDialog, download, angkaList } from './ui.js';
import { app, aksi, simpan, hooks, tema, unduhCadangan, mulaiContoh } from './ctx.js';
import { bacaCadangan } from './schema.js';
import { csvJual, csvKeluar, csvUtang, namaBerkas } from './teks.js';
import { tulisWaktu } from './tanggal.js';

const MAKS_BERKAS = 120 * 1024 * 1024;

async function pulihkan(file) {
  let obj = null;
  try {
    if (file.size > MAKS_BERKAS) throw new Error('besar');
    obj = JSON.parse(await file.text());
  } catch { /* ditangani di bawah */ }
  const { data, problem } = bacaCadangan(obj);
  if (problem) { await aksi(() => { throw new Error(`${problem} Datamu tidak diubah sama sekali.`); }); return; }
  confirmDialog('Ganti SEMUA data?', [
    h('p', {}, `Cadangan ini berisi ${data.sales.length} penjualan, ${data.menu.length} menu, ${data.expenses.length} pengeluaran. Dibuat ${tulisWaktu(Number(obj.made) || 0)}.`),
    h('p', { class: 'problems-box' }, 'Semua data yang sekarang ada di HP ini akan diganti, bukan digabung.'),
    obj.rusak ? h('p', { class: 'note' }, 'Berkas ini membawa catatan rusak. Catatan rusak itu tidak ikut dipulihkan, jadi saldo utang bisa tidak pas. Cek halaman Utang sesudahnya.') : null,
    actions(button('Unduh dulu cadangan data sekarang', () => aksi(async () => { await unduhCadangan(); toast('Cadangan data sekarang diunduh.'); }))),
  ], 'Ganti semua', (form) => simpan(async () => {
    form.querySelector('.field-msg').textContent = 'Sedang memulihkan. Data besar bisa sampai satu menit. Jangan tutup aplikasi.';
    await app.repo.pulihkan(obj);
    app.aktif = '';
    toast('Data dipulihkan.');
    await hooks.render();
  }), 'btn--danger');
}

const unduhCsv = (nama, buat) => aksi(async () => {
  download(namaBerkas(nama, Date.now(), 'csv'), buat(await app.repo.dump()), 'text/csv;charset=utf-8');
  toast('CSV diunduh.');
});

export async function viewData() {
  const set = await app.repo.pengaturan();
  const status = await app.repo.status();
  const toko = textInput(set.shop, { maxlength: '60' });
  const kaki = textInput(set.footer, { maxlength: '200' });
  const jam = textInput(set.cutoff, { type: 'time' });
  const cara = select(set.method, [['modal', 'Modal per porsi (disarankan)'], ['kas', 'Cara kas']]);
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  const atur = guardForm(async () => {
    pesan.textContent = '';
    try {
      await simpan(() => app.repo.simpanPengaturan({ shop: toko.value, footer: kaki.value, cutoff: jam.value || '00:00', method: cara.value }));
      toast('Pengaturan tersimpan.');
      await hooks.render();
    } catch (err) { pesan.textContent = err.pesan || err.message; }
  },
  field('Nama warung (di struk)', toko),
  field('Kalimat penutup struk', kaki),
  field('Ganti hari jam', jam, 'Jualan lewat tengah malam? Isi 04:00, maka jam 01:00 masih masuk tanggal kemarin. Berlaku untuk catatan baru saja.'),
  field('Cara hitung laba', cara, 'Modal per porsi: omzet - modal barang terjual - biaya. Cara kas: omzet - semua belanja bahan - biaya. Pilih cara kas kalau modal per porsi tidak diisi.'),
  pesan, h('button', { type: 'submit', class: 'btn btn--primary' }, 'Simpan pengaturan'));
  const temaPilih = select(tema.get(), [['', 'Ikut HP'], ['terang', 'Terang'], ['gelap', 'Gelap']]);
  temaPilih.addEventListener('change', () => tema.set(temaPilih.value));
  return [
    pageHead('Data'),
    atur,
    field('Tema', temaPilih),
    section('Cadangan',
      status.hilang ? h('p', { class: 'note' }, `${status.hilang} catatan rusak tidak ikut saat pemulihan dulu. Saldo utang dan laci bisa tidak pas.`) : null,
      angkaList([['Jumlah struk', String(status.counter)], ['Cadangan terakhir', status.backup ? tulisWaktu(status.backup.at) : 'belum pernah']]),
      hint('Cadangan berisi semua catatan, termasuk nama pelanggan. Tidak dikunci kata sandi. Simpan di tempat aman, misalnya kirim ke dirimu sendiri.'),
      actions(button('Unduh cadangan', () => aksi(async () => { await unduhCadangan(); toast('Cadangan diunduh.'); await hooks.render(); }), 'btn--primary')),
      app.contoh ? hint('Keluar dari contoh dulu untuk memulihkan cadangan.') : fileInput('Pulihkan dari cadangan (berkas .json)', '.json,application/json', (f) => pulihkan(f[0]))),
    section('CSV untuk Excel atau Sheets', actions(
      button('Penjualan', () => unduhCsv('penjualan', csvJual)),
      button('Pengeluaran', () => unduhCsv('pengeluaran', csvKeluar)),
      button('Utang', () => unduhCsv('utang', csvUtang)))),
    section('Penyimpanan',
      h('p', { class: app.persisted ? 'note' : 'problems-box' }, app.persisted
        ? 'Browser SUDAH berjanji tidak menghapus data ini sendiri. Tetap buat cadangan: HP bisa hilang atau rusak.'
        : 'Browser BELUM berjanji menyimpan permanen. Data bisa terhapus kalau ruang HP sempit. Pasang aplikasi ke layar utama dan sering buat cadangan.'),
      app.persisted ? null : actions(button('Minta simpan permanen', () => aksi(async () => {
        app.persisted = (await navigator.storage?.persist?.()) || false;
        toast(app.persisted ? 'Diizinkan.' : 'Browser belum mengizinkan.');
        await hooks.render();
      })))),
    section('Lainnya',
      app.contoh ? null : actions(button('Coba contoh', () => aksi(async () => { await mulaiContoh(); location.hash = '#/'; }))),
      actions(button(app.contoh ? 'Hapus isi contoh' : 'Hapus semua data', () => {
        const ketik = textInput('', { autocapitalize: 'characters' });
        formDialog('Hapus semua data?', [
          h('p', { class: 'problems-box' }, 'Menu, penjualan, utang, dan laci di HP ini hilang dan tidak bisa dikembalikan tanpa berkas cadangan.'),
          actions(button('Unduh cadangan dulu', () => aksi(unduhCadangan))),
          field('Ketik HAPUS untuk melanjutkan', ketik),
        ], 'Hapus semua', () => simpan(async () => {
          if (ketik.value.trim() !== 'HAPUS') throw new Error('Ketik HAPUS (huruf besar).');
          await app.repo.hapusSemua();
          app.aktif = '';
          toast('Semua data dihapus.');
          await hooks.render();
        }), 'btn--danger');
      }, 'btn--danger'))),
  ];
}
