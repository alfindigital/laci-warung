// Uang selalu Rupiah bulat (bilangan bulat aman). Tidak pernah pecahan.
export const MAKS = 999999999; // batas satu isian
export const MAKS_JUMLAH = 999999999999999; // batas hasil jumlahan

export const uangSah = (n, lo = 0, hi = MAKS) => Number.isSafeInteger(n) && n >= lo && n <= hi;

const kelompok = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const angka = (n) => (n < 0 ? '-' : '') + kelompok(Math.abs(n));
export const rupiah = (n) => (n < 0 ? '-Rp ' : 'Rp ') + kelompok(Math.abs(n));

// "15.000", "Rp 15000", "15000" -> 15000. Kosong atau tidak jelas -> null.
export function bacaRupiah(teks) {
  let s = String(teks ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/,(00?|-)$/, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n <= MAKS ? n : null;
}

// "0812-0000-0001" -> "6281200000001". Tidak masuk akal -> "".
export function nomorWa(teks) {
  const s = String(teks ?? '').replace(/[\s\-.()]/g, '');
  if (!/^\+?\d+$/.test(s)) return '';
  const luar = s.startsWith('+'); // sudah pakai kode negara, jangan ditebak
  let d = s.replace(/^\+/, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8') && !luar) d = '62' + d;
  if (d.startsWith('620')) d = '62' + d.slice(3);
  return d.length >= 9 && d.length <= 15 ? d : '';
}

// Emoji yang terpotong separuh membuat encodeURIComponent gagal, jadi separuhnya dibuang dulu.
export const utuh = (s) => String(s).replace(/[\uD800-\uDFFF]/gu, '');
export const linkWa = (nomor, teks) => `https://wa.me/${nomorWa(nomor)}?text=${encodeURIComponent(utuh(teks))}`;
