// 부품 적용 차량: 차량 모델 · 마력 · 적용 배기 규제.
// 한 부품에 여러 줄을 둘 수 있다. 한 줄 = 함께 맞는 조합: { models: ['TGX'], powers: ['480','500'], emissions: ['유로 6'] }
// 셋 중 하나만, 둘만, 셋 다 적어도 된다. 비워 둔 칸은 '정하지 않음'이다.
// (정리 규칙은 electron/inbox.cjs 의 cleanFitments 와 같아야 한다 — test/fitment.test.mjs 가 확인한다)
export const FIT_FIELDS = [
  { key: 'models', label: '차량 모델', short: '모델', options: ['TGX', 'TGS', 'TGM', 'TGL', 'TGA'], placeholder: '직접 입력 후 Enter' },
  { key: 'powers', label: '마력', short: '마력', options: ['400', '440', '480', '500', '540'], placeholder: '숫자 입력 후 Enter', numeric: true },
  { key: 'emissions', label: '적용 배기 규제', short: '배기 규제', options: ['유로 4', '유로 5', '유로 6', '상관 없음'], placeholder: '직접 입력 후 Enter' },
];
export const ANY_EMISSION = '상관 없음';

/** 값 하나를 같은 모양으로: 480마력·480hp → 480, euro6·EURO 6 → 유로 6, 영문 모델은 대문자 */
export function cleanFitValue(field, raw) {
  let v = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!v) return '';
  if (field === 'powers') { const m = v.replace(/,/g, '').match(/^(\d{2,4})\s*(마력|hp|ps)?$/i); return m ? String(Number(m[1])) : ''; }
  if (field === 'emissions') {
    const m = v.match(/^(?:euro|유로)\s*[-.]?\s*(\d)\s*(.*)$/i) || v.match(/^(\d)()$/);
    if (m) return '유로 ' + m[1] + (m[2] ? ' ' + m[2].toUpperCase() : '');
    return /^상관\s*없음$/.test(v) ? ANY_EMISSION : v;
  }
  return /^[\x20-\x7e]+$/.test(v) ? v.toUpperCase() : v;
}

function cleanList(field, list) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(list) ? list : list == null ? [] : [list]) {
    const v = cleanFitValue(field, raw), k = v.toLowerCase();
    if (!v || seen.has(k)) continue;
    seen.add(k); out.push(v);
  }
  if (field === 'emissions' && out.includes(ANY_EMISSION)) return [ANY_EMISSION];
  if (field === 'powers') out.sort((a, b) => Number(a) - Number(b));
  return out.slice(0, 20);
}

/** 한 줄이 같은지 비교할 때 쓰는 글자 (순서 무시) */
export const fitKey = (f) => JSON.stringify(FIT_FIELDS.map(({ key }) => [...(f?.[key] || [])].map((v) => v.toLowerCase()).sort()));

/** 저장 전 정리: 값 모양 맞추기, 빈 줄·같은 줄 빼기 */
export function cleanFitments(list) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const f = Object.fromEntries(FIT_FIELDS.map(({ key }) => [key, cleanList(key, raw?.[key])]));
    if (!FIT_FIELDS.some(({ key }) => f[key].length)) continue;
    const k = fitKey(f);
    if (seen.has(k)) continue;
    seen.add(k); out.push(f);
  }
  return out.slice(0, 30);
}
export const fitmentsKey = (list) => JSON.stringify(cleanFitments(list).map(fitKey));

/** 한 줄 보기: 'TGX · 480/500마력 · 유로 6' */
export function formatFitment(f) {
  return [
    (f.models || []).join('/'),
    f.powers?.length ? f.powers.join('/') + '마력' : '',
    (f.emissions || []).includes(ANY_EMISSION) ? '배기 규제 상관 없음' : (f.emissions || []).join('/'),
  ].filter(Boolean).join(' · ');
}

/** 스펙에 따로 적어 둔 예전 '적용 배기 규제'도 거르기·찾기에는 함께 쓴다 */
export function allFitments(fitments, specs) {
  const old = (specs || []).find((s) => s.key === 'emission' && s.values?.length);
  return old ? cleanFitments([...(fitments || []), { emissions: old.values }]) : fitments || [];
}

/** 검색에 쓰는 글자들 (띄어쓰기로 여러 개를 쳐도 되게 한 줄 전체도 넣는다) */
export function fitmentWords(list) {
  const out = [];
  for (const f of list || []) {
    out.push(...(f.models || []), ...(f.powers || []).map((p) => p + '마력'), ...(f.emissions || []));
    for (const e of f.emissions || []) if (e.startsWith('유로 ')) out.push('euro ' + e.slice(3));
    out.push([...(f.models || []), ...(f.powers || []).map((p) => p + '마력'), ...(f.emissions || [])].join(' '));
  }
  return [...new Set(out)];
}

export const emptyFitFilter = () => ({ models: [], powers: [], emissions: [] });
export const fitFilterCount = (sel) => FIT_FIELDS.reduce((n, { key }) => n + (sel?.[key]?.length || 0), 0);

/**
 * 고른 차량에 맞는 부품인지. 같은 칸에서 여러 개를 고르면 그중 하나, 다른 칸끼리는 모두 맞아야 하고, 한 줄 안에서 함께 맞아야 한다.
 * 그 줄에서 비워 둔 칸은 막지 않는다(예: 'TGX'만 적은 부품은 TGX + 480 으로 찾아도 나온다). 다만 고른 것 중 하나는 실제로 적혀 있어야 한다.
 */
export function matchesFitment(list, sel) {
  const wanted = FIT_FIELDS.map(({ key }) => key).filter((k) => sel?.[k]?.length);
  if (!wanted.length) return true;
  return (list || []).some((f) => {
    let hit = false;
    for (const k of wanted) {
      const have = f[k] || [];
      if (!have.length) continue;
      if (k === 'emissions' && have.includes(ANY_EMISSION)) { hit = true; continue; }
      if (!have.some((v) => sel[k].includes(v))) return false;
      hit = true;
    }
    return hit;
  });
}

/** 거르기 칸에 보일 값과 부품 수. 다른 칸에서 고른 조건을 적용한 수를 센다. lists: 부품마다의 적용 차량 목록 */
export function fitmentCounts(lists, sel = emptyFitFilter()) {
  const all = new Map(FIT_FIELDS.map(({ key }) => [key, new Set()]));
  for (const list of lists) for (const f of list || []) for (const { key } of FIT_FIELDS) for (const v of f[key] || []) if (v !== ANY_EMISSION) all.get(key).add(v);
  const out = {};
  for (const { key } of FIT_FIELDS) {
    for (const v of sel[key] || []) all.get(key).add(v);
    out[key] = [...all.get(key)].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))
      .map((value) => ({ value, n: lists.reduce((n, list) => n + (matchesFitment(list, { ...sel, [key]: [value] }) ? 1 : 0), 0) }));
  }
  return out;
}

/** 지금까지 쓴 값(많이 쓴 순): 입력할 때 바로 고르게 */
export function fitmentHistory(lists) {
  const out = {};
  for (const { key } of FIT_FIELDS) {
    const count = new Map();
    for (const list of lists) for (const f of list || []) for (const v of f[key] || []) count.set(v, (count.get(v) || 0) + 1);
    out[key] = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko', { numeric: true })).map(([v]) => v).slice(0, 24);
  }
  return out;
}
