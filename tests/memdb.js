// Tiruan penyimpanan di memori, dengan antarmuka yang sama dengan js/db.js.
// Bisa disuruh gagal pada penulisan ke-n untuk menguji pembatalan transaksi.
import { INDEKS } from '../js/db.js';
import { STORES } from '../js/schema.js';

const banding = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function memDb() {
  const data = new Map([...STORES, 'kv'].map((s) => [s, new Map()]));
  let antre = Promise.resolve();
  const db = {
    data,
    writes: 0,
    failAt: 0, // gagal pada penulisan ke-n sesudah arm(n)
    failCommit: false,
    arm(n) { db.writes = 0; db.failAt = n; },
    snapshot: () => JSON.stringify([...data].map(([s, m]) => [s, [...m].sort((a, b) => banding(a[0], b[0]))])),
    close() {},
    tx(mode, fn) {
      const jalan = async () => {
        const undo = [];
        const key = (s, v) => (s === 'kv' ? v.k : v.id);
        const tulis = (s, k, v) => {
          if (mode !== 'readwrite') throw new Error('readonly');
          db.writes += 1;
          if (db.writes === db.failAt) throw new Error('QuotaExceededError (tiruan)');
          const m = data.get(s);
          undo.push([m, k, m.get(k), m.has(k)]);
          if (v === undefined) m.delete(k); else m.set(k, structuredClone(v));
        };
        const urutIndeks = (s, index) => [...data.get(s).values()].filter((r) => r[index] !== undefined).sort((a, b) => banding(a[index], b[index]) || banding(a.id, b.id));
        const api = {
          get: async (s, k) => structuredClone(data.get(s).get(k)),
          add: async (s, v) => {
            if (data.get(s).has(key(s, v))) throw new Error('ConstraintError: kunci kembar');
            for (const [idx, unik] of Object.entries(INDEKS[s] || {})) {
              if (unik && [...data.get(s).values()].some((r) => r[idx] === v[idx])) throw new Error('ConstraintError: indeks kembar');
            }
            tulis(s, key(s, v), v);
          },
          put: async (s, v) => tulis(s, key(s, v), v),
          del: async (s, k) => tulis(s, k, undefined),
          clear: async (s) => { for (const k of [...data.get(s).keys()]) tulis(s, k, undefined); },
          all: async (s, index, lo, hi) => structuredClone(index
            ? urutIndeks(s, index).filter((r) => lo === undefined || (r[index] >= lo && r[index] <= hi))
            : [...data.get(s).values()].sort((a, b) => banding(key(s, a), key(s, b)))),
          last: async (s, index) => structuredClone(urutIndeks(s, index).at(-1)),
        };
        try {
          const out = await fn(api);
          if (mode === 'readwrite' && db.failCommit) throw new Error('AbortError (tiruan)');
          return out;
        } catch (err) {
          for (const [m, k, v, ada] of undo.reverse()) { if (ada) m.set(k, v); else m.delete(k); }
          throw err;
        }
      };
      const hasil = antre.then(jalan);
      antre = hasil.catch(() => {});
      return hasil;
    },
  };
  return db;
}
