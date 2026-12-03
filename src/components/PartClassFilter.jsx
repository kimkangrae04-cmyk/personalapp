import { X } from 'lucide-react';
import { facetKey } from '@/lib/part-facets';

const chip = (on) =>
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] transition ' +
  (on ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E] hover:text-[#13406E]');
const Count = ({ n, on }) => <span className={on ? 'text-white/75' : 'text-[#98A1AC]'}>{n}</span>;

/** 부품 분류의 이름 키: 종류 · 부위 목록 (part.class_type, part.class_systems) */
export const partTypeKey = (part) => facetKey(part.class_type);
export const partSystemKeys = (part) => (part.class_systems || []).map(facetKey);

/**
 * 패싯 검색: 부품 종류 칩 → 고르면 아래에 장착 부위 칩(개수 포함).
 * value: { type: 이름키|'none'|'', system: 이름키|'none'|'' }, counts: facetCounts 결과(이름키 기준)
 */
export default function PartClassFilter({ facets, counts, value, onChange }) {
  const types = facets.filter((f) => f.kind === 'type' && (counts.types.get(facetKey(f.name)) || facetKey(f.name) === value.type));
  const systems = facets.filter((f) => f.kind === 'system' && (counts.systems.get(facetKey(f.name)) || facetKey(f.name) === value.system));
  const noneType = counts.types.get('none') || 0, noneSystem = counts.systems.get('none') || 0;
  if (!types.length && !value.type) return null;
  return <div className="space-y-2 rounded-2xl border bg-white p-3">
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[12px] font-semibold text-[#5C6672]">부품 종류</span>
      {types.map((f) => { const k = facetKey(f.name), on = value.type === k; return <button key={f.id} type="button" aria-pressed={on} className={chip(on)} onClick={() => onChange({ type: on ? '' : k, system: '' })}>{f.name}<Count n={counts.types.get(k) || 0} on={on} /></button>; })}
      {noneType > 0 && <button type="button" aria-pressed={value.type === 'none'} className={chip(value.type === 'none')} onClick={() => onChange({ type: value.type === 'none' ? '' : 'none', system: '' })}>미분류<Count n={noneType} on={value.type === 'none'} /></button>}
      {(value.type || value.system) && <button type="button" onClick={() => onChange({ type: '', system: '' })} className="inline-flex items-center gap-0.5 px-1.5 text-[12px] text-[#6B7684] underline"><X className="h-3 w-3" />분류 해제</button>}
    </div>
    {value.type && value.type !== 'none' && <div className="flex flex-wrap items-center gap-1.5 border-l-2 border-[#C9D6E5] pl-3">
      <span className="mr-1 text-[12px] font-semibold text-[#5C6672]">장착 부위</span>
      {systems.map((f) => { const k = facetKey(f.name), on = value.system === k; return <button key={f.id} type="button" aria-pressed={on} className={chip(on)} onClick={() => onChange({ ...value, system: on ? '' : k })}>{f.name}<Count n={counts.systems.get(k) || 0} on={on} /></button>; })}
      {noneSystem > 0 && <button type="button" aria-pressed={value.system === 'none'} className={chip(value.system === 'none')} onClick={() => onChange({ ...value, system: value.system === 'none' ? '' : 'none' })}>부위 미지정<Count n={noneSystem} on={value.system === 'none'} /></button>}
      {!systems.length && !noneSystem && <span className="text-[12px] text-[#8A93A0]">장착 부위가 지정된 부품이 없습니다.</span>}
    </div>}
  </div>;
}

export function matchesClass(part, value) {
  const t = partTypeKey(part), s = partSystemKeys(part);
  if (value.type === 'none' ? !!t : value.type && t !== value.type) return false;
  if (value.system === 'none' ? s.length > 0 : value.system && !s.includes(value.system)) return false;
  return true;
}
