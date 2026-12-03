import { useState } from 'react';
import { ChevronDown, ChevronRight, Tags } from 'lucide-react';
import PartClassEditor from '@/components/PartClassEditor';
import { formItemKey } from '@/lib/item-links';
import { classValue, useFacetList, usePartClasses } from '@/lib/part-class';

/**
 * 매입 입력·수정에서 품목의 부품 분류(부품 종류 · 장착 부위). 평소에는 접혀 있고 누르면 펼쳐진다.
 * 분류는 부품(품번+제조사)에 붙으므로, 펼친 칸의 '분류 저장'을 누르면 바로 저장된다.
 */
export default function ItemClassEditor({ item }) {
  const [open, setOpen] = useState(false);
  const facets = useFacetList();
  const classes = usePartClasses();
  const key = formItemKey(item);
  const current = key ? classValue(classes.get(key), facets) : { type: '', systems: [] };
  const summary = [current.type, ...current.systems].filter(Boolean);
  return <div className="col-span-2 md:col-span-8">
    <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] font-medium text-[#5C6672] hover:text-[#13406E]">
      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}<Tags className="h-3.5 w-3.5" />부품 분류 (종류 · 장착 부위)
      {summary.length > 0 && <span className="rounded-full bg-[#13406E] px-1.5 text-[11px] text-white">{summary.length}</span>}
    </button>
    {!open && summary.length > 0 && <span className="ml-1 text-[12px] text-[#8A93A0]">{summary.join(' · ')}</span>}
    {open && <div className="mt-1.5 rounded-lg border border-[#E6E8EC] bg-white p-2.5">
      {key ? <PartClassEditor key={key} part={{ key, part_no: item.part_no || '', product_name: item.product_name || '', manufacturer: item.manufacturer || '' }} />
        : <p className="text-[12px] text-amber-800">품번이나 제품명을 먼저 입력해 주세요.</p>}
    </div>}
  </div>;
}
