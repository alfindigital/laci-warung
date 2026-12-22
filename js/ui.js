// Pembantu DOM. Semua teks masuk lewat textContent atau text node, tidak pernah lewat HTML.
import { angka, bacaRupiah, rupiah } from './uang.js';

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids(children));
  return el;
}
const kids = (c) => c.flat(9).filter((x) => x !== null && x !== undefined && x !== false && x !== '');
export const fill = (el, ...children) => el.replaceChildren(...kids(children));

export const button = (label, onclick, cls = '', attrs = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick, ...attrs }, label);
export const link = (label, href, cls = '') => h('a', { href, class: 'btn ' + cls }, label);
export const hint = (...c) => h('p', { class: 'hint' }, ...c);
export const actions = (...c) => h('div', { class: 'actions' }, ...c);
export const pageHead = (title, ...extra) => h('div', { class: 'pagehead' }, h('h1', {}, title), ...extra);
export const section = (title, ...c) => h('section', { class: 'block' }, title ? h('h2', {}, title) : null, ...c);
export const empty = (title, ...c) => h('div', { class: 'empty' }, h('h2', {}, title), ...c);

let nomor = 0;
export function field(label, input, note) {
  input.id ||= `f${(nomor += 1)}`;
  if (note) input.setAttribute('aria-describedby', input.id + 'h');
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, note ? h('p', { class: 'hint', id: input.id + 'h' }, note) : null);
}
export const textInput = (value = '', attrs = {}) => h('input', { type: 'text', autocomplete: 'off', value, ...attrs });
export const textArea = (value = '', attrs = {}) => h('textarea', { value, ...attrs });
export const moneyInput = (value, attrs = {}) => textInput(value === null || value === undefined ? '' : angka(value), { inputmode: 'numeric', ...attrs });
export const select = (value, options, attrs = {}) => {
  const el = h('select', attrs, options.map(([v, label]) => h('option', { value: v }, label)));
  el.value = value;
  return el;
};
export function fileInput(label, accept, onfiles) {
  const input = h('input', {
    type: 'file', accept,
    onchange: () => { const files = [...input.files]; input.value = ''; if (files.length) onfiles(files); },
  });
  return field(label, input);
}
export const check = (label, checked, attrs = {}) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked, ...attrs }), h('span', {}, label));

// Pilihan bulat. Tidak ada yang tercentang kalau value kosong.
export function radios(legend, name, options, value, onchange) {
  return h('fieldset', { class: 'radios' }, h('legend', {}, legend), options.map(([v, label, note]) => h('label', { class: 'check' },
    h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange?.(v) }),
    h('span', {}, h('strong', {}, label), note ? h('span', { class: 'hint' }, ' ' + note) : null))));
}
export const radioValue = (root, name) => root.querySelector(`input[name="${name}"]:checked`)?.value;

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

export function alertDialog(title, message) {
  const dlg = document.getElementById('dlg');
  if (dlg.open) dlg.close();
  fill(dlg, h('h2', {}, title), h('p', { role: 'alert' }, message), actions(button('Mengerti', () => dlg.close(), 'btn--primary')));
  dlg.showModal();
}

// Dialog berisi form. onSubmit mengembalikan false atau melempar galat kalau dialog harus tetap terbuka.
export function formDialog(title, content, submit, onSubmit, cls = 'btn--primary') {
  const dlg = document.getElementById('dlg');
  if (dlg.open) dlg.close();
  const pesan = h('p', { class: 'field-msg', role: 'alert' });
  const form = guardForm(async () => {
    pesan.textContent = '';
    try {
      if ((await onSubmit(form)) !== false) dlg.close();
    } catch (err) {
      pesan.textContent = err.pesan || err.message;
    }
  }, h('h2', {}, title), content, pesan, actions(
    button('Batal', () => dlg.close()),
    h('button', { type: 'submit', class: 'btn ' + cls }, submit)));
  fill(dlg, form);
  dlg.showModal();
}

export const confirmDialog = (title, content, submit, onYes, cls) => formDialog(title, typeof content === 'string' ? h('p', {}, content) : content, submit, onYes, cls);

// Form yang tidak bisa terkirim dua kali: ketuk ganda atau Enter ganda diabaikan selama masih menyimpan.
export function guardForm(onSubmit, ...children) {
  let sibuk = false;
  const form = h('form', {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      if (sibuk) return;
      sibuk = true;
      try { await onSubmit(form); } finally { sibuk = false; }
    },
  }, ...children);
  return form;
}

// Baca isian uang. Kosong boleh kalau wajib = false.
export function uangDari(input, label, wajib = true) {
  if (!input.value.trim()) {
    if (!wajib) return null;
    throw new Error(`${label} harus diisi.`);
  }
  const n = bacaRupiah(input.value);
  if (n === null) throw new Error(`${label}: tulis angka saja, contoh 15000.`);
  return n;
}

export function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const download = (name, text, type) => downloadBlob(name, new Blob([text], { type }));

export const table = (caption, head, rows) => h('div', { class: 'tablewrap', tabindex: '0', role: 'region', 'aria-label': caption },
  h('table', {}, h('caption', {}, caption), h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h(i === 0 ? 'th' : 'td', i === 0 ? { scope: 'row' } : {}, c)))))));

// Daftar "keterangan ... angka"
export const angkaList = (rows) => h('dl', { class: 'sum' }, rows.filter(Boolean).map(([label, value, cls]) => h('div', { class: cls || '' },
  h('dt', {}, label), h('dd', {}, typeof value === 'number' ? rupiah(value) : value))));

// Lembar cetak: isi disiapkan di #cetak, hanya itu yang ikut tercetak.
export function printSheet(kind, ...children) {
  fill(document.getElementById('cetak'), ...children);
  document.body.dataset.cetak = kind;
  window.print();
}
export const clearSheet = () => { fill(document.getElementById('cetak')); delete document.body.dataset.cetak; };
