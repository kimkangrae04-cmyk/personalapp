import { useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import SpecsEditor from '@/components/SpecsEditor';
import { usePartSpecs } from '@/lib/part-spec-store';
import { cleanSpecs, displaySpecs, formatSpec } from '@/lib/part-specs';
import { formItemKey } from '@/lib/item-links';

/**
 * 매입 품목 하나의 스펙(방향·발전기 정격 등). 평소에는 접혀 있다.
 * 이미 있는 부품이면 저장된 스펙에서 시작하고, 고치면 매입을 저장할 때 부품 스펙도 바뀐다.
 * item.specs 가 없으면(손대지 않음) 저장하지 않는다.
 */
export default function ItemSpecsEditor({ item, onChange }) {
  const [open, setOpen] = useState(false);
  const all = usePartSpecs();
  const key = formItemKey(item);
  const stored = key ? all.get(key)?.specs || [] : [];
  const value = item.specs ?? stored;
  const shown = cleanSpecs(value);
  return <div className="col-span-2 md:col-span-8">
    <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] font-medium text-[#5C6672] hover:text-[#13406E]">
      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}<SlidersHorizontal className="h-3.5 w-3.5" />스펙 (방향 · 발전기 정격 등)
      {shown.length > 0 && <span className="rounded-full bg-[#13406E] px-1.5 text-[11px] text-white">{shown.length}</span>}
      {item.specs !== undefined && <span className="text-[11px] font-normal text-[#A5620C]">· 저장할 때 부품 스펙에 반영</span>}
    </button>
    {!open && shown.length > 0 && <span className="ml-1 text-[12px] text-[#8A93A0]">{displaySpecs(shown).map((s) => s.label + ' ' + formatSpec(s)).join(' · ')}</span>}
    {open && <div className="mt-1.5 rounded-lg border border-[#E6E8EC] bg-white p-2.5">
      {!key && <p className="mb-2 text-[12px] text-amber-800">품번이나 제품명을 먼저 입력해 주세요.</p>}
      {stored.length > 0 && item.specs === undefined && <p className="mb-2 text-[11.5px] text-[#8A93A0]">이 부품에 저장된 스펙입니다. 고치면 매입을 저장할 때 함께 바뀝니다.</p>}
      <SpecsEditor value={value} onChange={(list) => onChange(list)} disabled={!key} />
    </div>}
  </div>;
}
