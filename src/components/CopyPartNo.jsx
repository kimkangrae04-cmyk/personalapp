import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    // 클립보드 권한이 막힌 환경(오래된 브라우저 등) 대비
    const area = document.createElement('textarea');
    area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
    document.body.appendChild(area); area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

/** 품번 칩: 누르면 클립보드에 복사하고 잠깐 '복사됨'을 보여 준다. (부모 행·카드의 클릭으로 번지지 않는다) */
export default function CopyPartNo({ value, size = 'md', className = '' }) {
  const [state, setState] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value) return <span className={'text-[#98A1AC] ' + className}>품번 없음</span>;
  const copy = async (event) => {
    event.stopPropagation();
    event.preventDefault();
    const ok = await copyText(value);
    setState(ok ? 'done' : 'fail');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(''), 1400);
  };
  const big = size === 'lg';
  return <button type="button" onClick={copy} onKeyDown={(e) => e.stopPropagation()} title="눌러서 품번 복사" aria-label={`품번 ${value} 복사`}
    className={'group inline-flex max-w-full items-center gap-1.5 rounded-md border tabular-nums transition ' + (big ? 'px-2 py-0.5 text-[15px] font-bold ' : 'px-2 py-0.5 text-[13.5px] font-semibold ')
      + (state === 'done' ? 'border-[#22C55E] bg-[#F0FDF4] text-[#15803D] ' : state === 'fail' ? 'border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] ' : 'border-[#CFDCEA] bg-[#F3F7FB] text-[#13406E] hover:border-[#13406E] hover:bg-[#E6EEF7] active:scale-[0.98] ')
      + className}>
    <span className="truncate">{value}</span>
    {state === 'done' ? <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium"><Check className="h-3.5 w-3.5" />복사됨</span>
      : state === 'fail' ? <span className="shrink-0 text-[11px] font-medium">복사 실패</span>
      : <Copy className="h-3.5 w-3.5 shrink-0 opacity-50 transition group-hover:opacity-100" />}
  </button>;
}
