// 빠른 매입 위젯 '상비 재고' 탭: 부품군마다 대표 품번 하나, 상비 수량, 최근 매입, 노트에 담기.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Boxes, ChevronDown, Copy, Loader2, Minus, MoreHorizontal, NotebookPen, Plus, Search, Star, Trash2, X } from 'lucide-react';
import PartAutocomplete from '@/components/PartAutocomplete';
import { partKey } from '@/lib/parts';
import { addNote } from '@/lib/quick-notes';
import { formatDayKo, friendlyError, won } from '@/lib/format';
import { confirmDialog } from '@/lib/confirm-dialog';
import { addStockGroup, loadStockView, membersOfType, moveStockGroup, removeStockGroup, saveStockNeed, setRepresentative } from '@/lib/stock-groups';
import { cn } from '@/lib/utils';

const field = 'h-9 w-full min-w-0 rounded-lg border border-[#DDE1E7] bg-white px-2.5 text-[13px] outline-none transition placeholder:text-[#A6AEB9] focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10';
const asPart = (c) => ({ ...c, key: c.key || partKey(c) });

export default function StockTab({ tick, onNoted }) {
  const [view, setView] = useState(null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const load = useCallback(() => loadStockView().then(setView).catch((err) => setError(friendlyError(err) || '상비 재고를 불러오지 못했습니다.')), []);
  useEffect(() => { load(); }, [load, tick]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); }, [toast]);

  const shown = useMemo(() => {
    if (!view) return [];
    const k = q.trim().toLowerCase().replace(/[\s.\-]/g, '');
    if (!k) return view.groups;
    const has = (s) => String(s || '').toLowerCase().replace(/[\s.\-]/g, '').includes(k);
    return view.groups.filter((g) => has(g.type) || has(g.rep?.part_no) || has(g.rep?.product_name) || has(g.rep?.manufacturer) || g.members.some((m) => has(m.part_no)));
  }, [view, q]);

  if (!view) return <div className="flex h-full items-center justify-center">{error ? <p className="px-6 text-center text-[12.5px] text-[#B23B2E]">{error}</p> : <Loader2 className="h-5 w-5 animate-spin text-[#13406E]" />}</div>;

  const withRep = view.groups.filter((g) => g.rep).length;
  return <div className="flex h-full flex-col">
    <div className="shrink-0 space-y-2 border-b border-[#E6E8EC] bg-white px-3 pb-2.5 pt-2.5">
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A6AEB9]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="부품군·품번 찾기" aria-label="상비 재고 찾기" className={field + ' pl-8'} />
        </label>
        <button type="button" onClick={() => setAdding((a) => !a)} className={cn('inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-3 text-[12.5px] font-semibold transition', adding ? 'border border-[#DDE1E7] bg-white text-[#3F4954]' : 'bg-[#13406E] text-white hover:bg-[#0F3358]')}>
          {adding ? <><X className="h-3.5 w-3.5" />닫기</> : <><Plus className="h-3.5 w-3.5" />부품군</>}
        </button>
      </div>
      <p className="text-[11px] text-[#8A93A0]">부품군 {view.groups.length} · 대표 품번 {withRep} · 상비 수량은 재고 점검 양식의 필요 재고와 같은 값입니다</p>
    </div>

    <div className="grid min-h-0 flex-1 auto-rows-min content-start gap-2 overflow-y-auto p-3 [grid-template-columns:repeat(auto-fill,minmax(330px,1fr))] [&>*:not(section)]:col-span-full">
      {adding && <AddGroup view={view} onDone={async (msg) => { setAdding(false); setToast(msg); await load(); }} />}
      {!view.groups.length && !adding && <Empty onAdd={() => setAdding(true)} />}
      {view.groups.length > 0 && !shown.length && <p className="py-8 text-center text-[12.5px] text-[#8A93A0]">'{q}'에 맞는 부품군이 없습니다.</p>}
      {shown.map((g, i) => <GroupCard key={g.id} g={g} first={i === 0} last={i === shown.length - 1} view={view} canMove={!q.trim()}
        onChanged={load} onError={setError} onToast={setToast} onNoted={onNoted} />)}
      {error && <p role="alert" className="rounded-xl border border-[#F3D2CE] bg-[#FDF3F2] px-3 py-2 text-[12.5px] text-[#B23B2E]">{error}</p>}
    </div>
    {toast && <div role="status" className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center"><span className="rounded-full bg-[#16202A]/90 px-4 py-2 text-[12.5px] font-medium text-white shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200">{toast}</span></div>}
  </div>;
}

function Empty({ onAdd }) {
  return <div className="rounded-2xl border border-dashed border-[#D5DCE5] bg-white px-5 py-8 text-center">
    <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF3F9] text-[#13406E]"><Boxes className="h-5 w-5" /></span>
    <p className="mt-3 text-[13.5px] font-semibold">늘 갖춰 둘 부품을 부품군마다 정해 두세요</p>
    <p className="mt-1 text-[12px] leading-5 text-[#6B7684]">예: 에어필터 → C271250 · 오일필터 → 2996155<br />대표 품번과 상비 수량을 정하면 한 번에 노트에 담을 수 있습니다.</p>
    <button type="button" onClick={onAdd} className="mt-4 inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 py-2 text-[12.5px] font-semibold text-white"><Plus className="h-3.5 w-3.5" />첫 부품군 추가</button>
  </div>;
}

// 상비 수량 [-] n [+]
function Stepper({ value, onChange, busy }) {
  const v = value === null || value === undefined || value === '' ? null : Number(value);
  return <div className="flex items-center rounded-lg border border-[#DDE1E7] bg-white">
    <button type="button" aria-label="상비 수량 줄이기" disabled={busy || !v} onClick={() => onChange(Math.max(0, (v || 0) - 1))} className="flex h-7 w-6 items-center justify-center text-[#5C6672] disabled:opacity-30"><Minus className="h-3 w-3" /></button>
    <span className={cn('min-w-[22px] text-center text-[13px] font-bold tabular-nums', v ? 'text-[#13406E]' : 'text-[#B5BCC6]')}>{v ?? '-'}</span>
    <button type="button" aria-label="상비 수량 늘리기" disabled={busy} onClick={() => onChange((v || 0) + 1)} className="flex h-7 w-6 items-center justify-center text-[#5C6672] disabled:opacity-30"><Plus className="h-3 w-3" /></button>
  </div>;
}

function GroupCard({ g, first, last, view, canMove, onChanged, onError, onToast, onNoted }) {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [need, setNeed] = useState(g.need);
  const [busy, setBusy] = useState('');
  const [picking, setPicking] = useState(false);
  useEffect(() => setNeed(g.need), [g.need]);
  const rep = g.rep;

  const run = async (what, fn) => { setBusy(what); onError(''); try { await fn(); } catch (err) { onError(friendlyError(err) || '저장하지 못했습니다.'); } finally { setBusy(''); } };
  const changeNeed = (n) => { setNeed(n); run('need', () => saveStockNeed(g, n === 0 ? '' : n)); };
  const toNote = () => run('note', async () => {
    await addNote({ vendor_name: rep.vendors?.[0] || '', part_no: rep.part_no, manufacturer: rep.manufacturer, product_name: rep.product_name, oem_part_no: rep.oem_part_no || '', oem_part_nos: rep.item_oem_numbers || [], quantity: String(need || 1), unit_price: rep.unit_price ? String(rep.unit_price) : '', memo: '' });
    onNoted?.(`${rep.part_no || rep.product_name} ${need || 1}개를 노트에 담았습니다`);
  });
  const makeRep = (part) => run('rep', async () => { await setRepresentative(g, asPart(part), view, need ?? ''); setPicking(false); onToast(`${g.type} 대표: ${part.part_no || part.product_name}`); await onChanged(); });
  const remove = async () => {
    setMenu(false);
    if (!(await confirmDialog({ tone: 'danger', title: `'${g.type}'을(를) 상비 재고에서 뺄까요?`, description: '부품 분류와 매입 기록은 그대로 둡니다.', confirmLabel: '빼기' }))) return;
    run('remove', async () => { await removeStockGroup(g); await onChanged(); });
  };
  const copy = () => { if (rep?.part_no) { navigator.clipboard?.writeText(rep.part_no).catch(() => {}); onToast(`${rep.part_no} 복사했습니다`); } };

  return <section className="relative rounded-xl border border-[#E6E8EC] bg-white shadow-[0_1px_2px_rgba(16,32,54,0.04)]">
    <div className="flex items-center gap-1.5 px-3 pt-2">
      <span className="rounded-md bg-[#EEF3F9] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#13406E]">{g.type}</span>
      {g.members.length > 0 && <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-0.5 rounded-md px-1 text-[11px] text-[#6B7684] hover:text-[#13406E]">
        다른 품번 {g.members.length}<ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} /></button>}
      <div className="relative ml-auto">
        <button type="button" aria-label="더 보기" onClick={() => setMenu((m) => !m)} className="rounded-md p-1 text-[#98A1AC] hover:bg-[#F3F5F8] hover:text-[#3F4954]"><MoreHorizontal className="h-4 w-4" /></button>
        {menu && <div className="absolute right-0 top-full z-20 mt-1 w-36 overflow-hidden rounded-lg border border-[#E3E6EB] bg-white py-1 text-[12.5px] shadow-lg animate-in fade-in zoom-in-95 duration-100" onMouseLeave={() => setMenu(false)}>
          <button type="button" onClick={() => { setMenu(false); setPicking(true); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-[#F5F7FA]"><Search className="h-3.5 w-3.5" />대표 품번 찾기</button>
          {canMove && !first && <button type="button" onClick={() => { setMenu(false); run('move', async () => { await moveStockGroup(view, g, -1); await onChanged(); }); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-[#F5F7FA]"><ArrowUp className="h-3.5 w-3.5" />위로</button>}
          {canMove && !last && <button type="button" onClick={() => { setMenu(false); run('move', async () => { await moveStockGroup(view, g, 1); await onChanged(); }); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-[#F5F7FA]"><ArrowDown className="h-3.5 w-3.5" />아래로</button>}
          <button type="button" onClick={remove} className="flex w-full items-center gap-2 px-3 py-1.5 text-[#B23B2E] hover:bg-[#FDF3F2]"><Trash2 className="h-3.5 w-3.5" />상비 재고에서 빼기</button>
        </div>}
      </div>
    </div>

    {rep ? <div className="flex items-start gap-2 px-3 pb-1.5 pt-0.5">
      <div className="min-w-0 flex-1">
        <button type="button" onClick={copy} title="눌러서 품번 복사" className="group flex max-w-full items-baseline gap-1.5 text-left">
          <span className="truncate text-[15px] font-bold tracking-[-0.01em] tabular-nums text-[#16202A]">{rep.part_no || '품번 없음'}</span>
          <span className="shrink-0 text-[11.5px] font-medium text-[#6B7684]">{rep.manufacturer}</span>
          <Copy className="h-3 w-3 shrink-0 self-center text-[#C2C8D0] opacity-0 transition group-hover:opacity-100" />
        </button>
        <p className="truncate text-[12px] text-[#3F4954]">{rep.product_name || ' '}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 self-center" title="상비 수량(재고 점검 양식의 필요 재고)">
        <span className="text-[11px] font-medium text-[#8A93A0]">상비</span>
        <Stepper value={need} onChange={changeNeed} busy={busy === 'need'} />
      </div>
    </div> : <div className="flex items-center gap-2 px-3 pb-2 pt-1.5">
      <p className="flex-1 text-[12.5px] text-[#8A5B12]">대표 품번이 아직 없습니다.</p>
      <button type="button" onClick={() => setPicking(true)} className="rounded-lg border border-[#13406E] px-2.5 py-1 text-[12px] font-semibold text-[#13406E]">정하기</button>
    </div>}

    {rep && <div className="flex items-center gap-2 border-t border-[#F0F2F5] px-3 py-1.5">
      <p className="min-w-0 flex-1 truncate text-[11.5px] tabular-nums text-[#6B7684]">
        {rep.missing ? '매입 기록 없음' : rep.last_date ? <>최근 {formatDayKo(rep.last_date)} · {rep.vendors?.[0] || '거래처 미정'} · <b className="font-semibold text-[#3F4954]">{won(rep.unit_price)}</b>{rep.min_price && rep.min_price < rep.unit_price ? <span className="text-[#8A93A0]"> (최저 {won(rep.min_price)})</span> : null}</> : '매입 기록 없음'}
      </p>
      <button type="button" onClick={toNote} disabled={Boolean(busy)} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#EEF3F9] px-2.5 py-1 text-[12px] font-semibold text-[#13406E] transition hover:bg-[#13406E] hover:text-white disabled:opacity-50">
        {busy === 'note' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <NotebookPen className="h-3.5 w-3.5" />}노트에 담기</button>
    </div>}

    {picking && <div className="border-t border-[#F0F2F5] px-3 py-2.5">
      <p className="mb-1.5 text-[11.5px] font-semibold text-[#3F4954]">{g.type} 대표 품번 찾기</p>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1"><PartAutocomplete value="" field="part_no" onChange={() => {}} onSelect={makeRep} placeholder="품번·제품명을 치세요" className={field} compact /></div>
        <button type="button" onClick={() => setPicking(false)} className="shrink-0 rounded-lg border border-[#DDE1E7] px-2.5 text-[12px] text-[#5C6672]">취소</button>
      </div>
    </div>}

    {open && g.members.length > 0 && <ul className="divide-y divide-[#F0F2F5] border-t border-[#F0F2F5] bg-[#FAFBFC] animate-in fade-in slide-in-from-top-1 duration-150">
      {g.members.slice(0, 8).map((m) => <li key={m.key} className="flex items-center gap-2 px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px]"><b className="font-semibold tabular-nums">{m.part_no || '품번 없음'}</b> <span className="text-[11px] text-[#6B7684]">{m.manufacturer}</span></p>
          <p className="truncate text-[11px] tabular-nums text-[#8A93A0]">{m.last_date ? `${formatDayKo(m.last_date)} · ${m.vendors?.[0] || '-'} · ${won(m.unit_price)}` : m.product_name}</p>
        </div>
        <button type="button" onClick={() => makeRep(m)} disabled={Boolean(busy)} className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[#DCE4EE] bg-white px-2 py-0.5 text-[11px] font-medium text-[#13406E] hover:border-[#13406E] disabled:opacity-50"><Star className="h-3 w-3" />대표로</button>
      </li>)}
      {g.members.length > 8 && <li className="px-3 py-1.5 text-[11px] text-[#8A93A0]">외 {g.members.length - 8}개 · 부품 목록에서 보기</li>}
    </ul>}
  </section>;
}

// 부품군 추가: 부품군 고르기(또는 새 이름) → 대표 품번(그 부품군 품번 중에서 또는 찾기) → 상비 수량
function AddGroup({ view, onDone }) {
  const [type, setType] = useState('');
  const [part, setPart] = useState(null);
  const [need, setNeed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const free = view.types.filter((t) => !t.used);
  const members = useMemo(() => (type.trim() ? membersOfType(view, type.trim()).slice(0, 5) : []), [view, type]);
  const save = async () => {
    setBusy(true); setError('');
    try { await addStockGroup({ type, part, need: need ?? '', view }); await onDone(`'${type.trim()}' 부품군을 추가했습니다`); }
    catch (err) { setError(friendlyError(err) || '추가하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2.5 rounded-xl border border-[#13406E]/40 bg-white p-3 shadow-[0_6px_18px_rgba(19,64,110,0.10)] animate-in fade-in slide-in-from-top-1 duration-200">
    <div>
      <p className="mb-1 text-[11.5px] font-semibold text-[#3F4954]">1. 부품군</p>
      <input value={type} onChange={(e) => { setType(e.target.value); setPart(null); }} placeholder="예: 에어필터" aria-label="부품군 이름" className={field} />
      {free.length > 0 && <div className="mt-1.5 flex max-h-[52px] flex-wrap gap-1 overflow-hidden">
        {free.slice(0, 14).map((t) => <button key={t.name} type="button" onClick={() => { setType(t.name); setPart(null); }}
          className={cn('rounded-md border px-1.5 py-0.5 text-[11px] transition', type === t.name ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#E3E6EB] text-[#3F4954] hover:border-[#13406E]')}>
          {t.name}{t.count > 0 && <span className={cn('ml-0.5 tabular-nums', type === t.name ? 'text-white/70' : 'text-[#A6AEB9]')}>{t.count}</span>}</button>)}
      </div>}
    </div>
    <div>
      <p className="mb-1 text-[11.5px] font-semibold text-[#3F4954]">2. 대표 품번</p>
      {part ? <div className="flex items-center gap-2 rounded-lg border border-[#CFE0F1] bg-[#EEF5FC] px-2.5 py-1.5">
        <Star className="h-3.5 w-3.5 shrink-0 fill-[#13406E] text-[#13406E]" />
        <p className="min-w-0 flex-1 truncate text-[12.5px]"><b className="tabular-nums">{part.part_no}</b> <span className="text-[#6B7684]">{part.manufacturer} · {part.product_name}</span></p>
        <button type="button" onClick={() => setPart(null)} aria-label="다시 고르기" className="text-[#8A93A0]"><X className="h-3.5 w-3.5" /></button>
      </div> : <>
        {members.length > 0 && <div className="mb-1.5 space-y-1">
          {members.map((m) => <button key={m.key} type="button" onClick={() => setPart(m)} className="flex w-full items-center gap-2 rounded-lg border border-[#E6E8EC] px-2.5 py-1 text-left hover:border-[#13406E]">
            <b className="text-[12.5px] tabular-nums">{m.part_no || '품번 없음'}</b><span className="truncate text-[11px] text-[#6B7684]">{m.manufacturer} · {m.product_name}</span>
            <span className="ml-auto shrink-0 text-[10.5px] tabular-nums text-[#8A93A0]">{m.last_date ? formatDayKo(m.last_date) : ''}</span>
          </button>)}
        </div>}
        <PartAutocomplete value="" field="part_no" onChange={() => {}} onSelect={(c) => setPart(asPart(c))} placeholder={members.length ? '다른 품번 찾기' : '품번·제품명을 치세요'} className={field} compact />
      </>}
    </div>
    <div className="flex items-center gap-3">
      <p className="text-[11.5px] font-semibold text-[#3F4954]">3. 상비 수량</p>
      <Stepper value={need} onChange={setNeed} />
      <span className="text-[11px] text-[#8A93A0]">개 (비워 둬도 됩니다)</span>
    </div>
    {error && <p role="alert" className="text-[12px] text-[#B23B2E]">{error}</p>}
    <button type="button" onClick={save} disabled={busy || !type.trim()} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#13406E] text-[13px] font-semibold text-white disabled:opacity-40">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{type.trim() ? `'${type.trim()}' 추가` : '부품군을 고르세요'}</button>
  </div>;
}
