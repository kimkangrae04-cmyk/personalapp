import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, X } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { cleanOemList, moveItem, savePartOem, usePartOems, withOem } from '@/lib/part-oem';

const SEP = /[,，、\n]/;
const iconBtn = 'flex h-7 w-7 items-center justify-center rounded-md text-[#5C6672] transition hover:bg-[#EEF3F9] hover:text-[#13406E] disabled:opacity-30 disabled:hover:bg-transparent';

/**
 * 부품의 정품(OEM) 부품 번호 목록. 맨 위 번호가 대표 번호로 목록·카드에 보이고,
 * 위·아래 화살표로 순서를 바꿉니다. 검색은 모든 번호로 됩니다.
 * 번호를 쓰고 쉼표(,)나 Enter를 누르면 화면에 바로 추가되고 다음 번호를 이어서 쓸 수 있으며,
 * 저장은 입력이 잠시 멈추면 한 번에 합니다(입력 칸이 잠기지 않도록).
 */
export default function OemNumbersEditor({ part }) {
  const oems = usePartOems();
  const stored = oems.get(part.key);
  const list = withOem(part, stored).oem_numbers;
  const [local, setLocal] = useState(null); // 저장 전 화면 목록
  const shown = local ?? list;
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(null), timer = useRef(null), busy = useRef(false);
  const latest = useRef({ stored, part });
  latest.current = { stored, part };
  const listKey = JSON.stringify(list);
  useEffect(() => { if (local && JSON.stringify(local) === listKey) setLocal(null); }, [local, listKey]);

  const flush = async () => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    if (busy.current) { timer.current = setTimeout(flush, 300); return; }
    const next = pending.current;
    pending.current = null; busy.current = true; setSaving(true); setError('');
    try { const { stored: s, part: p } = latest.current; await savePartOem(p.key, next, s, p.item_oem_numbers || []); }
    catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); setLocal(null); }
    finally { busy.current = false; setSaving(false); }
  };
  useEffect(() => () => { if (pending.current) flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (next, delay = 700) => {
    setLocal(next);
    pending.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  };
  // 쉼표(, ，、)·줄바꿈을 치면 그 앞까지를 번호로 등록하고 다음 번호를 이어서 입력한다.
  const commit = (values, rest = '') => {
    const next = cleanOemList([...shown, ...values]);
    setDraft(rest);
    if (next.length !== shown.length) change(next);
  };
  const add = () => commit(draft.split(SEP));
  const type = (text) => {
    if (!SEP.test(text)) { setDraft(text); return; }
    const parts = text.split(SEP);
    const rest = parts.pop();
    commit(parts, rest.trimStart());
  };

  return <div className="space-y-2">
    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#5C6672]">정품(OEM) 부품 번호 <span className="font-normal text-[#8A93A0]">· 맨 위가 대표 번호</span>{(saving || local) && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#13406E]" />}</div>
    {shown.length > 0 ? <ol className="divide-y divide-[#EEF0F3] overflow-hidden rounded-xl border border-[#E6E8EC] bg-white">
      {shown.map((number, index) => <li key={number} className="flex items-center gap-2 px-3 py-1.5">
        <span className={'w-9 shrink-0 text-center text-[11px] font-semibold ' + (index === 0 ? 'rounded bg-[#13406E] py-0.5 text-white' : 'text-[#98A1AC]')}>{index === 0 ? '대표' : index + 1}</span>
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium tabular-nums">{number}</span>
        <button type="button" className={iconBtn} disabled={index === 0} onClick={() => change(moveItem(shown, index, -1), 0)} aria-label={`${number} 위로`} title="위로 (맨 위가 대표)"><ArrowUp className="h-4 w-4" /></button>
        <button type="button" className={iconBtn} disabled={index === shown.length - 1} onClick={() => change(moveItem(shown, index, 1), 0)} aria-label={`${number} 아래로`} title="아래로"><ArrowDown className="h-4 w-4" /></button>
        <button type="button" className={iconBtn + ' hover:text-[#B23B2E]'} onClick={() => change(shown.filter((_, i) => i !== index), 0)} aria-label={`${number} 삭제`} title="삭제"><X className="h-4 w-4" /></button>
      </li>)}
    </ol> : <p className="rounded-xl border border-dashed border-[#DDE1E7] bg-white px-3 py-2.5 text-[13px] text-[#8A93A0]">등록된 정품 번호가 없습니다.</p>}
    <div className="flex gap-2">
      <input value={draft} onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }}
        onBlur={() => { if (draft.trim()) add(); flush(); }}
        placeholder={shown.length ? '다른 정품 번호 추가 (쉼표로 이어서 입력)' : '정품(OEM) 부품 번호 · 쉼표로 여러 개'} aria-label="정품 부품 번호 추가"
        className="h-10 min-w-0 flex-1 rounded-lg border border-[#DDE1E7] bg-white px-3 text-[13.5px] outline-none focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10" />
      <button type="button" disabled={!draft.trim()} onMouseDown={(e) => e.preventDefault()} onClick={add} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#13406E] px-3 text-[13px] font-medium text-[#13406E] disabled:opacity-40"><Plus className="h-4 w-4" />추가</button>
    </div>
    <p className="text-[11.5px] text-[#8A93A0]">번호를 쓰고 쉼표(,)나 Enter를 누르면 등록되고 다음 번호를 바로 이어서 쓸 수 있습니다. 목록·카드에는 대표 번호만 보이고, 검색은 모든 번호로 됩니다.</p>
    {error && <p role="alert" className="text-[12px] text-[#B23B2E]">{error}</p>}
  </div>;
}
