export const DEFAULT_VAT = { enabled: false, rate: 10 };
const KEY = 'purchase-ledger-vat-v1';
const listeners = new Set();
export function validateVat(value) {
  const rate = Number(value.rate);
  if (String(value.rate).trim() === '' || !Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error('세율은 0~100 사이의 숫자로 입력해 주세요.');
  return { enabled: Boolean(value.enabled), rate };
}
function read() {
  try { const value = localStorage.getItem(KEY); return value ? validateVat(JSON.parse(value)) : DEFAULT_VAT; }
  catch { return DEFAULT_VAT; }
}
let snapshot = JSON.stringify(read());
export const vatSnapshot = () => snapshot;
export const vatSubscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export function saveVat(value) {
  const next = validateVat(value);
  localStorage.setItem(KEY, JSON.stringify(next));
  snapshot = JSON.stringify(next);
  listeners.forEach(listener => listener());
}
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key === KEY || event.key === null) { snapshot = JSON.stringify(read()); listeners.forEach(listener=>listener()); }
});
export function amountWithVat(item, settings = DEFAULT_VAT) {
  const quantity = Number(item?.quantity) || 0;
  const price = Number(item?.unit_price) || 0;
  const base = quantity * price;
  return base * (settings.enabled ? 1 + settings.rate / 100 : 1);
}
export function displayLineAmount(item, settings = DEFAULT_VAT) {
  return Math.round(amountWithVat(item, settings));
}
