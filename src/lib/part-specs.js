// 부품 스펙.
// 스펙 하나: { key, label, values: [문자열] }. key 'custom' 은 사용자가 이름을 정한 스펙.

// kind: choice(하나 고르기) · multi(여러 개, free 면 직접 입력도) · text(직접 입력) · custom(이름과 값 직접 입력)
export const SPEC_TYPES = [
  { key: 'direction', label: '방향', kind: 'choice', options: ['L', 'R'] },
  { key: 'emission', label: '적용 배기 규제', kind: 'multi', options: ['상관 없음'], exclusive: '상관 없음', free: true, remember: true, placeholder: '예: Euro 6 · 입력 후 Enter' },
  { key: 'position', label: '위치', kind: 'multi', options: ['앞', '뒤', '상', '하', '안쪽', '바깥쪽'] },
  { key: 'axle', label: '적용 축', kind: 'multi', options: ['1축', '2축', '3축', '4축'], free: true, remember: true, placeholder: '직접 입력' },
  { key: 'voltage', label: '전압', kind: 'choice', options: ['12V', '24V'] },
  { key: 'alternator', label: '발전기 정격', kind: 'multi', options: [], free: true, remember: true, placeholder: '예: 28V 80A · 입력 후 Enter' },
  { key: 'thread', label: '나사 규격', kind: 'text', remember: true, placeholder: '예: M14×1.5' },
  { key: 'length', label: '길이', kind: 'text', unit: 'mm', placeholder: '숫자' },
  { key: 'outer', label: '외경', kind: 'text', unit: 'mm', placeholder: '숫자' },
  { key: 'inner', label: '내경', kind: 'text', unit: 'mm', placeholder: '숫자' },
  { key: 'thickness', label: '두께', kind: 'text', unit: 'mm', placeholder: '숫자' },
  { key: 'capacity', label: '용량', kind: 'text', remember: true, placeholder: '예: 5L' },
  { key: 'material', label: '재질', kind: 'text', remember: true, placeholder: '예: 스틸, 고무' },
  { key: 'color', label: '색상', kind: 'text', remember: true, placeholder: '예: 검정' },
  { key: 'custom', label: '직접 입력', kind: 'custom', placeholder: '값 (없어도 됨)' },
];
export const specType = (key) => SPEC_TYPES.find((t) => t.key === key) || SPEC_TYPES[SPEC_TYPES.length - 1];

const clean = (v) => String(v ?? '').trim();

/** 저장 전 정리: 빈 값 빼기, 같은 스펙(직접 입력은 같은 이름) 하나로, 값 중복 빼기.
 *  직접 이름을 정한 스펙은 값 없이 이름만 있어도 남긴다(예: '방수형'). */
export function cleanSpecs(list) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const key = clean(raw?.key) || 'custom';
    const type = specType(key);
    const label = (key === 'custom' ? clean(raw?.label) : type.label).slice(0, 40);
    if (!label) continue;
    const vals = [], have = new Set();
    for (const v of Array.isArray(raw?.values) ? raw.values : [raw?.values]) {
      const s = clean(v).slice(0, 80), k = s.toLowerCase();
      if (!s || have.has(k)) continue;
      have.add(k); vals.push(s);
    }
    const values = type.kind === 'choice' || type.kind === 'text' || type.kind === 'custom' ? vals.slice(0, 1)
      : type.exclusive && vals.includes(type.exclusive) ? [type.exclusive] : vals.slice(0, 20);
    if (!values.length && key !== 'custom') continue;
    const id = key === 'custom' ? 'custom:' + label.toLowerCase() : key;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ key, label, values });
  }
  return out.slice(0, 40);
}

export function formatSpec(spec) {
  const unit = spec.unit || specType(spec.key).unit;
  return (spec.values || []).join(', ') + (unit && spec.values?.length ? ' ' + unit : '');
}

// 치수: 내경·외경·두께 중 두 개 이상 있으면 보여 줄 때 한 칸으로 합친다(저장은 따로)
const DIM_KEYS = ['inner', 'outer', 'thickness'];
/** 보여 주기용 스펙 목록: 치수 둘 이상이면 { key:'dims', label:'내경×외경×두께', values:['85 × 150 × 20'] } 하나로(첫 치수 자리에) */
export function displaySpecs(list) {
  const specs = Array.isArray(list) ? list : [];
  const dims = DIM_KEYS.map((k) => specs.find((s) => s.key === k && s.values?.length)).filter(Boolean);
  if (dims.length < 2) return specs;
  const merged = { key: 'dims', label: dims.map((s) => s.label).join('×'), values: [dims.map((s) => s.values[0]).join(' × ')], unit: 'mm', parts: dims };
  const out = [];
  let placed = false;
  for (const s of specs) {
    if (dims.includes(s)) { if (!placed) { out.push(merged); placed = true; } continue; }
    out.push(s);
  }
  return out;
}

/** 비교용 문자열(바뀌었는지 볼 때) */
export const specsKey = (list) => JSON.stringify(cleanSpecs(list));

/**
 * 지금까지 저장된 스펙에서 종류별로 쓴 값 모으기(자동완성 미리보기용). 많이 쓴 값 먼저.
 * lists: [스펙 목록, ...]  반환: { [key]: [값] } (직접 이름 정한 스펙은 'custom:이름' 키)
 */
export function specHistory(lists) {
  const count = new Map();
  for (const list of lists || []) for (const s of cleanSpecs(list)) {
    const type = specType(s.key);
    if (!type.remember && s.key !== 'custom') continue;
    const k = s.key === 'custom' ? 'custom:' + s.label.toLowerCase() : s.key;
    if (!count.has(k)) count.set(k, new Map());
    const m = count.get(k);
    for (const v of s.values) { const id = v.toLowerCase(); const prev = m.get(id); m.set(id, { v: prev?.v || v, n: (prev?.n || 0) + 1 }); }
  }
  const out = {};
  for (const [k, m] of count) out[k] = [...m.values()].sort((a, b) => b.n - a.n || a.v.localeCompare(b.v, 'ko')).map((x) => x.v).slice(0, 30);
  return out;
}
