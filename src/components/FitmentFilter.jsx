import { useMemo } from 'react';
import { Truck, X } from 'lucide-react';
import { emptyFitFilter, FIT_FIELDS, fitFilterCount, fitmentCounts } from '@/lib/part-fitment';

const chip = (on) => 'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] tabular-nums transition ' + (on ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E] hover:text-[#13406E]');

/** 적용 차량으로 거르기: 모델 · 마력 · 배기 규제. parts 는 다른 조건으로 걸러진 부품(fitments 가 붙어 있어야 함) */
export default function FitmentFilter({ parts, value, onChange }) {
  const counts = useMemo(() => fitmentCounts(parts.map((p) => p.fitments), value), [parts, value]);
  const chosen = fitFilterCount(value);
  const fields = FIT_FIELDS.filter(({ key }) => counts[key].length);
  if (!fields.length) return null;
  const toggle = (key, v) => onChange({ ...value, [key]: value[key].includes(v) ? value[key].filter((x) => x !== v) : [...value[key], v] });
  return <div role="group" aria-label="적용 차량으로 거르기" className="space-y-2 rounded-2xl border bg-white p-3">
    <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#13406E]"><Truck className="h-3.5 w-3.5" />적용 차량
      {chosen > 0 && <button type="button" onClick={() => onChange(emptyFitFilter())} className="inline-flex items-center gap-0.5 px-1.5 font-normal text-[#6B7684] underline"><X className="h-3 w-3" />차량 조건 해제</button>}</p>
    {fields.map(({ key, short }) => <div key={key} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 w-[58px] text-[12px] font-semibold text-[#5C6672]">{short}</span>
      {counts[key].map(({ value: v, n }) => { const on = value[key].includes(v); return <button key={v} type="button" aria-pressed={on} onClick={() => toggle(key, v)} className={chip(on)}>{v}<span className={on ? 'text-white/75' : 'text-[#6B7684]'}>{n}</span></button>; })}
    </div>)}
  </div>;
}
