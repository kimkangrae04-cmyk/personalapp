import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, History, Loader2, Pencil, ShieldAlert, ShieldOff } from 'lucide-react';
import { confirmDialog } from '@/lib/confirm-dialog';
import { friendlyError } from '@/lib/format';
import { OemBadge } from '@/components/OemBadge';
import { HAZARD_MIN_REASON, HAZARD_NAME, flagStripe, reasonLength, removePartHazard, savePartHazard, usePartFlags, usePartHazards } from '@/lib/part-flags';

/** 날짜·시각(한국 시간) */
export function fmtAt(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}` + (withTime ? ` ${p.hour === '24' ? '00' : p.hour}:${p.minute}` : '');
}

/** 역삼각형 경고 아이콘(반품 주의) */
export function InvertedWarning({ className = 'h-4 w-4' }) {
  return <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M2.6 4.2h18.8a1 1 0 0 1 .87 1.5l-9.4 15.6a1 1 0 0 1-1.72 0L1.73 5.7a1 1 0 0 1 .87-1.5Z" fill="#F5B800" stroke="#B07A00" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M12 7.6v5.6" stroke="#3B2A00" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="12" cy="16.3" r="1.25" fill="#3B2A00" />
  </svg>;
}

// 아이콘에 마우스를 올리면 뜨는 작은 창. 창 안으로 마우스를 옮겨도 닫히지 않아 링크를 누를 수 있다. 눌러도 열린다(터치 화면).
function HoverPop({ label, icon, children, tone }) {
  const [pos, setPos] = useState(null);
  const anchor = useRef(null), timer = useRef(null);
  const open = () => {
    clearTimeout(timer.current);
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(300, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - 8));
    const below = r.bottom + 6 + 220 < window.innerHeight;
    setPos({ left, width, ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
  };
  const close = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setPos(null), 180); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!pos) return undefined;
    const hide = () => setPos(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [pos]);
  const stop = (e) => e.stopPropagation();
  return <span ref={anchor} className="inline-flex shrink-0" onMouseEnter={open} onMouseLeave={close}>
    <button type="button" aria-label={label} aria-expanded={Boolean(pos)}
      onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); }} onKeyDown={stop}
      onClick={(e) => { e.stopPropagation(); if (pos) setPos(null); else open(); }}
      className="inline-flex rounded-full p-0.5 hover:bg-black/5 focus:outline focus:outline-2 focus:outline-[#13406E]">{icon}</button>
    {pos && createPortal(<div role="tooltip" style={{ position: 'fixed', zIndex: 200, ...pos }}
      onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={close} onClick={stop} onPointerDown={stop} onMouseDown={(e) => e.preventDefault()}
      className={'rounded-xl border bg-white p-3 text-left text-[12.5px] shadow-[0_12px_32px_rgba(16,32,54,0.18)] ' + (tone === 'red' ? 'border-[#F3C4BF]' : 'border-[#F0D9A0]')}>
      {children}
    </div>, document.body)}
  </span>;
}

function ReturnDates({ dates, onNavigate }) {
  return <div className="mt-1.5 flex flex-wrap gap-1">
    {dates.map((d) => <Link key={d} to={'/returns?date=' + d} onClick={onNavigate} className="rounded-md border border-[#E8D49C] bg-[#FFF8E1] px-1.5 py-0.5 text-[12px] font-medium tabular-nums text-[#7A5600] underline-offset-2 hover:underline">{d}</Link>)}
  </div>;
}

/** 부품 이름 옆에 붙는 경고 아이콘(빨강: 위험 품목 · 노랑: 반품 이력). flags: usePartFlags()(key) 결과 */
export function PartFlagIcons({ flags, className = '', labeled = false }) {
  if (!flags?.level && !flags?.oem && !flags?.cautions?.length) return null;
  return <span className={'inline-flex flex-wrap items-center gap-0.5 align-middle ' + className}>
    {flags.oem && <OemBadge className="mr-0.5" />}
    {flags.hazard && <HoverPop tone="red" label={HAZARD_NAME + ' · 주문 불가'} icon={labeled ? <span className="inline-flex items-center gap-1 rounded-md bg-[#D93025] py-0.5 pl-1 pr-1.5 text-[11px] font-semibold leading-4 text-white"><AlertCircle className="h-3.5 w-3.5" strokeWidth={2.4} />{HAZARD_NAME}</span> : <AlertCircle className="h-[18px] w-[18px] fill-[#D93025] text-white" strokeWidth={2.4} />}>
      <p className="font-semibold text-[#B3261E]">{HAZARD_NAME} · 주문 불가</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-[#16202A]">{flags.hazard.reason}</p>
      <p className="mt-1.5 text-[11.5px] text-[#8A93A0]">사유 작성 {fmtAt(flags.hazard.reason_at)}</p>
    </HoverPop>}
    {flags.cautions?.length > 0 && <HoverPop tone="yellow" label="부품 주의사항" icon={labeled ? <span className="inline-flex items-center gap-1 rounded-md border border-[#E7B44F] bg-[#FFF1CF] py-0.5 pl-1 pr-1.5 text-[11px] font-semibold leading-4 text-[#7A4B00]"><AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.4} />주의</span> : <AlertTriangle className="h-[18px] w-[18px] fill-[#FFD66B] text-[#9A5B00]" strokeWidth={2.2} />}>
      {flags.cautions.map(({ group, label }) => <div key={group.id} className="mb-2 last:mb-0">
        <p className="font-semibold text-[#7A4B00]">부품 주의 · {group.name}{label && <b className="ml-1 rounded bg-[#FFE7AE] px-1 text-[#4A2F00]">{label}</b>}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[#16202A]">{group.note}</p>
        {group.parts.length > 1 && <p className="mt-1 text-[11.5px] text-[#6B5A3E]">같은 묶음: {group.parts.map((p) => (p.part_no || p.product_name) + (p.label ? ` (${p.label})` : '')).join(', ')}</p>}
      </div>)}
    </HoverPop>}
    {flags.returns.length > 0 && <HoverPop tone="yellow" label={`반품 이력이 있습니다 (${flags.returns.length}회)`} icon={<InvertedWarning className="h-[18px] w-[18px]" />}>
      <p className="font-semibold text-[#7A5600]">반품 이력이 있습니다 <span className="font-normal text-[#8A93A0]">· {flags.returns.length}회</span></p>
      <ReturnDates dates={flags.returns} />
      <p className="mt-1.5 text-[11px] text-[#8A93A0]">날짜를 누르면 그날 반품 내역으로 갑니다.</p>
    </HoverPop>}
  </span>;
}

/** key 만 알 때 쓰는 아이콘 */
export function PartFlagIconsByKey({ partKey, className, labeled = true }) {
  const flagsOf = usePartFlags();
  return <PartFlagIcons flags={flagsOf(partKey)} className={className} labeled={labeled} />;
}

/** 버튼 안(목록 후보 등)에서 key 로 쓰는 정적 표시 */
export function PartFlagBadgesByKey({ partKey, className }) {
  const flagsOf = usePartFlags();
  return <PartFlagBadges flags={flagsOf(partKey)} className={className} />;
}

/** 표의 행 색 띠(위험 품목 빨강 · 반품 주의 노랑) */
export function useFlagStripe() {
  const flagsOf = usePartFlags();
  return (key) => flagStripe(flagsOf(key).level);
}

/** 부품 상세(보기): 위험 품목 · 반품 이력 안내 */
export function PartFlagNotice({ partKey, onNavigate }) {
  const flags = usePartFlags()(partKey);
  if (!flags.level) return null;
  return <div className="space-y-2">
    {flags.hazard && <section className="rounded-xl border-2 border-[#D93025] bg-[#FFF6F5] p-4">
      <h3 className="flex items-center gap-1.5 font-semibold text-[#B3261E]"><AlertCircle className="h-5 w-5 fill-[#D93025] text-white" strokeWidth={2.4} />{HAZARD_NAME} · 주문 불가</h3>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-[13.5px] text-[#16202A]">{flags.hazard.reason}</p>
      <p className="mt-1.5 text-[12px] text-[#8A93A0]">사유 작성 {fmtAt(flags.hazard.reason_at)}{flags.hazard.registered_at && flags.hazard.registered_at !== flags.hazard.reason_at ? ` · 처음 등록 ${fmtAt(flags.hazard.registered_at)}` : ''}</p>
    </section>}
    {flags.returns.length > 0 && <section className="rounded-xl border-2 border-[#E8A600] bg-[#FFFBEF] p-4">
      <h3 className="flex items-center gap-1.5 font-semibold text-[#7A5600]"><InvertedWarning className="h-5 w-5" />반품 이력이 있습니다 <span className="text-[13px] font-normal text-[#8A93A0]">· {flags.returns.length}회</span></h3>
      <ReturnDates dates={flags.returns} onNavigate={onNavigate} />
    </section>}
  </div>;
}

/** 부품 편집: 위험 품목 등록 · 사유 수정 · 해제 */
export function PartHazardEditor({ part }) {
  const hazards = usePartHazards();
  const hazard = hazards.get(part.key) || null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const len = reasonLength(draft);
  const enough = len >= HAZARD_MIN_REASON;

  const start = () => { setDraft(hazard?.reason || ''); setEditing(true); setError(''); };
  const save = async () => {
    if (!enough) { setError(`사유를 ${HAZARD_MIN_REASON}자 이상 적어 주세요.`); return; }
    setBusy(true); setError('');
    try { await savePartHazard(part.key, draft, hazard); setEditing(false); }
    catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  const release = async () => {
    if (!(await confirmDialog({ tone: 'warning', title: `${HAZARD_NAME}에서 해제할까요?`, description: '빨간 테두리가 없어지고 다시 매입(주문)할 수 있게 됩니다. 적어 둔 사유도 함께 지워집니다.', confirmLabel: '해제' }))) return;
    setBusy(true); setError('');
    try { await removePartHazard(hazard); setEditing(false); }
    catch (err) { setError(friendlyError(err) || '해제하지 못했습니다.'); }
    finally { setBusy(false); }
  };

  return <section className={'rounded-xl border p-4 ' + (hazard ? 'border-2 border-[#D93025] bg-[#FFF6F5]' : 'border-[#E6E8EC]')}>
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="flex items-center gap-1.5 font-semibold">{hazard ? <AlertCircle className="h-5 w-5 fill-[#D93025] text-white" strokeWidth={2.4} /> : <ShieldAlert className="h-5 w-5 text-[#8A93A0]" />}{HAZARD_NAME}</h3>
      <span className="text-[12px] text-[#8A93A0]">빨간 테두리 · 등록하면 이 부품은 매입(주문)할 수 없습니다</span>
      {!editing && <div className="ml-auto flex gap-2">
        {hazard ? <>
          <button type="button" onClick={start} className="inline-flex items-center gap-1 rounded-lg border border-[#D93025] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#B3261E] hover:bg-[#FDECEA]"><Pencil className="h-3.5 w-3.5" />사유 수정</button>
          <button type="button" disabled={busy} onClick={release} className="inline-flex items-center gap-1 rounded-lg border border-[#DDE1E7] bg-white px-3 py-1.5 text-[12.5px] text-[#5C6672] hover:bg-[#F5F7FA] disabled:opacity-50"><ShieldOff className="h-3.5 w-3.5" />해제</button>
        </> : <button type="button" onClick={start} className="inline-flex items-center gap-1 rounded-lg border border-[#D93025] px-3 py-1.5 text-[12.5px] font-medium text-[#B3261E] hover:bg-[#FDECEA]"><ShieldAlert className="h-3.5 w-3.5" />{HAZARD_NAME}으로 등록</button>}
      </div>}
    </div>

    {hazard && !editing && <div className="mt-2">
      <p className="whitespace-pre-wrap break-words text-[13.5px] text-[#16202A]">{hazard.reason}</p>
      <p className="mt-1 text-[12px] text-[#8A93A0]">사유 작성 {fmtAt(hazard.reason_at)}{hazard.registered_at && hazard.registered_at !== hazard.reason_at ? ` · 처음 등록 ${fmtAt(hazard.registered_at)}` : ''}</p>
      {hazard.history.length > 0 && <div className="mt-2">
        <button type="button" onClick={() => setShowHistory((v) => !v)} className="inline-flex items-center gap-1 text-[12px] text-[#6B7684] underline"><History className="h-3.5 w-3.5" />이전 사유 {hazard.history.length}개 {showHistory ? '접기' : '보기'}</button>
        {showHistory && <ol className="mt-1.5 space-y-1.5">{[...hazard.history].reverse().map((h, i) => <li key={i} className="rounded-lg bg-white px-3 py-2 text-[12.5px] ring-1 ring-[#F3D2CE]"><p className="whitespace-pre-wrap break-words text-[#3F4954]">{h.reason}</p><p className="mt-0.5 text-[11px] text-[#98A1AC]">{fmtAt(h.at)} 작성</p></li>)}</ol>}
      </div>}
    </div>}

    {editing && <div className="mt-3 space-y-2">
      <label className="block text-[12.5px] font-semibold text-[#3F4954]">사유 <span className="font-normal text-[#B3261E]">· 필수, {HAZARD_MIN_REASON}자 이상</span>
        <textarea autoFocus rows={3} value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} placeholder="예: 2026년 11월 납품분부터 규격이 달라 장착 불가. 같은 품번으로 들어와도 사용하지 말 것."
          className="mt-1 w-full rounded-lg border border-[#DDE1E7] bg-white px-3 py-2 text-[13.5px] font-normal text-[#16202A] outline-none focus:border-[#D93025] focus:ring-2 focus:ring-[#D93025]/10" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className={'text-[12px] tabular-nums ' + (enough ? 'text-[#2E7D4F]' : 'text-[#B3261E]')}>{len}자 / 최소 {HAZARD_MIN_REASON}자{!enough && ` · ${HAZARD_MIN_REASON - len}자 더 적어 주세요`}</span>
        <div className="ml-auto flex gap-2">
          <button type="button" disabled={busy} onClick={() => { setEditing(false); setError(''); }} className="rounded-lg border border-[#DDE1E7] bg-white px-3 py-1.5 text-[12.5px] text-[#3F4954] hover:bg-[#F5F7FA]">취소</button>
          <button type="button" disabled={busy || !enough || (hazard && draft.trim() === hazard.reason)} onClick={save} className="inline-flex items-center gap-1 rounded-lg bg-[#D93025] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#B3261E] disabled:opacity-40">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{hazard ? '사유 저장' : '위험 품목으로 등록'}</button>
        </div>
      </div>
    </div>}
    {error && <p role="alert" className="mt-2 text-[12.5px] text-[#B23B2E]">{error}</p>}
  </section>;
}

/** 버튼 안에서 쓰는 정적 표시(후보 목록 등): 마우스를 올리면 설명이 뜬다 */
export function PartFlagBadges({ flags, className = '' }) {
  if (!flags?.level && !flags?.oem && !flags?.cautions?.length) return null;
  return <span className={'flex flex-wrap items-center gap-1 ' + className}>
    {flags.oem && <OemBadge />}
    {flags.hazard && <span title={HAZARD_NAME + ' · 주문 불가\n' + flags.hazard.reason} className="inline-flex items-center gap-1 rounded-md bg-[#D93025] px-1.5 py-0.5 text-[11px] font-semibold text-white"><AlertCircle className="h-3.5 w-3.5" strokeWidth={2.4} />{HAZARD_NAME} · 주문 불가</span>}
    {flags.cautions?.length > 0 && <span title={flags.cautions.map(({ group, label }) => `주의 · ${group.name}${label ? ` (${label})` : ''}\n${group.note}`).join('\n\n')} className="inline-flex items-center gap-1 rounded-md border border-[#E7B44F] bg-[#FFF1CF] px-1.5 py-0.5 text-[11px] font-semibold text-[#7A4B00]"><AlertTriangle className="h-3.5 w-3.5" />주의{flags.cautions[0].label ? ` · ${flags.cautions[0].label}` : ''}</span>}
    {flags.returns.length > 0 && <span title={'반품 이력이 있습니다\n' + flags.returns.join(', ')} className="inline-flex items-center gap-1 rounded-md bg-[#FFF3C4] px-1.5 py-0.5 text-[11px] font-semibold text-[#7A5600]"><InvertedWarning className="h-3.5 w-3.5" />반품 이력 {flags.returns.length}회</span>}
  </span>;
}

/** 매입 입력 줄 아래 한 줄 안내(위험 품목이면 저장할 수 없다는 것까지). 표시할 것이 없으면 아무것도 그리지 않는다. */
export function ItemFlagRow({ partKey, className = '' }) {
  const flags = usePartFlags()(partKey || '');
  if (!partKey || !flags.level) return null;
  return <div className={'flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] ' + (flags.hazard ? 'bg-[#FFF6F5] text-[#B3261E] ring-1 ring-[#F3C4BF]' : 'bg-[#FFFBEF] text-[#7A5600] ring-1 ring-[#F0D9A0]') + ' ' + className}>
    <PartFlagIcons flags={flags} labeled />
    {flags.hazard ? <span className="font-medium">이 품목은 위험 품목으로 등록되었습니다. 주문이 불가합니다.</span> : <span>반품 이력이 있는 부품입니다 ({flags.returns.length}회).</span>}
  </div>;
}
