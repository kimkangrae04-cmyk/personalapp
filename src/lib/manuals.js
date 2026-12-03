import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll, normalizeName } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 매뉴얼: 발주 담당이 아닌 사람도 "어떤 부품이 왜, 어디에 필요한지" 알 수 있게 정리한다.
// 종류 중 '작업 종류' 매뉴얼은 작업(보링 등)마다 들어가는 부품과 필요도·이유·필요 수량·적정 재고를 적는다.
export const WORK_KIND = '작업 종류';
export const DEFAULT_KINDS = [WORK_KIND, '발주 규칙(大)', '발주 규칙(小)'];
export const KIND_HINTS = {
  [WORK_KIND]: '작업마다 어떤 부품이 왜 필요한지, 몇 개 필요하고 몇 개를 재고로 두는지',
  '발주 규칙(大)': '발주 전체에 적용되는 큰 원칙 (예: 거래처 선택 기준, 발주 주기)',
  '발주 규칙(小)': '특정 부품·상황에 적용되는 세부 규칙 (예: 이 부품은 2개 이하일 때 발주)',
};

// 색: 필수 밝은 초록 · 가능성 높음 진한 초록 · 조건적 노랑 · 불필요 빨강
// className: 선택된 배지, soft: 선택 안 된 버튼, bar: 부품 칸 왼쪽 색 띠, tint: 부품 칸 바탕
export const NECESSITY = [
  { id: 'required', label: '필수', short: '필수', hint: '이 작업을 하면 반드시 교체·사용', className: 'bg-[#22C55E] text-white', soft: 'border-[#22C55E] text-[#15803D]', bar: 'border-l-[#22C55E]', tint: 'bg-[#F0FDF4]' },
  { id: 'likely', label: '가능성 높음', short: '높음', hint: '대부분의 경우 필요', className: 'bg-[#166534] text-white', soft: 'border-[#166534] text-[#166534]', bar: 'border-l-[#166534]', tint: 'bg-[#F3F8F4]' },
  { id: 'conditional', label: '조건적', short: '조건', hint: '상태·조건에 따라 필요 (이유에 조건을 적어 주세요)', className: 'bg-[#FACC15] text-[#422006]', soft: 'border-[#EAB308] text-[#854D0E]', bar: 'border-l-[#FACC15]', tint: 'bg-[#FEFCE8]' },
  { id: 'unneeded', label: '불필요', short: '불필요', hint: '헷갈리기 쉽지만 이 작업에는 필요 없음', className: 'bg-[#DC2626] text-white', soft: 'border-[#DC2626] text-[#B91C1C]', bar: 'border-l-[#DC2626]', tint: 'bg-[#FEF2F2]' },
];
export const necessityOf = (id) => NECESSITY.find((n) => n.id === id) || NECESSITY[0];

export const MANUALS_QUERY = ['manuals'];
export const MANUAL_OPTIONS_QUERY = ['manual-options'];

const clean = (v, n = 4000) => String(v ?? '').trim().slice(0, n);

export function useManuals() {
  return useQuery({ queryKey: MANUALS_QUERY, queryFn: () => loadAll('Manual', {}, '-updated_date'), staleTime: 30_000 });
}

export function useManualOptions() {
  const q = useQuery({ queryKey: MANUAL_OPTIONS_QUERY, queryFn: () => loadAll('ManualOption', {}, 'name'), staleTime: 60_000 });
  return q.data || [];
}

/** 선택지 목록: 기본값 + 직접 입력해 저장한 것 + 매뉴얼에 이미 쓰인 것 */
export function optionNames(group, options, manuals = [], defaults = []) {
  const out = [], seen = new Set();
  const add = (name) => { const n = clean(name, 60); const k = normalizeName(n); if (n && !seen.has(k)) { seen.add(k); out.push(n); } };
  defaults.forEach(add);
  options.filter((o) => o.group === group).forEach((o) => add(o.name));
  manuals.forEach((m) => add(group === 'kind' ? m.kind : m.work_type));
  return out;
}

/** 직접 입력한 선택지를 다음에 쓰도록 저장(이미 있으면 그대로) */
export async function rememberOption(group, name, defaults = []) {
  const n = clean(name, 60);
  if (!n || defaults.some((d) => normalizeName(d) === normalizeName(n))) return;
  const list = await queryClientInstance.fetchQuery({ queryKey: MANUAL_OPTIONS_QUERY, queryFn: () => loadAll('ManualOption', {}, 'name'), staleTime: 60_000 });
  if (list.some((o) => o.group === group && normalizeName(o.name) === normalizeName(n))) return;
  await base44.entities.ManualOption.create({ group, name: n });
  await queryClientInstance.invalidateQueries({ queryKey: MANUAL_OPTIONS_QUERY });
}

export const emptyManualPart = (p) => ({ part_key: p.key, part_no: p.part_no || '', manufacturer: p.manufacturer || '', product_name: p.product_name || '', necessity: 'required', reason: '', quantity: '', safety_stock: '', photo_url: '' });

export function cleanManual(draft) {
  const kind = clean(draft.kind, 60);
  const isWork = kind === WORK_KIND;
  return {
    kind,
    title: clean(draft.title, 120),
    work_type: isWork ? clean(draft.work_type, 60) : '',
    summary: clean(draft.summary, 300),
    body: clean(draft.body, 20000),
    parts: isWork ? (draft.parts || []).filter((p) => p.part_key).map((p) => ({
      part_key: p.part_key, part_no: clean(p.part_no, 120), manufacturer: clean(p.manufacturer, 120), product_name: clean(p.product_name, 200),
      necessity: NECESSITY.some((n) => n.id === p.necessity) ? p.necessity : 'required',
      reason: clean(p.reason, 2000), quantity: clean(p.quantity, 20), safety_stock: clean(p.safety_stock, 20), photo_url: clean(p.photo_url, 1000),
    })) : [],
    updated_at: new Date().toISOString(),
  };
}

export async function saveManual(draft, id) {
  const data = cleanManual(draft);
  if (!data.kind) throw new Error('매뉴얼 종류를 골라 주세요.');
  if (data.kind === WORK_KIND && !data.work_type) throw new Error('작업 종류(예: 보링)를 골라 주세요.');
  if (data.kind !== WORK_KIND && !data.title) throw new Error('제목을 적어 주세요.');
  await rememberOption('kind', data.kind, DEFAULT_KINDS);
  if (data.work_type) await rememberOption('work_type', data.work_type);
  const saved = id ? await base44.entities.Manual.update(id, data) : await base44.entities.Manual.create(data);
  await queryClientInstance.invalidateQueries({ queryKey: MANUALS_QUERY });
  return saved;
}

/** 보기 화면에서 부품 하나의 매뉴얼 사진만 바꾼다(빈 값이면 대표 사진 사용). */
export async function setManualPartPhoto(manual, partKey, url) {
  const parts = (manual.parts || []).map((p) => (p.part_key === partKey ? { ...p, photo_url: clean(url, 1000) } : p));
  await base44.entities.Manual.update(manual.id, { parts });
  await queryClientInstance.invalidateQueries({ queryKey: MANUALS_QUERY });
}

export async function deleteManual(id) {
  await base44.entities.Manual.delete(id);
  await queryClientInstance.invalidateQueries({ queryKey: MANUALS_QUERY });
}

export const manualTitle = (m) => (m.kind === WORK_KIND ? [m.work_type, m.title].filter(Boolean).join(' · ') : m.title) || '(제목 없음)';

/** 부품 키가 바뀌었을 때(이름·제조사 수정) 매뉴얼 속 부품도 따라가게 한다. keyMap: oldKey → { key, part_no, manufacturer, product_name } */
export async function migrateManualParts(keyMap) {
  if (!keyMap?.size) return 0;
  const manuals = await loadAll('Manual');
  let n = 0;
  for (const m of manuals) {
    if (!(m.parts || []).some((p) => keyMap.has(p.part_key))) continue;
    const parts = m.parts.map((p) => { const to = keyMap.get(p.part_key); return to ? { ...p, part_key: to.key, ...(to.part_no !== undefined ? { part_no: to.part_no } : {}), ...(to.manufacturer !== undefined ? { manufacturer: to.manufacturer } : {}), ...(to.product_name !== undefined ? { product_name: to.product_name } : {}) } : p; });
    await base44.entities.Manual.update(m.id, { parts });
    n += 1;
  }
  if (n) await queryClientInstance.invalidateQueries({ queryKey: MANUALS_QUERY });
  return n;
}
