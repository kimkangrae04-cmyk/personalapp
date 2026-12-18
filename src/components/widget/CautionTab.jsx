import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Pencil, Plus, Search } from 'lucide-react';
import { cautionMatches, looseNo, useCautionGroups, useCautionSearch } from '@/lib/caution-groups';
import { loadParts, partKey } from '@/lib/parts';
import { PhotoStrip, PhotoViewer } from '@/components/widget/CautionCard';
import { CautionGroupForm } from '@/components/CautionGroupsEditor';

/**
 * 위젯 주의 탭: 현장 주의 묶음 모아 보기 + 바로 만들기·고치기.
 * start: 노트에서 넘어올 때 { part } (그 부품을 넣은 새 묶음) 또는 { group } (그 묶음 고치기)
 */
export default function CautionTab({ start, onStartUsed }) {
  const groups = useCautionGroups();
  const index = useCautionSearch(groups);
  const { data: parts = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const [q, setQ] = useState('');
  const [photo, setPhoto] = useState(null);
  const [editing, setEditing] = useState(null); // 고칠 묶음(새 묶음이면 id 없음)

  // 노트에서 '주의사항 만들기'로 넘어왔을 때: 목록에 있는 부품이면 넣고, 없으면 '부품 직접 추가'를 바로 연다
  useEffect(() => {
    if (!start) return;
    if (start.group) setEditing(start.group);
    else if (start.part) {
      const p = start.part;
      const no = looseNo(p.part_no);
      const key = p.part_no || p.product_name ? partKey(p) : '';
      const found = parts.find((x) => x.key === key) || (no ? parts.find((x) => looseNo(x.part_no) === no) : null);
      setEditing(found
        ? { name: '', note: '', checks: [], images: [], parts: [{ key: found.key, part_no: found.part_no, manufacturer: found.manufacturer, product_name: found.product_name }] }
        : { name: '', note: '', checks: [], images: [], parts: [], newPart: { part_no: p.part_no || '', manufacturer: p.manufacturer || '', product_name: p.product_name || '' } });
    }
    onStartUsed?.();
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => groups.filter((g) => cautionMatches(index.get(g.id) || [], q)), [groups, index, q]);
  const partCount = new Set(groups.flatMap((g) => g.parts.map((p) => p.key))).size;

  if (editing) {
    return <div className="h-full space-y-2 overflow-y-auto p-3">
      <button type="button" onClick={() => setEditing(null)} className="inline-flex items-center gap-1 text-[12.5px] text-[#13406E]"><ArrowLeft className="h-4 w-4" />주의 묶음 목록</button>
      <CautionGroupForm compact initial={editing} onClose={() => setEditing(null)} onSaved={() => {}} onDeleted={() => setEditing(null)} />
    </div>;
  }

  return <div className="h-full space-y-2 overflow-y-auto p-3">
    <div className="flex gap-2">
      <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-[#D8DDE3] bg-white px-2.5">
        <Search className="h-4 w-4 shrink-0 text-[#6B7684]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="품번 · 제품명 · 거래처 · 제조사 · 종류" aria-label="주의 묶음 찾기" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
      </label>
      <button type="button" onClick={() => setEditing({ name: '', note: '', checks: [], images: [], parts: [] })} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#9A5B00] px-2.5 text-[12.5px] font-semibold text-white"><Plus className="h-4 w-4" />새 묶음</button>
    </div>
    <p className="px-0.5 text-[11.5px] text-[#5F6873]">주의사항이 있는 부품만 묶음으로 모았습니다 · 묶음 {groups.length}개 · 부품 {partCount}개</p>
    {shown.map((g) => <section key={g.id} className="space-y-1.5 rounded-xl border border-[#EAD9B5] bg-[#FFFBF1] px-3 py-2.5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#9A5B00]" />
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-[#4A2F00]">{g.name}</h2>
        <span className="shrink-0 text-[11px] text-[#7A4B00]">부품 {g.parts.length}</span>
        <button type="button" onClick={() => setEditing(g)} aria-label={`${g.name} 고치기`} className="rounded p-1 text-[#7A4B00] hover:bg-[#FFF1CF]"><Pencil className="h-3.5 w-3.5" /></button>
      </div>
      <p className="whitespace-pre-wrap text-[12.5px] leading-5">{g.note}</p>
      <PhotoStrip images={g.images} onOpen={setPhoto} />
      {g.parts.length > 0 && <div className="flex flex-wrap gap-1">{g.parts.map((p) => <span key={p.key} className="rounded-md border border-[#F0DDB3] bg-white px-2 py-0.5 text-[12px] font-semibold">{p.part_no || p.product_name}</span>)}</div>}
      {(g.checks.length > 0 || g.updated_by_name) && <p className="text-[11px] text-[#6B5A3E]">{g.checks.length > 0 && `현장 확인 ${g.checks.length}가지`}{g.updated_by_name ? <> · <span className="rounded-full px-1.5 font-semibold text-white" style={{ backgroundColor: g.updated_by_color || '#13406E' }}>{g.updated_by_name}</span></> : null}</p>}
    </section>)}
    {!groups.length && <p className="px-1 py-8 text-center text-[12.5px] leading-5 text-[#8A93A0]">아직 현장 주의 묶음이 없습니다.<br />'새 묶음'으로 바로 만들 수 있습니다.</p>}
    {groups.length > 0 && !shown.length && <p className="py-6 text-center text-[12.5px] text-[#8A93A0]">찾는 묶음이 없습니다.</p>}
    <PhotoViewer photo={photo} onClose={() => setPhoto(null)} />
  </div>;
}
