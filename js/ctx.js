// Keadaan aplikasi: penyimpanan yang aktif (asli atau contoh), pesanan yang sedang dibuka, tema.
import { openDb, deleteDb } from './db.js';
import { createRepo } from './repo.js';
import { isiContoh } from './sample.js';
import { Ditolak } from './core.js';
import { alertDialog, download } from './ui.js';
import { namaBerkas } from './teks.js';

export const DB_ASLI = 'laciwarung';
export const DB_CONTOH = 'laciwarung-contoh';
const MODE = 'laciwarung:mode';
const AKTIF = 'laciwarung:pesanan';
const TEMA = 'laciwarung:tema';

const ambil = (box, k) => { try { return box().getItem(k); } catch { return null; } };
const taruh = (box, k, v) => { try { if (v) box().setItem(k, v); else box().removeItem(k); } catch { /* bukan data penting */ } };
const lokal = () => localStorage;
const sesiTab = () => sessionStorage;

export const hooks = { render() {}, banners() {}, lain() {} };
const channel = 'BroadcastChannel' in self ? new BroadcastChannel('laciwarung') : null;

export const app = {
  db: null,
  repo: null,
  contoh: false,
  persisted: null,
  get aktif() { return ambil(sesiTab, AKTIF + (app.contoh ? ':contoh' : '')) || ''; },
  set aktif(id) { taruh(sesiTab, AKTIF + (app.contoh ? ':contoh' : ''), id); },
};

export async function buka() {
  app.contoh = ambil(lokal, MODE) === 'contoh';
  const nama = app.contoh ? DB_CONTOH : DB_ASLI;
  app.db?.close();
  app.db = await openDb(nama);
  app.repo = createRepo({ db: app.db, onChange: () => channel?.postMessage({ db: nama }) });
}

channel?.addEventListener('message', (e) => {
  if (e.data?.mode) hooks.lain('mode');
  else if (e.data?.db === (app.contoh ? DB_CONTOH : DB_ASLI)) hooks.lain('data');
});

export async function mulaiContoh() {
  const db = await openDb(DB_CONTOH);
  try { await isiContoh(db, Date.now()); } finally { db.close(); }
  taruh(lokal, MODE, 'contoh');
  taruh(sesiTab, AKTIF + ':contoh', '');
  await buka();
  channel?.postMessage({ mode: true });
}

export async function tutupContoh() {
  taruh(lokal, MODE, '');
  taruh(sesiTab, AKTIF + ':contoh', '');
  await buka();
  channel?.postMessage({ mode: true });
  await deleteDb(DB_CONTOH);
}

export const GAGAL_SIMPAN = 'GAGAL DISIMPAN. Penyimpanan HP mungkin penuh atau diblokir. Catatan terakhir TIDAK masuk. Pesanan yang belum dibayar tetap ada. Kosongkan ruang HP, unduh cadangan, lalu coba lagi.';

export function jelaskan(err) {
  if (err instanceof Ditolak || err?.constructor === Error) return err.message;
  console.warn(err);
  return GAGAL_SIMPAN;
}

// Jalankan satu aksi. Gagal selalu diberitahukan dengan jelas, tidak pernah diam.
export async function aksi(fn) {
  try {
    return await fn();
  } catch (err) {
    const pesan = jelaskan(err);
    alertDialog(pesan === GAGAL_SIMPAN ? 'Belum tersimpan' : 'Belum bisa', pesan);
    return undefined;
  }
}
// untuk formDialog: ubah galat penyimpanan jadi kalimat yang jelas
export async function simpan(fn) {
  try { return await fn(); } catch (err) { err.pesan = jelaskan(err); throw err; }
}

export async function unduhCadangan() {
  const file = await app.repo.cadangan();
  download(namaBerkas('cadangan', Date.now(), 'json'), JSON.stringify(file), 'application/json');
  if (!app.contoh) await app.repo.tandaiCadangan(file.data.kv.counter || 0);
}

export const tema = {
  get: () => ambil(lokal, TEMA) || '',
  set(v) { taruh(lokal, TEMA, v); this.apply(); },
  apply() {
    const v = this.get();
    if (v === 'terang' || v === 'gelap') document.documentElement.dataset.theme = v;
    else delete document.documentElement.dataset.theme;
  },
};
