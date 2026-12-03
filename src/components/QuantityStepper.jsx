import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Minus, Plus } from 'lucide-react';
import { friendlyError } from '@/lib/format';

const toNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const fmt = (n) => String(Math.round(n * 1000) / 1000);

/**
 * 표 안에서 바로 고치는 수량: − / + 를 누르거나 숫자를 고치면 잠깐 뒤 자동 저장된다.
 * onSave(quantity) 는 Promise. 실패하면 원래 값으로 돌아간다.
 */
export default function QuantityStepper({ value, onSave, label = '수량' }) {
  const saved = toNum(value) || 0;
  const [text, setText] = useState(fmt(saved));
  const [state, setState] = useState(''); // '' | saving | done | error
  const [error, setError] = useState('');
  const timer = useRef(null), doneTimer = useRef(null), last = useRef(saved);
  useEffect(() => { if (state !== 'saving') { setText(fmt(saved)); last.current = saved; } }, [saved]);
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(doneTimer.current); }, []);

  const commit = async (raw) => {
    clearTimeout(timer.current);
    const n = toNum(raw);
    if (String(raw).trim() === '' || Number.isNaN(n) || n < 0) { setText(fmt(last.current)); return; }
    if (n === last.current) return;
    setState('saving'); setError('');
    try {
      await onSave(n);
      last.current = n; setText(fmt(n)); setState('done');
      clearTimeout(doneTimer.current); doneTimer.current = setTimeout(() => setState(''), 1200);
    } catch (err) {
      setText(fmt(last.current)); setState('error'); setError(friendlyError(err) || '저장하지 못했습니다.');
    }
  };
  const later = (next) => { setText(next); clearTimeout(timer.current); timer.current = setTimeout(() => commit(next), 700); };
  const step = (d) => { const cur = toNum(text); const base = Number.isNaN(cur) ? last.current : cur; later(fmt(Math.max(0, base + d))); };

  const btn = 'flex h-7 w-7 items-center justify-center rounded-md border border-[#DDE1E7] bg-white text-[#13406E] hover:border-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-40';
  return <div className="inline-flex flex-col items-end gap-0.5">
    <div className="inline-flex items-center gap-1">
      <button type="button" aria-label={label + ' 1 줄이기'} disabled={state === 'saving' || toNum(text) <= 0} onClick={() => step(-1)} className={btn}><Minus className="h-3.5 w-3.5" /></button>
      <input aria-label={label} inputMode="decimal" value={text}
        onChange={(e) => later(e.target.value.replace(/[^\d.]/g, ''))}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(e.currentTarget.value); } if (e.key === 'Escape') { clearTimeout(timer.current); setText(fmt(last.current)); } }}
        className={'h-7 w-14 rounded-md border bg-white px-1.5 text-right text-[13.5px] tabular-nums outline-none focus:border-[#13406E] ' + (state === 'error' ? 'border-[#DC2626]' : state === 'done' ? 'border-[#22C55E]' : 'border-[#DDE1E7]')} />
      <button type="button" aria-label={label + ' 1 늘리기'} disabled={state === 'saving'} onClick={() => step(1)} className={btn}><Plus className="h-3.5 w-3.5" /></button>
    </div>
    <span className="h-3.5 text-[10.5px] leading-3">
      {state === 'saving' ? <span className="inline-flex items-center gap-0.5 text-[#8A93A0]"><Loader2 className="h-3 w-3 animate-spin" />저장 중</span>
        : state === 'done' ? <span className="inline-flex items-center gap-0.5 text-[#15803D]"><Check className="h-3 w-3" />저장됨</span>
        : state === 'error' ? <span className="text-[#B91C1C]" title={error}>저장 실패</span> : null}
    </span>
  </div>;
}
