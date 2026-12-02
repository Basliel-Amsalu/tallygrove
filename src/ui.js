export const $ = selector => document.querySelector(selector);
export const node = (tag, className = '', content = '') => {
  const element = document.createElement(tag);
  element.className = className; element.textContent = content;
  return element;
};
export const button = (label, className, onClick) => {
  const element = node('button', className, label);
  element.type = 'button'; element.addEventListener('click', onClick); return element;
};
export const formatMoney = minor => new Intl.NumberFormat('en-ET', {minimumFractionDigits: 2, maximumFractionDigits: 2}).format(minor / 100);
export const field = (form, name) => form.elements.namedItem(name);
export const formData = form => Object.fromEntries(new FormData(form));
export function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function initializeDialogs() {
  document.querySelectorAll('[data-close]').forEach(element => element.addEventListener('click', () => element.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  }));
}
