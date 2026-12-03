import { useSyncExternalStore } from 'react';

// 카트: 매입·견적 전에 부품을 담아 두는 곳. 이 PC에 저장한다.
const KEY = 'tm-cart';
const listeners = new Set();
let items = read();

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function write(next) {
  items = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* 저장 불가 환경 */ }
  listeners.forEach((fn) => fn());
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { items = read(); listeners.forEach((fn) => fn()); } });

const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));

export function useCart() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => items, () => items);
}

/** 부품 담기(같은 부품이면 수량만 늘린다). part: 부품 목록의 부품 */
export function addToCart(parts) {
  const next = [...items];
  for (const part of Array.isArray(parts) ? parts : [parts]) {
    const found = next.find((it) => it.key === part.key);
    if (found) { found.quantity = (Number(found.quantity) || 0) + 1; continue; }
    next.push({ id: uid(), key: part.key, part_no: part.part_no || '', manufacturer: part.manufacturer || '', product_name: part.product_name || '',
      oem_part_no: part.oem_part_no || (part.oem_numbers || [])[0] || '', quantity: 1, unit_price: Number(part.unit_price) || 0, memo: '' });
  }
  write(next.map((it) => ({ ...it })));
}
export const updateCartItem = (id, patch) => write(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
export const removeCartItems = (ids) => { const set = new Set(ids); write(items.filter((it) => !set.has(it.id))); };
export const clearCart = () => write([]);
/** 카트를 통째로 바꾼다(프리셋 불러오기) */
export const replaceCart = (next) => write((next || []).map((it) => ({ ...it })));
export const moveCartItem = (id, delta) => {
  const i = items.findIndex((it) => it.id === id), j = i + delta;
  if (i < 0 || j < 0 || j >= items.length) return;
  const next = [...items]; [next[i], next[j]] = [next[j], next[i]]; write(next);
};
