import { useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { cautionMatches, useCautionGroups, useCautionSearch } from '@/lib/caution-groups';
import { PhotoStrip, PhotoViewer } from '@/components/widget/CautionCard';

/** 위젯 주의 탭: 현장 주의 묶음 모아 보기(보기만, 고치는 건 거래 관리자에서) */
export default function CautionTab() {
  const groups = useCautionGroups();
  const [q, setQ] = useState('');
  const [photo, setPhoto] = useState(null);
  const index = useCautionSearch(groups);
  const shown = useMemo(() => groups.filter((g) => cautionMatches(index.get(g.id) || [], q)), [groups, index, q]);
  const partCount = new Set(groups.flatMap((g) => g.parts.map((p) => p.key))).size;
  return <div className="h-full space-y-2 overflow-y-auto p-3">
    <label className="flex h-9 items-center gap-2 rounded-lg border border-[#D8DDE3] bg-white px-2.5">
      <Search className="h-4 w-4 text-[#6B7684]" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="품번 · 제품명 · 거래처 · 제조사 · 종류 등으로 찾기" aria-label="주의 묶음 찾기" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
    </label>
    <p className="px-0.5 text-[11.5px] text-[#5F6873]">주의사항이 있는 부품만 묶음으로 모았습니다 · 묶음 {groups.length}개 · 부품 {partCount}개</p>
    {shown.map((g) => <section key={g.id} className="space-y-1.5 rounded-xl border border-[#EAD9B5] bg-[#FFFBF1] px-3 py-2.5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#9A5B00]" />
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-[#4A2F00]">{g.name}</h2>
        <span className="shrink-0 text-[11px] text-[#7A4B00]">부품 {g.parts.length}</span>
      </div>
      <p className="whitespace-pre-wrap text-[12.5px] leading-5">{g.note}</p>
      <PhotoStrip images={g.images} onOpen={setPhoto} />
      {g.parts.length > 0 && <div className="flex flex-wrap gap-1">{g.parts.map((p) => <span key={p.key} className="rounded-md border border-[#F0DDB3] bg-white px-2 py-0.5 text-[12px] font-semibold">{p.part_no || p.product_name}</span>)}</div>}
      {g.checks.length > 0 && <p className="text-[11px] text-[#6B5A3E]">현장 확인 {g.checks.length}가지{g.updated_by_name ? <> · <span className="rounded-full px-1.5 font-semibold text-white" style={{ backgroundColor: g.updated_by_color || '#13406E' }}>{g.updated_by_name}</span></> : null}</p>}
    </section>)}
    {!groups.length && <p className="px-1 py-8 text-center text-[12.5px] leading-5 text-[#8A93A0]">아직 현장 주의 묶음이 없습니다.<br />거래 관리자 → 부품 분류 관리 → 현장 주의 묶음에서 만듭니다.</p>}
    {groups.length > 0 && !shown.length && <p className="py-6 text-center text-[12.5px] text-[#8A93A0]">찾는 묶음이 없습니다.</p>}
    <p className="px-0.5 pt-1 text-[11px] leading-5 text-[#6B7684]">묶음을 만들고 고치는 일은 거래 관리자 → 부품 분류 관리 → 현장 주의 묶음에서 합니다.</p>
    <PhotoViewer photo={photo} onClose={() => setPhoto(null)} />
  </div>;
}
