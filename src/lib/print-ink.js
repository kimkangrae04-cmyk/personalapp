const KEY = 'purchase-ledger-ink-v1';

export const DEFAULT_COLOR_INK = true;

export function readColorInk() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return DEFAULT_COLOR_INK;
    return raw !== 'false';
  } catch {
    return DEFAULT_COLOR_INK;
  }
}

export function saveColorInk(value) {
  localStorage.setItem(KEY, value ? 'true' : 'false');
}
const UNIT_PRICE_KEY = 'purchase-ledger-show-unit-price-v1';
export function readShowUnitPrice() {
  try { return localStorage.getItem(UNIT_PRICE_KEY) !== 'false'; }
  catch { return true; }
}
export function saveShowUnitPrice(value) {
  localStorage.setItem(UNIT_PRICE_KEY, value ? 'true' : 'false');
}
