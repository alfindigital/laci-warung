// Tanggal usaha disimpan sebagai teks YYYY-MM-DD saat catatan dibuat, lalu tidak pernah dihitung ulang.
export const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dua = (n) => String(n).padStart(2, '0');

// Tanggal dan jam menurut HP.
export function hariLokal(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
}
export function jamLokal(ms) {
  const d = new Date(ms);
  return `${dua(d.getHours())}:${dua(d.getMinutes())}`;
}

export function geserHari(hari, n) {
  const d = new Date(hari + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function hariSah(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '2000' || s > '2101') return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const jamSah = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

// Sebelum "ganti hari jam", catatan masih masuk tanggal kemarin.
export function hariUsaha(ms, ganti = '00:00') {
  const hari = hariLokal(ms);
  return jamLokal(ms) < ganti ? geserHari(hari, -1) : hari;
}

export function tulisHari(hari) {
  if (!hariSah(hari)) return '';
  const [y, m, d] = hari.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
export const tulisWaktu = (ms) => `${tulisHari(hariLokal(ms))} ${jamLokal(ms)}`;
