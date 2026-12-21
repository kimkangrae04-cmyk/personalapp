import { useState } from 'react';
import { AlertTriangle, Pencil, Plus } from 'lucide-react';
import { groupsForPart, selfInGroup, useCautionGroups } from '@/lib/caution-groups';
import { CautionGroupForm } from '@/components/CautionGroupsEditor';

/** 부품 상세: 이 부품이 든 주의 묶음 + 바로 만들기·고치기 */
export default function CautionNotice({ part }) {
  const groups = groupsForPart(useCautionGroups(), { key: part?.key });
  const [editing, setEditing] = useState(null);
  if (!part?.key) return null;
  const blankFor = () => ({ name: [part.part_no, part.product_name].filter(Boolean).join(' ').slice(0, 60), note: '', checks: [], images: [],
    parts: [{ key: part.key, part_no: part.part_no || '', manufacturer: part.manufacturer || '', product_name: part.product_name || '' }] });
  return <div className="space-y-1.5">
    {groups.map((g) => {
      const self = selfInGroup(g, { key: part.key });
      const others = g.parts.filter((p) => p.key !== part.key);
      return <div key={g.id} className="rounded-xl border border-[#E7B44F] bg-[#FFFBF1] px-3 py-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#7A4B00]"><AlertTriangle className="h-4 w-4" />부품 주의 · {g.name}
          {self?.label && <b className="rounded bg-[#FFE7AE] px-1.5 text-[12px] text-[#4A2F00]">{self.label}</b>}
          <button type="button" onClick={() => setEditing(g)} className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium hover:bg-white"><Pencil className="h-3.5 w-3.5" />고치기</button></p>
        <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-5 text-[#2A2116]">{g.note}</p>
        {others.length > 0 && <p className="mt-1 text-[12px] text-[#6B5A3E]">같은 묶음: {others.map((p) => (p.part_no || p.product_name) + (p.label ? ` (${p.label})` : '')).join(', ')}</p>}
      </div>;
    })}
    <button type="button" onClick={() => setEditing(blankFor())} className="inline-flex items-center gap-1 rounded-md px-1 text-[12.5px] font-medium text-[#7A4B00] hover:bg-[#FFF4DB]">
      <Plus className="h-3.5 w-3.5" />{groups.length ? '이 부품에 주의사항 더 추가' : '이 부품 주의사항 추가'}</button>
    {editing && <div role="dialog" aria-label="부품 주의사항" className="fixed inset-0 z-[150] flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={() => setEditing(null)}>
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 flex items-center gap-1.5 text-[16px] font-semibold text-[#4A2F00]"><AlertTriangle className="h-5 w-5 text-[#9A5B00]" />부품 주의사항</h2>
        <p className="mb-3 text-[12.5px] text-[#5F6873]">헷갈리기 쉬운 부품을 함께 넣고, 부품마다 '구분'(예: 44 ShA · 50 ShA)을 적어 두면 어느 화면에서든 차이가 함께 보입니다.</p>
        <CautionGroupForm initial={editing} onClose={() => setEditing(null)} onSaved={() => {}} onDeleted={() => setEditing(null)} />
      </div>
    </div>}
  </div>;
}
