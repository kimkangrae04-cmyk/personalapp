import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ImagePlus, Loader2, PackagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import NewPartModal from '@/components/NewPartModal';
import { queryClientInstance } from '@/lib/query-client';
import { confirmDialog } from '@/lib/confirm-dialog';
import { friendlyError } from '@/lib/format';
import { loadParts } from '@/lib/parts';
import { uploadPartPhoto } from '@/lib/part-images';
import { usePartClasses } from '@/lib/part-class';
import { usePartNicknames } from '@/lib/part-nicknames';
import { cautionMatches, deleteCautionGroup, saveCautionGroup, useCautionGroups, useCautionSearch } from '@/lib/caution-groups';

const blank = () => ({ name: '', note: '', checks: [], parts: [], images: [] });
const input = 'h-10 w-full rounded-lg border border-[#D8DDE3] px-3 text-[14px]';

/** 부품 분류 관리 → 현장 주의 묶음: 왼쪽 묶음 목록, 오른쪽 고치기 */
export default function CautionGroupsEditor() {
  const groups = useCautionGroups();
  const index = useCautionSearch(groups);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState(null);
  const shown = groups.filter((g) => cautionMatches(index.get(g.id) || [], q));

  const open = (g) => setDraft(g ? JSON.parse(JSON.stringify(g)) : blank());

  return <div className="grid gap-4 md:grid-cols-[280px_1fr]">
    <aside className="space-y-2">
      <button type="button" onClick={() => open(null)} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#C98A12] bg-[#FFFBF1] text-[13.5px] font-semibold text-[#7A4B00]"><Plus className="h-4 w-4" />새 주의 묶음</button>
      <label className="flex h-9 items-center gap-2 rounded-lg border border-[#D8DDE3] bg-white px-2.5">
        <Search className="h-4 w-4 text-[#6B7684]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="품번 · 제품명 · 거래처 · 제조사 · 종류…" aria-label="주의 묶음 찾기" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
      </label>
      {shown.map((g) => <button key={g.id} type="button" aria-current={draft?.id === g.id} onClick={() => open(g)}
        className={'flex w-full flex-col gap-0.5 rounded-xl border px-3 py-2.5 text-left ' + (draft?.id === g.id ? 'border-[#E7B44F] bg-[#FFFBF1]' : 'border-[#E6E8EC] bg-white hover:border-[#E7B44F]')}>
        <span className="text-[14px] font-semibold text-[#4A2F00]">{g.name}</span>
        <span className="text-[12px] text-[#5F6873]">부품 {g.parts.length}{g.checks.length ? ` · 현장 확인 ${g.checks.length}가지` : ''}{g.images.length ? ` · 사진 ${g.images.length}` : ''}</span>
      </button>)}
      {!groups.length && <p className="py-4 text-center text-[12.5px] text-[#8A93A0]">아직 묶음이 없습니다.</p>}
      {groups.length > 0 && !shown.length && <p className="py-4 text-center text-[12.5px] text-[#8A93A0]">찾는 묶음이 없습니다.</p>}
      <p className="pt-1 text-[12px] leading-5 text-[#5F6873]">주의사항이 있는 부품만 묶습니다. 한 부품이 여러 묶음에 들어갈 수 있습니다. 실무자 모드를 켠 위젯에서 이 부품의 품번을 치면 주의사항이 뜹니다.</p>
    </aside>

    {draft ? <CautionGroupForm key={draft.id || 'new'} initial={draft} onClose={() => setDraft(null)} onSaved={(g) => setDraft(g)} onDeleted={() => setDraft(null)} /> : <section className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#E6E8EC] p-6 text-center text-[13px] text-[#5F6873]">
      <AlertTriangle className="h-6 w-6 text-[#C98A12]" />
      왼쪽에서 묶음을 고르거나 새로 만드세요.
    </section>}
  </div>;
}

/** 묶음 하나 만들기·고치기 (거래 관리자와 위젯이 같이 쓴다) */
export function CautionGroupForm({ initial, onClose, onSaved, onDeleted, compact = false }) {
  const [draft, setDraft] = useState(() => ({ ...blank(), ...JSON.parse(JSON.stringify(initial || {})) }));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const set = (patch) => { setDraft((d) => ({ ...d, ...patch })); setSaved(''); };
  const save = async () => {
    setBusy('save'); setError(''); setSaved('');
    try { const g = await saveCautionGroup(draft); const next = { ...draft, id: g.id }; setDraft(next); setSaved('저장했습니다.'); onSaved?.(next); }
    catch (err) { setError(friendlyError(err) || err.message); }
    finally { setBusy(''); }
  };
  const remove = async () => {
    if (!(await confirmDialog({ tone: 'danger', title: `"${draft.name}" 묶음을 지울까요?`, description: '부품 기록은 그대로이고, 이 묶음의 주의사항과 사진만 지워집니다.', confirmLabel: '지우기' }))) return;
    setBusy('del');
    try { await deleteCautionGroup(draft.id); onDeleted?.(); } catch (err) { setError(friendlyError(err) || err.message); } finally { setBusy(''); }
  };
  return <>
    <section className="space-y-4 rounded-xl border border-[#E6E8EC] p-4">
      <label className="block text-[13px] font-semibold">묶음 이름
        <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="예: 81.96210 고무 경도 차이" className={input + ' mt-1.5'} />
      </label>
      <label className="block text-[13px] font-semibold">주의사항 <span className="font-normal text-[#5F6873]">· 매입 등록·빠른 매입·부품 찾기·PhotoDrop에 그대로 보입니다</span>
        <textarea value={draft.note} onChange={(e) => set({ note: e.target.value })} rows={3} placeholder="예: 같은 부품으로 쓰기 쉽지만 경도가 다릅니다. 0577·0571은 44 ShA, 0620은 50 ShA라 섞어 쓰면 안 됩니다." className="mt-1.5 w-full rounded-lg border border-[#D8DDE3] px-3 py-2 text-[14px] leading-6" />
      </label>

      <div className={compact ? 'space-y-4' : 'grid gap-5 lg:grid-cols-2'}>
        <div className="space-y-4">
          <Checks checks={draft.checks} onChange={(checks) => set({ checks })} />
          <Photos images={draft.images} onChange={(images) => set({ images })} />
        </div>
        <PartsPicker parts={draft.parts} onChange={(parts) => set({ parts })} newPart={draft.newPart} />
      </div>

      {error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>}
      {saved && <p role="status" className="text-[13px] text-[#1F6B40]">{saved}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF0F3] pt-3">
        {draft.id && <button type="button" disabled={!!busy} onClick={remove} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5B7B2] px-3 text-[13.5px] text-[#9B2C22] disabled:opacity-50"><Trash2 className="h-4 w-4" />묶음 지우기</button>}
        <button type="button" onClick={onClose} className="ml-auto h-10 rounded-lg border border-[#DDE1E7] px-4 text-[13.5px]">닫기</button>
        <button type="button" disabled={!!busy} onClick={save} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#13406E] px-5 text-[13.5px] font-medium text-white disabled:opacity-50">{busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />}저장</button>
      </div>
    </section>
  </>;
}

function Checks({ checks, onChange }) {
  const [text, setText] = useState('');
  const add = () => { const t = text.trim(); if (!t) return; onChange([...checks, t].slice(0, 10)); setText(''); };
  return <div className="space-y-2">
    <p className="text-[13px] font-semibold">현장 확인 항목 <span className="font-normal text-[#5F6873]">· 입력 화면에서 체크</span></p>
    {checks.map((c, i) => <div key={i} className="flex items-center gap-2 rounded-lg border border-[#E6E8EC] px-3 py-2 text-[13.5px]">
      <span className="min-w-0 flex-1">{c}</span>
      <button type="button" aria-label={`'${c}' 빼기`} onClick={() => onChange(checks.filter((_, j) => j !== i))} className="rounded p-1 text-[#6B7684] hover:text-[#B23B2E]"><X className="h-4 w-4" /></button>
    </div>)}
    <div className="flex gap-2">
      <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="예: 규격(치수)을 실물과 대조했다" aria-label="확인 항목" className={input} />
      <button type="button" onClick={add} disabled={!text.trim()} className="h-10 shrink-0 rounded-lg border border-[#13406E] px-3 text-[13px] text-[#13406E] disabled:opacity-40">추가</button>
    </div>
  </div>;
}

function Photos({ images, onChange }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (files) => {
    setBusy(true); setError('');
    try {
      const added = [];
      for (const f of [...files].slice(0, 12 - images.length)) added.push({ url: await uploadPartPhoto(f), caption: '' });
      onChange([...images, ...added]);
    } catch (err) { setError(friendlyError(err) || err.message); }
    finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  };
  return <div className="space-y-2">
    <p className="text-[13px] font-semibold">사진 <span className="font-normal text-[#5F6873]">· 형상 비교, 표시 위치 등 (12장까지)</span></p>
    <div className="grid grid-cols-3 gap-2">
      {images.map((img, i) => <div key={img.url + i} className="space-y-1">
        <div className="relative aspect-square overflow-hidden rounded-lg border border-[#E6E8EC] bg-[#F5F6F8]">
          <img src={img.url} alt={img.caption || `사진 ${i + 1}`} className="h-full w-full object-cover" />
          <button type="button" aria-label="사진 빼기" onClick={() => onChange(images.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-[#9B2C22] shadow"><X className="h-3.5 w-3.5" /></button>
        </div>
        <input value={img.caption} onChange={(e) => onChange(images.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))} placeholder="설명" aria-label={`사진 ${i + 1} 설명`} className="h-8 w-full rounded-md border border-[#E1E5EA] px-2 text-[12px]" />
      </div>)}
      {images.length < 12 && <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#C9CFD6] text-[12px] text-[#5F6873] hover:border-[#13406E] hover:text-[#13406E] disabled:opacity-50">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}사진 넣기
      </button>}
    </div>
    <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files?.length && pick(e.target.files)} />
    {error && <p role="alert" className="text-[12.5px] text-[#B23B2E]">{error}</p>}
  </div>;
}

function PartsPicker({ parts, onChange, newPart }) {
  const { data: all = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const classes = usePartClasses();
  const nicks = usePartNicknames();
  const [q, setQ] = useState('');
  // 목록에 없는 부품(매입 전·거래처 없음)은 '부품 직접 추가'로 만들어 바로 넣는다. newPart: 위젯에서 친 품번으로 미리 채우기
  const [creating, setCreating] = useState(newPart || null);
  const have = new Set(parts.map((p) => p.key));
  const typeOf = (key) => classes.get?.(key)?.type || '';
  const found = useMemo(() => {
    if (!q.trim()) return [];
    return all.filter((p) => !have.has(p.key) && cautionMatches([p.part_no, p.product_name, p.manufacturer, ...(p.vendors || []), ...(p.names || []), p.oem_part_no, ...(p.item_oem_numbers || []), typeOf(p.key), ...(classes.get?.(p.key)?.systems || []), ...((nicks.get?.(p.key)?.nicknames) || [])].filter(Boolean), q)).slice(0, 30);
  }, [all, q, parts, classes, nicks]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (p) => { onChange([...parts, { key: p.key, part_no: p.part_no, manufacturer: p.manufacturer, product_name: p.product_name }]); };
  return <div className="space-y-2">
    <p className="text-[13px] font-semibold">묶은 부품 {parts.length} <span className="font-normal text-[#5F6873]">· 부품마다 '구분'에 차이를 적으면 카드에 함께 보입니다</span></p>
    <label className="flex h-10 items-center gap-2 rounded-lg border border-[#D8DDE3] px-3">
      <Search className="h-4 w-4 text-[#6B7684]" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="품번 · 제품명 · 거래처 · 제조사 · 종류로 찾아 넣기" aria-label="부품 찾아 넣기" className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none" />
    </label>
    {q.trim() && <ul className="max-h-56 overflow-y-auto rounded-lg border border-[#E6E8EC] bg-white">
      {found.map((p) => <li key={p.key}><button type="button" onClick={() => add(p)} className="flex w-full items-center gap-2 border-b border-[#F0F2F5] px-3 py-2 text-left hover:bg-[#F5F8FB]">
        <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{p.part_no || p.product_name}</span>
          <span className="block truncate text-[12px] text-[#5F6873]">{[p.manufacturer, p.part_no && p.product_name, typeOf(p.key), (p.vendors || []).slice(0, 2).join(', ')].filter(Boolean).join(' · ')}</span></span>
        <Plus className="h-4 w-4 shrink-0 text-[#13406E]" />
      </button></li>)}
      {!found.length && <li className="px-3 py-3 text-[12.5px] text-[#8A93A0]">맞는 부품이 없습니다. 아래 '부품 직접 추가'로 만들어 넣을 수 있습니다.</li>}
    </ul>}
    <button type="button" onClick={() => setCreating(guessNew(q))} className="inline-flex items-center gap-1.5 rounded-lg border border-[#13406E] px-3 py-1.5 text-[13px] text-[#13406E] hover:bg-[#F3F8FD]"><PackagePlus className="h-4 w-4" />부품 직접 추가 <span className="text-[11.5px] text-[#5F6873]">· 매입 전·거래처 없이</span></button>
    {creating && <NewPartModal parts={all} initial={creating} onClose={() => setCreating(null)} onCreated={async (key, info) => {
      await queryClientInstance.invalidateQueries({ queryKey: ['parts-for-links'] });
      if (!parts.some((p) => p.key === key)) onChange([...parts, { key, part_no: info?.part_no || '', manufacturer: info?.manufacturer || '', product_name: info?.product_name || '' }]);
      setQ('');
    }} />}
    {parts.map((p) => <div key={p.key} className="flex items-center gap-2 rounded-lg border border-[#E6E8EC] px-3 py-2">
      <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{p.part_no || p.product_name}</span>
        <span className="block truncate text-[12px] text-[#5F6873]">{[p.manufacturer, p.part_no && p.product_name, typeOf(p.key)].filter(Boolean).join(' · ') || '-'}</span></span>
      <input value={p.label || ''} onChange={(e) => onChange(parts.map((x) => (x.key === p.key ? { ...x, label: e.target.value } : x)))} maxLength={40}
        aria-label={`${p.part_no || p.product_name} 구분`} placeholder="구분 (예: 44 ShA)" title="이 부품만의 차이: 경도·길이·규격 등. 주의 카드에 부품마다 보입니다."
        className="h-8 w-[118px] shrink-0 rounded-md border border-[#D8DDE3] px-2 text-[12.5px]" />
      <button type="button" aria-label="묶음에서 빼기" onClick={() => onChange(parts.filter((x) => x.key !== p.key))} className="rounded p-1 text-[#6B7684] hover:text-[#B23B2E]"><X className="h-4 w-4" /></button>
    </div>)}
  </div>;
}

// 찾던 말로 새 부품 칸을 미리 채운다: 숫자가 들어 있으면 품번, 아니면 제품명
function guessNew(q) {
  const t = String(q || '').trim();
  if (!t) return {};
  return /\d/.test(t) ? { part_no: t } : { product_name: t };
}
