// 빠른 매입 위젯(작은 창). 탭 세 개:
//  · 노트: 거래처·품번·수량·단가를 빠르게 적어 두고, 골라서 매입 반영
//  · 예정 확인: 매입 예정 품목을 한 번에 매입 확인
//  · 양식 뽑기: 날짜를 골라 일별 매입 양식(매입 내역 엑셀)을 저장
//  · 주의(실무자 모드를 켰을 때): 현장 주의 묶음 모아 보기. 노트에 품번을 치면 주의 카드가 뜬다
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarDays, Check, CheckCircle2, ExternalLink, FileSpreadsheet, FolderOpen, Loader2, Pencil, Pin, PinOff, Plus, Printer, Trash2, X } from 'lucide-react';
import { local } from '@/api/base44Client';
import PartAutocomplete from '@/components/PartAutocomplete';
import { candidatePatch } from '@/lib/catalog';
import { addNumberedVendor, loadNumberedVendors, noForVendor, setVendorNumber, UNDECIDED_NO, vendorForNo } from '@/lib/widget-vendor-numbers';
import { UNDECIDED_VENDOR } from '@/lib/purchases';
import { calendarToday, statusForDate } from '@/lib/purchase-status';
import { formatDayKo, friendlyError, won } from '@/lib/format';
import { confirmDialog } from '@/lib/confirm-dialog';
import { queryClientInstance } from '@/lib/query-client';
import { readColorInk, readShowUnitPrice } from '@/lib/print-ink';
import ShareBanner from '@/components/ShareBanner';
import { addNote, confirmPlanned, deleteNote, emptyNote, listNotes, listPlanned, listPurchaseDays, noteAmount, noteHasContent, noteProblems, reflectNotes, updateNote } from '@/lib/quick-notes';
import { cn } from '@/lib/utils';
import { UpdateButton } from '@/components/AppUpdate';
import StockTab from '@/components/widget/StockTab';
import CautionTab from '@/components/widget/CautionTab';
import CautionCard from '@/components/widget/CautionCard';
import { groupsForPart, readPractitioner, savePractitioner, useCautionGroups } from '@/lib/caution-groups';
import { partKey } from '@/lib/parts';
import { ItemFitmentInput } from '@/components/FitmentEditor';

const field = 'h-9 w-full min-w-0 rounded-lg border border-[#DDE1E7] bg-white px-2.5 text-[13px] outline-none transition placeholder:text-[#A6AEB9] focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10';
const drag = { WebkitAppRegion: 'drag' };
const noDrag = { WebkitAppRegion: 'no-drag' };

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export default function QuickWidget() {
  const [tab, setTab] = useState('notes');
  const [pinned, setPinned] = useState(true);
  const [shortcut, setShortcut] = useState('');
  const [tick, setTick] = useState(0); // 다른 창에서 기록이 바뀌면 다시 불러온다
  // 실무자 모드: 이 PC에서만 켜고 끈다
  const [practitioner, setPractitioner] = useState(readPractitioner);
  const cautionCount = useCautionGroups().length;
  useEffect(() => {
    const sync = () => setPractitioner(readPractitioner());
    window.addEventListener('tm-practitioner-change', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('tm-practitioner-change', sync); window.removeEventListener('storage', sync); };
  }, []);
  // 노트에서 '주의사항 만들기·고치기'를 누르면 주의 탭으로 넘겨준다
  const [cautionStart, setCautionStart] = useState(null);
  const openCaution = (start) => { setCautionStart(start); setTab('caution'); };
  const togglePractitioner = () => { const next = !practitioner; savePractitioner(next); setPractitioner(next); if (!next && tab === 'caution') setTab('notes'); };

  useEffect(() => {
    document.title = '빠른 매입';
    local?.widget?.state().then((s) => { setPinned(Boolean(s?.pinned)); setShortcut(s?.shortcut || ''); }).catch(() => {});
    const offState = local?.widget?.onState?.((s) => { setPinned(Boolean(s?.pinned)); setShortcut(s?.shortcut || ''); });
    const offDb = local?.onDbChanged?.(() => { queryClientInstance.invalidateQueries(); setTick((t) => t + 1); });
    const offShown = local?.widget?.onShown?.(() => { setTick((t) => t + 1); setTimeout(() => document.getElementById('widget-vendor-no')?.focus(), 50); });
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) local?.widget?.hide(); };
    window.addEventListener('keydown', onKey);
    return () => { offDb?.(); offShown?.(); offState?.(); window.removeEventListener('keydown', onKey); };
  }, []);

  const togglePin = async () => setPinned(Boolean(await local?.widget?.pin(!pinned)));

  const TABS = [['notes', '노트'], ['stock', '상비 재고'], ['planned', '예정 확인'], ['ledger', '양식 뽑기'], ...(practitioner ? [['caution', '주의']] : [])];
  return <div className="flex h-screen flex-col overflow-hidden bg-[#F5F6F8] text-[#16202A]">
    <ShareBanner compact />
    <header style={drag} className="flex h-11 shrink-0 select-none items-center gap-2 border-b border-[#E6E8EC] bg-white pl-3 pr-1.5">
      <span className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-[#13406E] text-white"><FileSpreadsheet className="h-3.5 w-3.5" /></span>
      <span className="whitespace-nowrap text-[13.5px] font-semibold tracking-[-0.01em]">빠른 매입</span>
      {shortcut && <span className="min-w-0 truncate rounded-md bg-[#F1F3F6] px-1.5 py-0.5 text-[10.5px] text-[#6B7684]">{shortcut}</span>}
      <div style={noDrag} className="ml-auto flex items-center gap-0.5">
        <button type="button" role="switch" aria-checked={practitioner} onClick={togglePractitioner} title="실무자 모드: 품번을 치면 현장 조달 주의사항을 보여 줍니다 (이 PC에서만)"
          className={cn('mr-0.5 flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border pl-1.5 pr-1 text-[11.5px] font-semibold transition', practitioner ? 'border-[#E7B44F] bg-[#FFF4DB] text-[#7A4B00]' : 'border-[#DDE1E7] bg-white text-[#5F6873] hover:border-[#C9CFD6]')}>
          <AlertTriangle className="h-3.5 w-3.5" />실무자
          <span className={cn('relative inline-block h-[15px] w-[26px] rounded-full transition', practitioner ? 'bg-[#C98A12]' : 'bg-[#C9CFD6]')}><span className={cn('absolute top-[2px] h-[11px] w-[11px] rounded-full bg-white transition-all', practitioner ? 'left-[13px]' : 'left-[2px]')} /></span>
        </button>
        <UpdateButton compact />
        <button type="button" onClick={togglePin} title={pinned ? '항상 위 고정 끄기' : '항상 위에 고정'} aria-label={pinned ? '항상 위 고정 끄기' : '항상 위에 고정'} className={cn('rounded-lg p-1.5 hover:bg-[#EEF3F9]', pinned ? 'text-[#13406E]' : 'text-[#98A1AC]')}>{pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}</button>
        <button type="button" onClick={() => local?.showMain('')} title="거래 관리자 열기" aria-label="거래 관리자 열기" className="rounded-lg p-1.5 text-[#13406E] hover:bg-[#EEF3F9]"><ExternalLink className="h-4 w-4" /></button>
        <button type="button" onClick={() => local?.widget?.hide()} title="숨기기 (Esc)" aria-label="숨기기" className="rounded-lg p-1.5 text-[#6B7684] hover:bg-[#F3F4F6]"><X className="h-4 w-4" /></button>
      </div>
    </header>
    <nav className="flex shrink-0 gap-1 border-b border-[#E6E8EC] bg-white px-2 pb-2 pt-1" role="tablist">
      {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
        className={cn('flex-1 rounded-lg py-1.5 text-[12.5px] font-medium transition', key === 'caution' ? (tab === key ? 'bg-[#FFF1CF] text-[#7A4B00]' : 'text-[#7A4B00] hover:bg-[#FFF8E6]') : tab === key ? 'bg-[#EEF3F9] text-[#13406E]' : 'text-[#69737F] hover:bg-[#F3F4F6]')}>{label}{key === 'caution' && cautionCount > 0 && <span className="ml-1 rounded-full bg-[#FFE7B3] px-1.5 text-[10.5px]">{cautionCount}</span>}</button>)}
    </nav>
    <div className="relative min-h-0 flex-1">
      {tab === 'notes' && <NotesTab tick={tick} practitioner={practitioner} onCaution={openCaution} />}
      {tab === 'caution' && practitioner && <CautionTab start={cautionStart} onStartUsed={() => setCautionStart(null)} />}
      {tab === 'stock' && <StockTab tick={tick} onNoted={() => setTab('notes')} />}
      {tab === 'planned' && <PlannedTab tick={tick} />}
      {tab === 'ledger' && <LedgerTab tick={tick} />}
    </div>
  </div>;
}

// ───────────────────────── 노트 ─────────────────────────
function NotesTab({ tick, practitioner, onCaution }) {
  const [vendors, setVendors] = useState([]); // [{ id, name, no }] 위젯 전용 거래처 번호
  const [vno, setVno] = useState(''); // 거래처 번호 칸
  const [manage, setManage] = useState(false);
  const [notes, setNotes] = useState([]);
  const [draft, setDraft] = useState(emptyNote());
  const [editing, setEditing] = useState(null); // 고치는 노트 id
  const [selected, setSelected] = useState(() => new Set());
  const [date, setDate] = useState(calendarToday());
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const partRef = useRef(null);
  // 실무자 모드: 치는 품번이 현장 주의 묶음에 있으면 주의 카드를 띄운다
  const cautionGroups = useCautionGroups();
  // 주의사항은 실무자 모드와 상관없이 늘 띄운다(실무자 모드는 주의 탭·만들기 버튼만 켠다)
  const cautions = useMemo(() => ((draft.part_no || '').trim()
    ? groupsForPart(cautionGroups, { key: draft.manufacturer ? partKey(draft) : '', part_no: draft.part_no }) : []), [cautionGroups, draft.part_no, draft.manufacturer]);
  const [checked, setChecked] = useState({});
  const cautionIds = cautions.map((g) => g.id).join(',');
  useEffect(() => { setChecked({}); }, [cautionIds, draft.part_no]);
  const toggleCheck = (gid, i) => setChecked((c) => { const x = new Set(c[gid] || []); if (x.has(i)) x.delete(i); else x.add(i); return { ...c, [gid]: x }; });
  const cautionUnchecked = cautions.some((g) => g.checks.length && !g.checks.every((_, i) => checked[g.id]?.has(i)));

  const load = useCallback(async () => {
    try {
      const [v, n] = await Promise.all([loadNumberedVendors(), listNotes()]);
      setVendors(v); setNotes(n);
      setSelected((s) => new Set([...s].filter((id) => n.some((x) => x.id === id))));
    } catch (err) { setError(friendlyError(err) || '노트를 불러오지 못했습니다.'); }
  }, []);
  useEffect(() => { load(); }, [load, tick]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  // 번호를 바꾸거나 맞바꾸면 지금 칸의 번호가 가리키는 거래처도 다시 맞춘다
  useEffect(() => { if (vno.trim()) setDraft((d) => ({ ...d, vendor_name: vendorForNo(vendors, vno) })); }, [vendors]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickNo = (text) => { const t = String(text).replace(/\D/g, '').slice(0, 3); setVno(t); set({ vendor_name: vendorForNo(vendors, t) }); };
  // 후보를 고르면 수량 칸으로(후보 창이 닫히고 다음 칸으로 바로 이어서 친다)
  const focusQty = () => setTimeout(() => { const el = document.querySelector('input[aria-label="수량"]'); el?.focus(); el?.select(); }, 0);
  const focusPart = () => setTimeout(() => partRef.current?.querySelector('input')?.focus(), 0);

  const submit = async (e) => {
    e?.preventDefault();
    setError(''); setDone(null);
    if (vno.trim() && !draft.vendor_name) { setError(`${vno}번 거래처가 없습니다. 번호표를 확인해 주세요.`); return; }
    if (!noteHasContent(draft)) { setError('품번이나 제품명(또는 메모)을 적어 주세요.'); return; }
    setBusy('save');
    // 실무자 모드에서 주의 확인을 다 체크하지 않았으면 노트에 '주의 미확인' 표시만 붙인다(적는 건 막지 않는다)
    const note = cautions.length ? { ...draft, caution_unchecked: cautionUnchecked, caution_groups: cautions.map((g) => g.name) } : draft;
    try {
      if (editing) await updateNote(editing, note);
      else { const row = await addNote(note); setSelected((s) => new Set([...s, row.id])); }
      setDraft(emptyNote(draft.vendor_name)); setEditing(null);
      await load(); focusPart();
    } catch (err) { setError(friendlyError(err) || '노트를 저장하지 못했습니다.'); }
    finally { setBusy(''); }
  };

  const edit = (n) => {
    setEditing(n.id); setError('');
    setDraft({ ...emptyNote(), ...n, quantity: String(n.quantity ?? ''), unit_price: n.unit_price ? String(n.unit_price) : '' });
    setVno(noForVendor(vendors, n.vendor_name));
    focusPart();
  };
  const remove = async (n) => {
    const ok = await confirmDialog({ tone: 'danger', title: '이 노트를 지울까요?', description: [n.part_no, n.product_name].filter(Boolean).join(' · ') || n.memo, confirmLabel: '지우기' });
    if (!ok) return;
    try { await deleteNote(n.id); if (editing === n.id) { setEditing(null); setDraft(emptyNote(draft.vendor_name)); } await load(); }
    catch (err) { setError(friendlyError(err) || '지우지 못했습니다.'); }
  };

  const chosen = notes.filter((n) => selected.has(n.id));
  const total = chosen.reduce((s, n) => s + noteAmount(n), 0);
  const planned = statusForDate(date) === 'planned';
  const groups = useMemo(() => {
    const map = new Map();
    for (const n of notes) { const k = n.vendor_name || ''; if (!map.has(k)) map.set(k, []); map.get(k).push(n); }
    return [...map.entries()];
  }, [notes]);
  const toggle = (id) => setSelected((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const toggleGroup = (list) => setSelected((s) => { const x = new Set(s); const all = list.every((n) => x.has(n.id)); for (const n of list) if (all) x.delete(n.id); else x.add(n.id); return x; });

  const reflect = async () => {
    setError(''); setDone(null);
    setBusy('reflect');
    try {
      const res = await reflectNotes(chosen, date);
      if (res.canceled) return;
      setDone(res); setSelected(new Set());
      await load();
    } catch (err) { setError(friendlyError(err) || '매입에 반영하지 못했습니다.'); }
    finally { setBusy(''); }
  };

  return <div className="flex h-full flex-col">
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
      {manage ? <VendorNumberManager vendors={vendors} onChanged={load} onClose={() => { setManage(false); setTimeout(() => document.getElementById('widget-vendor-no')?.focus(), 0); }} /> :
      <form onSubmit={submit} className="space-y-2 rounded-xl border border-[#E6E8EC] bg-white p-3">
        <VendorNoField vendors={vendors} value={vno} name={draft.vendor_name} planned={planned} onChange={pickNo} onEnter={focusPart} onManage={() => setManage(true)} />
        <div ref={partRef} className="grid grid-cols-2 gap-2">
          <PartAutocomplete value={draft.part_no} field="part_no" vendor={draft.vendor_name} onChange={(v) => set({ part_no: v })}
            onSelect={(c) => { const p = candidatePatch(c); setDraft((d) => ({ ...d, ...p, fitments: null, quantity: d.quantity || '1', unit_price: d.unit_price || p.unit_price, memo: d.memo })); focusQty(); }} placeholder="품번" className={field} compact />
          <PartAutocomplete value={draft.product_name} field="product_name" vendor={draft.vendor_name} onChange={(v) => set({ product_name: v })}
            onSelect={(c) => { const p = candidatePatch(c); setDraft((d) => ({ ...d, ...p, fitments: null, quantity: d.quantity || '1', unit_price: d.unit_price || p.unit_price, memo: d.memo })); focusQty(); }} placeholder="제품명" className={field} compact />
        </div>
        {cautions.length > 0 && <CautionCard groups={cautions} selfNo={draft.part_no} selfKey={draft.manufacturer ? partKey(draft) : ''} checked={checked} onCheck={toggleCheck} onEdit={practitioner ? (g) => onCaution({ group: g }) : undefined} title="부품 주의사항" />}
        {practitioner && !cautions.length && (draft.part_no || draft.product_name).trim() && <button type="button" onClick={() => onCaution({ part: { part_no: draft.part_no, manufacturer: draft.manufacturer, product_name: draft.product_name } })}
          className="inline-flex items-center gap-1 rounded-md px-1 text-[12px] font-medium text-[#7A4B00] hover:bg-[#FFF4DB]"><AlertTriangle className="h-3.5 w-3.5" />이 부품 주의사항 만들기</button>}
        {draft.manufacturer && <p className="-mt-0.5 px-0.5 text-[11.5px] text-[#6B7684]">제조사 <b className="font-medium text-[#3F4954]">{draft.manufacturer}</b>{draft.oem_part_no && <> · OEM {draft.oem_part_no}</>}</p>}
        <ItemFitmentInput compact className="" item={{ ...draft, fitments: draft.fitments ?? undefined }} onChange={(fitments) => set({ fitments })} />
        <div className="grid grid-cols-[64px_1fr] gap-2">
          <input aria-label="수량" inputMode="decimal" value={draft.quantity} onChange={(e) => set({ quantity: e.target.value.replace(/[^\d.]/g, '') })} placeholder="수량" className={field + ' text-center tabular-nums'} />
          <input aria-label="단가" inputMode="numeric" value={draft.unit_price ? Number(String(draft.unit_price).replace(/,/g, '')).toLocaleString('ko-KR') : ''} onChange={(e) => set({ unit_price: e.target.value.replace(/[^\d.]/g, '') })} placeholder="단가 (부가세 별도)" className={field + ' tabular-nums'} />
        </div>
        <input aria-label="메모" value={draft.memo} onChange={(e) => set({ memo: e.target.value })} placeholder="메모 (비고로 들어갑니다)" className={field} />
        <div className="flex gap-2">
          {editing && <button type="button" onClick={() => { setEditing(null); setDraft(emptyNote(draft.vendor_name)); }} className="rounded-lg border border-[#DDE1E7] px-3 text-[13px] text-[#3F4954] hover:bg-[#F5F7FA]">취소</button>}
          <button type="submit" disabled={busy === 'save'} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#13406E] text-[13px] font-medium text-white transition hover:bg-[#0F3358] disabled:opacity-50">
            {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{editing ? '노트 고치기' : '노트 추가'} <span className="text-[11px] opacity-70">Enter</span>
          </button>
        </div>
      </form>}

      {notes.length === 0 ? <p className="px-1 py-6 text-center text-[12.5px] leading-5 text-[#8A93A0]">적어 둔 노트가 없습니다.<br />위에서 적고 Enter를 누르면 여기에 쌓입니다.</p>
        : groups.map(([vendor, list]) => {
          const all = list.every((n) => selected.has(n.id));
          return <section key={vendor || '_'} className="overflow-hidden rounded-xl border border-[#E6E8EC] bg-white">
            <label className="flex cursor-pointer items-center gap-2 border-b border-[#EEF0F3] bg-[#FAFBFC] px-3 py-2">
              <input type="checkbox" checked={all} onChange={() => toggleGroup(list)} className="h-4 w-4 accent-[#13406E]" />
              {noForVendor(vendors, vendor) && <span className="rounded-md bg-[#13406E] px-1.5 text-[11px] font-semibold tabular-nums text-white">{noForVendor(vendors, vendor)}</span>}
              <span className={cn('text-[12.5px] font-semibold', vendor ? 'text-[#16202A]' : 'text-[#B23B2E]')}>{vendor || '거래처 없음'}</span>
              <span className="ml-auto text-[11.5px] tabular-nums text-[#8A93A0]">{list.length}건 · {won(list.reduce((s, n) => s + noteAmount(n), 0))}</span>
            </label>
            <ul className="divide-y divide-[#F0F2F5]">
              {list.map((n) => {
                const problems = noteProblems(n, date);
                return <li key={n.id} className={cn('flex items-start gap-2 px-3 py-2', editing === n.id && 'bg-[#F4F8FC]')}>
                  <input type="checkbox" aria-label="반영할 노트 고르기" checked={selected.has(n.id)} onChange={() => toggle(n.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#13406E]" />
                  <button type="button" onClick={() => edit(n)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-[13px] font-medium">{n.part_no || <span className="text-[#8A93A0]">품번 없음</span>}{n.manufacturer && <span className="font-normal text-[#6B7684]"> · {n.manufacturer}</span>}</p>
                    {n.product_name && <p className="truncate text-[12px] text-[#3F4954]">{n.product_name}</p>}
                    <p className="text-[11.5px] tabular-nums text-[#6B7684]">{n.quantity || 0}개 × {won(n.unit_price)} = <b className="font-medium text-[#16202A]">{won(noteAmount(n))}</b></p>
                    {n.memo && <p className="truncate text-[11.5px] text-[#8A93A0]">{n.memo}</p>}
                    {problems.length > 0 && <p className="mt-0.5 text-[11px] text-[#B23B2E]">채울 칸: {problems.join(', ')}</p>}
                    {n.caution_unchecked && <p className="mt-0.5"><span title={(n.caution_groups || []).join(', ')} className="inline-flex items-center gap-1 rounded-full bg-[#FFF1CF] px-2 text-[11px] font-semibold text-[#7A4B00]"><AlertTriangle className="h-3 w-3" />주의 미확인</span></p>}
                  </button>
                  <div className="flex shrink-0 flex-col">
                    <button type="button" onClick={() => edit(n)} aria-label="고치기" className="rounded p-1 text-[#8A93A0] hover:text-[#13406E]"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => remove(n)} aria-label="지우기" className="rounded p-1 text-[#8A93A0] hover:text-[#B23B2E]"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </li>;
              })}
            </ul>
          </section>;
        })}
      {done && <div role="status" className="rounded-xl border border-[#CFE6D8] bg-[#F1FAF4] px-3 py-2.5 text-[12.5px] text-[#1F6B40]">
        <p className="font-semibold">{formatDayKo(done.date)} {done.planned ? '매입 예정' : '매입'} {done.count}건 반영했습니다.</p>
        <button type="button" onClick={() => local?.showMain('/history/' + done.date)} className="mt-1 inline-flex items-center gap-1 font-medium underline">거래 관리자에서 보기 <ExternalLink className="h-3 w-3" /></button>
        {done.leftover > 0 && <p className="mt-1 text-[#8A5B12]">노트 {done.leftover}건은 지우지 못했습니다. 직접 지워 주세요.</p>}
      </div>}
      {error && <p role="alert" className="rounded-xl border border-[#F3D2CE] bg-[#FDF3F2] px-3 py-2 text-[12.5px] text-[#B23B2E]">{error}</p>}
    </div>

    <footer className="shrink-0 space-y-2 border-t border-[#E6E8EC] bg-white p-3">
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1 text-[12px] font-medium text-[#5C6672]"><CalendarDays className="h-3.5 w-3.5" />매입일</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value || calendarToday())} className="h-8 rounded-lg border border-[#DDE1E7] px-2 text-[12.5px] outline-none focus:border-[#13406E]" />
        {date !== calendarToday() && <button type="button" onClick={() => setDate(calendarToday())} className="text-[11.5px] text-[#13406E] underline">오늘</button>}
        <span className="ml-auto text-[12px] tabular-nums text-[#6B7684]">{chosen.length}건 · <b className="text-[#16202A]">{won(total)}</b></span>
      </div>
      {planned && <p className="text-[11.5px] text-[#8A5B12]">미래 날짜라 매입 예정으로 들어갑니다. 예정 확인 탭에서 매입 확인하세요.</p>}
      <button type="button" onClick={reflect} disabled={!chosen.length || busy === 'reflect'} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#13406E] text-[13.5px] font-semibold text-white transition hover:bg-[#0F3358] disabled:opacity-40">
        {busy === 'reflect' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
        {chosen.length ? `고른 ${chosen.length}건 ${planned ? '매입 예정 등록' : '매입 반영'}` : '반영할 노트를 고르세요'}
      </button>
    </footer>
  </div>;
}

// 거래처 번호 칸: 숫자만 치면 이름이 바로 보인다. 칸에 커서가 가면 번호판이 살짝 떠오르며 열리고, 눌러서 고를 수도 있다.
function VendorNoField({ vendors, value, name, planned, onChange, onEnter, onManage }) {
  const [open, setOpen] = useState(false);
  const unknown = value.trim() && !name;
  const undecidedOff = name === UNDECIDED_VENDOR && !planned;
  const choose = (no) => { onChange(String(no)); setOpen(false); onEnter(); };
  const items = [...(planned ? [{ id: 'undecided', no: UNDECIDED_NO, name: '미정', warn: true }] : []), ...vendors];
  return <div className="relative">
    <div className="flex items-stretch gap-2">
      <input id="widget-vendor-no" autoFocus aria-label="거래처 번호" inputMode="numeric" autoComplete="off" value={value} placeholder="번호"
        aria-expanded={open} aria-controls="widget-vendor-board"
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={(e) => { e.target.select(); setOpen(true); }} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
          if (e.key === 'Enter') { e.preventDefault(); if (name) { setOpen(false); onEnter(); } }
        }}
        className="h-10 w-[68px] shrink-0 rounded-lg border border-[#DDE1E7] bg-white text-center text-[17px] font-semibold tabular-nums outline-none transition placeholder:text-[13px] placeholder:font-normal placeholder:text-[#A6AEB9] focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10" />
      <div className={cn('flex min-w-0 flex-1 items-center rounded-lg border px-3 text-[13.5px] transition-colors',
        unknown || undecidedOff ? 'border-[#F3D2CE] bg-[#FDF3F2] text-[#B23B2E]' : name ? 'border-[#CFE0F1] bg-[#EEF5FC] font-semibold text-[#13406E]' : 'border-dashed border-[#DDE1E7] text-[#A6AEB9]')}>
        <span key={name || value} className="truncate animate-in fade-in slide-in-from-left-1 duration-200">{unknown ? `${value}번 거래처가 없습니다` : undecidedOff ? '미정은 미래 날짜만 됩니다' : name || '거래처 번호를 치세요'}</span>
      </div>
      <button type="button" onClick={onManage} title="거래처 번호 보기·바꾸기·추가" className="shrink-0 rounded-lg border border-[#DDE1E7] px-2 text-[11.5px] font-medium text-[#5C6672] hover:border-[#13406E] hover:text-[#13406E]">번호표</button>
    </div>
    {open && <VendorBoard items={items} typed={value.trim()} onChoose={choose} onManage={() => { setOpen(false); onManage(); }} />}
  </div>;
}

// 번호판: 번호 칸 아래로 떠오르는 작은 창. 친 숫자로 시작하는 거래처만 또렷하게, 딱 맞는 번호는 진하게.
function VendorBoard({ items, typed, onChoose, onManage }) {
  const exact = typed !== '' ? items.find((v) => String(v.no) === typed) : null;
  const fits = (v) => !typed || String(v.no).startsWith(typed);
  const hits = items.filter(fits).length;
  const board = useRef(null);
  useEffect(() => { if (exact) board.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [exact]);
  return <div id="widget-vendor-board" role="listbox" aria-label="거래처 번호판"
    onPointerDown={(e) => e.preventDefault()}
    className="absolute inset-x-0 top-full z-40 mt-1.5 origin-top rounded-xl border border-[#DCE4EE] bg-white/95 p-1.5 shadow-[0_14px_36px_rgba(16,32,54,0.22)] backdrop-blur animate-in fade-in zoom-in-95 slide-in-from-top-2 duration-200 ease-out">
    <span aria-hidden className="absolute -top-[7px] left-[26px] h-3 w-3 rotate-45 border-l border-t border-[#DCE4EE] bg-white" />
    <div className="mb-1 flex items-center gap-2 px-1">
      <span className="text-[11.5px] font-semibold text-[#13406E]">거래처 번호</span>
      <span className="text-[10.5px] text-[#8A93A0]">{typed ? (exact ? 'Enter로 고르기' : hits ? `${typed}…으로 시작 ${hits}곳` : '맞는 번호가 없습니다') : '숫자를 치거나 눌러서 고르세요'}</span>
      <button type="button" onClick={onManage} className="ml-auto text-[11px] text-[#6B7684] underline-offset-2 hover:text-[#13406E] hover:underline">번호 바꾸기</button>
    </div>
    {items.length ? <div ref={board} className="grid max-h-[min(62vh,440px)] grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-1 overflow-y-auto">
      {items.map((v, i) => {
        const on = exact && exact.no === v.no, dim = !fits(v);
        return <button key={v.id} type="button" role="option" aria-selected={Boolean(on)} tabIndex={-1} onClick={() => onChoose(v.no)} title={`${v.no}번 ${v.name}`}
          style={{ animationDelay: Math.min(i, 20) * 10 + 'ms', animationFillMode: 'both' }}
          className={cn('group flex h-[30px] min-w-0 items-center gap-1.5 rounded-lg border pl-1 pr-1.5 text-left transition-all duration-150 animate-in fade-in slide-in-from-top-1',
            on ? 'border-[#13406E] bg-[#13406E] text-white shadow-[0_3px_10px_rgba(19,64,110,0.35)]'
              : v.warn ? 'border-[#F0D9AE] bg-[#FFF8EC] text-[#8A5B12] hover:border-[#A5620C]'
                : 'border-[#E6E8EC] bg-white text-[#16202A] hover:border-[#13406E] hover:bg-[#F7FAFD]',
            dim && 'opacity-30')}>
          <span className={cn('flex h-[22px] min-w-[24px] shrink-0 items-center justify-center rounded-md px-1 text-[12.5px] font-bold tabular-nums',
            on ? 'bg-white/20 text-white' : v.warn ? 'bg-[#FDEBC8] text-[#8A5B12]' : 'bg-[#EEF3F9] text-[#13406E] group-hover:bg-[#13406E] group-hover:text-white')}>{v.no}</span>
          <span className="truncate text-[12.5px] font-medium tracking-[-0.01em]">{v.name}</span>
        </button>;
      })}
    </div> : <p className="px-1 py-3 text-[12px] text-[#8A93A0]">거래처가 없습니다. 번호 바꾸기에서 추가하세요.</p>}
  </div>;
}

// 번호표: 번호 바꾸기(겹치면 맞바꿈), 새 거래처 추가(다음 번호)
function VendorNumberManager({ vendors, onChanged, onClose }) {
  const [edits, setEdits] = useState({});
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const shown = vendors.filter((v) => !q.trim() || v.name.toLowerCase().includes(q.trim().toLowerCase()) || String(v.no) === q.trim());
  const commit = async (v) => {
    const text = edits[v.id];
    if (text === undefined || text === String(v.no)) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const other = vendors.find((x) => String(x.no) === text && x.id !== v.id);
      await setVendorNumber(vendors, v, text);
      setMsg(other ? `${v.name} ↔ ${other.name} 번호를 맞바꿨습니다.` : `${v.name}: ${text}번`);
      setEdits((e) => { const x = { ...e }; delete x[v.id]; return x; });
      await onChanged();
    } catch (err) { setError(friendlyError(err) || '번호를 바꾸지 못했습니다.'); }
    finally { setBusy(false); }
  };
  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setMsg('');
    try { const v = await addNumberedVendor(vendors, newName); setMsg(`${v.name}: ${v.no}번`); setNewName(''); await onChanged(); }
    catch (err) { setError(friendlyError(err) || '추가하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2 rounded-xl border border-[#E6E8EC] bg-white p-3">
    <div className="flex items-center gap-2">
      <p className="text-[13px] font-semibold">거래처 번호표</p>
      <span className="text-[11px] text-[#8A93A0]">빠른 매입에서만 씁니다</span>
      <button type="button" onClick={onClose} className="ml-auto rounded-lg bg-[#13406E] px-3 py-1 text-[12px] font-medium text-white">완료</button>
    </div>
    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름이나 번호로 찾기" className={field} />
    <ul className="max-h-[260px] divide-y divide-[#F0F2F5] overflow-y-auto rounded-lg border border-[#EEF0F3]">
      {shown.map((v) => <li key={v.id} className="flex items-center gap-2 px-2 py-1.5">
        <input aria-label={v.name + ' 번호'} inputMode="numeric" value={edits[v.id] ?? String(v.no)} disabled={busy}
          onChange={(e) => setEdits((x) => ({ ...x, [v.id]: e.target.value.replace(/\D/g, '').slice(0, 3) }))}
          onBlur={() => commit(v)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(v); } }}
          className="h-8 w-14 shrink-0 rounded-md border border-[#DDE1E7] text-center text-[13px] font-semibold tabular-nums outline-none focus:border-[#13406E]" />
        <span className="min-w-0 flex-1 truncate text-[13px]">{v.name}</span>
      </li>)}
      {!shown.length && <li className="px-2 py-3 text-center text-[12px] text-[#8A93A0]">없습니다</li>}
    </ul>
    <form onSubmit={add} className="flex gap-2">
      <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="새 거래처 이름" className={field} />
      <button type="submit" disabled={busy || !newName.trim()} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#13406E] px-3 text-[12.5px] font-medium text-[#13406E] disabled:opacity-40"><Plus className="h-3.5 w-3.5" />추가</button>
    </form>
    <p className="text-[11px] leading-4 text-[#8A93A0]">번호를 고치고 Enter. 이미 쓰는 번호로 바꾸면 두 거래처가 맞바꿉니다. 0번은 미정(미래 날짜만)입니다.</p>
    {msg && <p role="status" className="text-[12px] text-[#1F6B40]">{msg}</p>}
    {error && <p role="alert" className="text-[12px] text-[#B23B2E]">{error}</p>}
  </div>;
}

// ───────────────────────── 예정 확인 ─────────────────────────
function PlannedTab({ tick }) {
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => listPlanned().then(setItems).catch((err) => setError(friendlyError(err) || '불러오지 못했습니다.')), []);
  useEffect(() => { load(); }, [load, tick]);

  const confirmOne = async (item) => {
    setBusy(item.id); setError('');
    try { await confirmPlanned(item); queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] }); await load(); }
    catch (err) { setError(friendlyError(err) || '매입 확인을 저장하지 못했습니다.'); }
    finally { setBusy(null); }
  };
  const confirmDay = async (date, list) => {
    const ok = await confirmDialog({ title: `${formatDayKo(date)} 매입 예정 ${list.length}건을 모두 매입 확인할까요?`, description: '매입 확인한 품목은 부품 누적 수량에 들어갑니다.', confirmLabel: '모두 매입 확인' });
    if (!ok) return;
    setBusy('day:' + date); setError('');
    try { for (const it of list) await confirmPlanned(it); queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] }); await load(); }
    catch (err) { setError(friendlyError(err) || '일부를 저장하지 못했습니다.'); await load(); }
    finally { setBusy(null); }
  };

  const days = useMemo(() => {
    const map = new Map();
    for (const it of items || []) { if (!map.has(it.purchase_date)) map.set(it.purchase_date, []); map.get(it.purchase_date).push(it); }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }, [items]);

  if (!items) return <div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-[#13406E]" /></div>;
  return <div className="h-full space-y-3 overflow-y-auto p-3">
    {!days.length && <p className="py-10 text-center text-[12.5px] text-[#8A93A0]">매입 예정 품목이 없습니다.</p>}
    {days.map(([date, list]) => <section key={date} className="overflow-hidden rounded-xl border border-[#E6E8EC] bg-white">
      <div className="flex items-center gap-2 border-b border-[#EEF0F3] bg-[#FFF8EC] px-3 py-2">
        <span className="text-[12.5px] font-semibold text-[#8A5B12]">{formatDayKo(date)}</span>
        <span className="text-[11.5px] text-[#A5620C]">{list.length}건</span>
        <button type="button" disabled={busy !== null} onClick={() => confirmDay(date, list)} className="ml-auto rounded-md px-2 py-1 text-[11.5px] font-medium text-[#13406E] hover:bg-white disabled:opacity-50">{busy === 'day:' + date ? '확인 중…' : '모두 확인'}</button>
      </div>
      <ul className="divide-y divide-[#F0F2F5]">
        {list.map((it) => <li key={it.id} className="flex items-center gap-2 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{it.product_name || it.part_no || '품목'}</p>
            <p className="truncate text-[11.5px] text-[#6B7684]">{[it.vendor_name || '거래처 미정', it.part_no, '수량 ' + (it.quantity ?? 0)].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" disabled={busy !== null} onClick={() => confirmOne(it)} className="shrink-0 rounded-lg bg-[#13406E] px-2.5 py-1.5 text-[12px] font-medium text-white disabled:opacity-50">{busy === it.id ? '…' : '매입 확인'}</button>
        </li>)}
      </ul>
    </section>)}
    {error && <p role="alert" className="text-[12.5px] text-[#B23B2E]">{error}</p>}
  </div>;
}

// ───────────────────────── 양식 뽑기 ─────────────────────────
function LedgerTab({ tick }) {
  const today = calendarToday();
  const [days, setDays] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [colorInk, setColorInk] = useState(readColorInk());
  const [showPrice, setShowPrice] = useState(readShowUnitPrice());
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const [printed, setPrinted] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { listPurchaseDays().then(setDays).catch((err) => setError(friendlyError(err) || '날짜를 불러오지 못했습니다.')); }, [tick]);
  useEffect(() => { if (days && !selected.size && days.some((d) => d.date === today)) setSelected(new Set([today])); }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (d) => setSelected((s) => { const x = new Set(s); if (x.has(d)) x.delete(d); else x.add(d); return x; });
  const have = new Set((days || []).map((d) => d.date));
  const pick = (list) => setSelected(new Set(list.filter((d) => have.has(d))));
  const lastWeek = Array.from({ length: 7 }, (_, i) => addDays(today, -i));

  const cleanErr = (err, fallback) => String(err?.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '') || fallback;
  const run = async () => {
    setBusy('save'); setError(''); setResult(null); setPrinted(null);
    try {
      const res = await local.saveLedgerDays({ dates: [...selected], colorInk, showUnitPrice: showPrice });
      if (!res?.canceled) setResult(res);
    } catch (err) { setError(cleanErr(err, '엑셀을 만들지 못했습니다.')); }
    finally { setBusy(''); }
  };
  // 바로 인쇄: 저장 위치를 묻지 않고 기본 프린터로 보낸다
  const printNow = async () => {
    const printer = await local.defaultPrinter?.().catch(() => '');
    const days = [...selected].sort();
    const ok = await confirmDialog({
      title: `${days.length}일치 매입 양식을 인쇄할까요?`,
      description: `${days.map(formatDayKo).join(', ')}\n${printer ? `프린터: ${printer} (기본 프린터)` : '기본 프린터로 보냅니다.'}\n날짜마다 새 쪽에서 시작하고, 엑셀 양식과 같은 모양으로 거래 관리자가 직접 인쇄합니다.`,
      confirmLabel: '인쇄', cancelLabel: '취소',
    });
    if (!ok) return;
    setBusy('print'); setError(''); setResult(null); setPrinted(null);
    try { setPrinted({ ...(await local.printLedgerDays({ dates: days, colorInk, showUnitPrice: showPrice })), printer }); }
    catch (err) { setError(cleanErr(err, '인쇄하지 못했습니다.')); }
    finally { setBusy(''); }
  };
  const printOne = async (f) => {
    setBusy('print:' + f.path); setError('');
    try { setPrinted({ ...(await local.printLedgerDays({ dates: [f.date], colorInk, showUnitPrice: showPrice })) }); }
    catch (err) { setError(cleanErr(err, '인쇄하지 못했습니다.')); }
    finally { setBusy(''); }
  };

  if (!days) return <div className="flex h-full items-center justify-center">{error ? <p className="text-[12.5px] text-[#B23B2E]">{error}</p> : <Loader2 className="h-5 w-5 animate-spin text-[#13406E]" />}</div>;
  const chip = 'rounded-full border border-[#DDE1E7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#3F4954] hover:border-[#13406E] hover:text-[#13406E]';
  return <div className="flex h-full flex-col">
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip} onClick={() => pick([today])}>오늘</button>
        <button type="button" className={chip} onClick={() => pick([addDays(today, -1)])}>어제</button>
        <button type="button" className={chip} onClick={() => pick(lastWeek)}>최근 7일</button>
        <button type="button" className={chip} onClick={() => setSelected(new Set())}>선택 해제</button>
      </div>
      {!days.length && <p className="py-10 text-center text-[12.5px] text-[#8A93A0]">매입 기록이 없습니다.</p>}
      <ul className="overflow-hidden rounded-xl border border-[#E6E8EC] bg-white">
        {days.slice(0, limit).map((d) => <li key={d.date} className="border-b border-[#F0F2F5] last:border-0">
          <label className={cn('flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-[#F8FAFC]', selected.has(d.date) && 'bg-[#F4F8FC]')}>
            <input type="checkbox" checked={selected.has(d.date)} onChange={() => toggle(d.date)} className="h-4 w-4 accent-[#13406E]" />
            <span className="text-[13px] font-medium tabular-nums">{formatDayKo(d.date)}</span>
            <span className="text-[11.5px] text-[#8A93A0]">{d.date.slice(0, 4)}</span>
            {d.date > today && <span className="rounded bg-amber-100 px-1.5 text-[10.5px] font-semibold text-amber-900">예정</span>}
            <span className="ml-auto text-[12px] tabular-nums text-[#6B7684]">{d.count}건</span>
          </label>
        </li>)}
      </ul>
      {days.length > limit && <button type="button" onClick={() => setLimit((n) => n + 60)} className="w-full rounded-lg py-1.5 text-[12px] text-[#13406E] hover:bg-white">이전 날짜 더 보기</button>}
      {result && <div role="status" className="rounded-xl border border-[#CFE6D8] bg-[#F1FAF4] px-3 py-2.5 text-[12.5px] text-[#1F6B40]">
        <p className="font-semibold">양식 {result.files.length}개를 저장했습니다.</p>
        <ul className="mt-1 space-y-0.5">{result.files.map((f) => <li key={f.path} className="flex items-center gap-2">
          <span className="tabular-nums">{formatDayKo(f.date)} · {f.count}건</span>
          <button type="button" onClick={() => local.openSaved(f.path)} className="ml-auto font-medium underline">열기</button>
          {local.printLedgerDays && <button type="button" disabled={Boolean(busy)} onClick={() => printOne(f)} className="inline-flex items-center gap-0.5 font-medium underline disabled:opacity-50"><Printer className="h-3 w-3" />{busy === 'print:' + f.path ? '보내는 중…' : '인쇄'}</button>}
        </li>)}</ul>
        <button type="button" onClick={() => local.openSaved(result.files[0]?.path || result.folder, { reveal: true })} className="mt-1.5 inline-flex items-center gap-1 font-medium underline"><FolderOpen className="h-3.5 w-3.5" />저장한 폴더 보기</button>
        {result.empty?.length > 0 && <p className="mt-1 text-[#8A5B12]">기록이 없어 건너뛴 날: {result.empty.map(formatDayKo).join(', ')}</p>}
      </div>}
      {printed && <div role="status" className="rounded-xl border border-[#CFE6D8] bg-[#F1FAF4] px-3 py-2.5 text-[12.5px] text-[#1F6B40]">
        <p className="flex items-center gap-1.5 font-semibold"><Printer className="h-4 w-4" />{printed.files.length}일치를 프린터로 보냈습니다.</p>
        {printed.files.length > 0 && <p className="mt-0.5 tabular-nums">{printed.files.map((f) => formatDayKo(f.date)).join(', ')}{printed.printer ? ` · ${printed.printer}` : ''}</p>}
        {printed.empty?.length > 0 && <p className="mt-1 text-[#8A5B12]">기록이 없어 건너뛴 날: {printed.empty.map(formatDayKo).join(', ')}</p>}
      </div>}
      {error && <p role="alert" className="rounded-xl border border-[#F3D2CE] bg-[#FDF3F2] px-3 py-2 text-[12.5px] text-[#B23B2E]">{error}</p>}
    </div>
    <footer className="shrink-0 space-y-2 border-t border-[#E6E8EC] bg-white p-3">
      <div className="flex gap-3 text-[12px] text-[#3F4954]">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={colorInk} onChange={(e) => setColorInk(e.target.checked)} className="accent-[#13406E]" />컬러 인쇄</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} className="accent-[#13406E]" />단가 표시</label>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={run} disabled={!selected.size || Boolean(busy)} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#13406E] bg-white text-[13px] font-semibold text-[#13406E] transition hover:bg-[#EEF3F9] disabled:opacity-40">
          {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {selected.size ? `${selected.size}일치 엑셀 저장` : '엑셀 저장'}
        </button>
        {local.printLedgerDays && <button type="button" onClick={printNow} disabled={!selected.size || Boolean(busy)} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#13406E] text-[13px] font-semibold text-white transition hover:bg-[#0F3358] disabled:opacity-40">
          {busy === 'print' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
          {busy === 'print' ? '인쇄 보내는 중…' : selected.size ? `${selected.size}일치 바로 인쇄` : '바로 인쇄'}
        </button>}
      </div>
      {!selected.size && <p className="text-center text-[11px] text-[#8A93A0]">위에서 날짜를 고르세요.</p>}
      {selected.size > 1 && <p className="text-center text-[11px] text-[#8A93A0]">날짜마다 따로. 저장은 고른 폴더에, 인쇄는 기본 프린터로.</p>}
    </footer>
  </div>;
}
