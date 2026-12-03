import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 카트 프리셋(CartPreset): 주기적으로 점검할 부품 묶음을 이름 붙여 저장해 두고, 카트로 불러온다.
// 카트에 담은 순서 그대로 저장한다. 불러온 프리셋 이름은 이 PC에 기억해 두고 양식 파일 이름에 붙인다.
export const CART_PRESETS_QUERY = ['cart-presets'];
const ACTIVE_KEY = 'tm-cart-preset';
const EMPTY = [];

export async function loadCartPresets() {
  const rows = await loadAll('CartPreset');
  return rows.map((r) => ({ id: r.id, name: r.name || '이름 없음', items: Array.isArray(r.items) ? r.items : [], updated_at: r.updated_at || r.updated_date || '' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export function useCartPresets() {
  const query = useQuery({ queryKey: CART_PRESETS_QUERY, queryFn: loadCartPresets, staleTime: 60_000 });
  return { presets: query.data || EMPTY, isLoading: query.isLoading, error: query.error };
}

const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);

/** 카트 품목 → 프리셋 품목(단가는 저장하지 않는다: 불러올 때 최근 매입 단가를 다시 쓴다) */
const toPresetItems = (cart) => cart.map((it) => ({ part_key: it.key, part_no: it.part_no || '', manufacturer: it.manufacturer || '', product_name: it.product_name || '',
  oem_part_no: it.oem_part_no || '', quantity: Number(it.quantity) || 0, memo: it.memo || '' }));

/** 저장(id가 있으면 그 프리셋을 덮어쓴다). 돌려주는 값: { id, name } */
export async function saveCartPreset({ id, name, cart }) {
  const n = cleanName(name);
  if (!n) throw new Error('프리셋 이름을 입력해 주세요.');
  const data = { name: n, items: toPresetItems(cart), updated_at: new Date().toISOString() };
  const row = id ? await base44.entities.CartPreset.update(id, data) : await base44.entities.CartPreset.create(data);
  await queryClientInstance.invalidateQueries({ queryKey: CART_PRESETS_QUERY });
  return { id: row?.id || id, name: n };
}

export async function renameCartPreset(id, name) {
  const n = cleanName(name);
  if (!n) throw new Error('프리셋 이름을 입력해 주세요.');
  await base44.entities.CartPreset.update(id, { name: n, updated_at: new Date().toISOString() });
  await queryClientInstance.invalidateQueries({ queryKey: CART_PRESETS_QUERY });
  return n;
}

export async function deleteCartPreset(id) {
  await base44.entities.CartPreset.delete(id);
  await queryClientInstance.invalidateQueries({ queryKey: CART_PRESETS_QUERY });
}

/** 프리셋 품목 → 카트 품목. parts: 부품 목록(최근 단가·현재 이름을 여기서 가져온다) */
export function presetToCart(preset, parts = []) {
  const byKey = new Map(parts.map((p) => [p.key, p]));
  const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
  return (preset.items || []).map((it) => {
    const p = byKey.get(it.part_key);
    return { id: uid(), key: it.part_key, part_no: p?.part_no ?? it.part_no ?? '', manufacturer: p?.manufacturer ?? it.manufacturer ?? '', product_name: p?.product_name ?? it.product_name ?? '',
      oem_part_no: it.oem_part_no || (p?.oem_numbers || [])[0] || '', quantity: Number(it.quantity) || 1, unit_price: Number(p?.unit_price) || 0, memo: it.memo || '' };
  });
}

/** 부품 이름·제조사를 바꿔 키가 바뀌면 프리셋에 넣어 둔 부품도 따라가게 한다. keyMap: oldKey → { key, part_no?, manufacturer?, product_name? } */
export async function migratePresetParts(keyMap) {
  if (!keyMap?.size) return 0;
  const presets = await loadAll('CartPreset');
  let n = 0;
  for (const preset of presets) {
    if (!(preset.items || []).some((it) => keyMap.has(it.part_key))) continue;
    const items = preset.items.map((it) => { const to = keyMap.get(it.part_key); return to ? { ...it, part_key: to.key, ...(to.part_no !== undefined ? { part_no: to.part_no } : {}), ...(to.manufacturer !== undefined ? { manufacturer: to.manufacturer } : {}), ...(to.product_name !== undefined ? { product_name: to.product_name } : {}) } : it; });
    await base44.entities.CartPreset.update(preset.id, { items });
    n += 1;
  }
  if (n) await queryClientInstance.invalidateQueries({ queryKey: CART_PRESETS_QUERY });
  return n;
}

// ── 지금 카트에 불러온 프리셋 { id, name } (이 PC에 기억) ──
const listeners = new Set();
let active = readActive();
function readActive() {
  try { const v = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null'); return v && v.id && v.name ? v : null; } catch { return null; }
}
export function setActivePreset(next) {
  active = next && next.id ? { id: next.id, name: next.name } : null;
  try { if (active) localStorage.setItem(ACTIVE_KEY, JSON.stringify(active)); else localStorage.removeItem(ACTIVE_KEY); } catch { /* 저장 불가 환경 */ }
  listeners.forEach((fn) => fn());
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === ACTIVE_KEY) { active = readActive(); listeners.forEach((fn) => fn()); } });
export function useActivePreset() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => active, () => active);
}
