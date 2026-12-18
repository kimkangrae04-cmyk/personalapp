import { AlertTriangle } from 'lucide-react';
import { groupsForPart, useCautionGroups } from '@/lib/caution-groups';

/** 부품 상세: 이 부품이 든 현장 주의 묶음 */
export default function CautionNotice({ part }) {
  const groups = groupsForPart(useCautionGroups(), { key: part?.key });
  if (!groups.length) return null;
  return <div className="space-y-1.5">
    {groups.map((g) => <div key={g.id} className="rounded-xl border border-[#E7B44F] bg-[#FFFBF1] px-3 py-2">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#7A4B00]"><AlertTriangle className="h-4 w-4" />현장 주의 · {g.name}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-5 text-[#2A2116]">{g.note}</p>
      {g.parts.length > 1 && <p className="mt-1 text-[12px] text-[#6B5A3E]">같은 묶음: {g.parts.filter((p) => p.key !== part.key).map((p) => p.part_no || p.product_name).join(', ')}</p>}
    </div>)}
  </div>;
}
