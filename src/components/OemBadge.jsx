import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { OEM_BADGE_HINT, hasOemBadge, setOemBadge, usePartBadges } from '@/lib/part-badges';

/** OEM 배지(1티어 · 정품급 품질) */
export function OemBadge({ className = '', size = 'sm' }) {
  return <span title={OEM_BADGE_HINT} aria-label={OEM_BADGE_HINT}
    className={'inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#0E7C66] font-bold leading-4 tracking-wide text-white ' + (size === 'lg' ? 'px-2 py-0.5 text-[12.5px]' : 'py-0.5 pl-1 pr-1.5 text-[10.5px]') + ' ' + className}>
    <ShieldCheck className={size === 'lg' ? 'h-4 w-4' : 'h-3 w-3'} strokeWidth={2.4} />OEM
  </span>;
}

export function OemBadgeByKey({ partKey, className, size }) {
  const map = usePartBadges();
  return hasOemBadge(map.get(partKey)) ? <OemBadge className={className} size={size} /> : null;
}

/** 켜기/끄기 칸(체크 상자 모양) */
export function OemBadgeToggle({ checked, onChange, disabled, busy, note }) {
  return <label className={'inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px] transition ' + (checked ? 'border-[#0E7C66] bg-[#E8F5F1] text-[#0B5E4E]' : 'border-[#DDE1E7] bg-white text-[#5C6672] hover:border-[#0E7C66]') + (disabled ? ' pointer-events-none opacity-50' : '')}>
    <input type="checkbox" checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#0E7C66]" />
    <OemBadge />
    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
    {note && <span className="text-[11px] text-[#A5620C]">{note}</span>}
  </label>;
}

/** 부품 편집: 바로 저장 */
export function PartOemBadgeEditor({ part }) {
  const map = usePartBadges();
  const stored = map.get(part.key);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toggle = async (on) => {
    setBusy(true); setError('');
    try { await setOemBadge(part.key, on, stored); }
    catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-1">
    <div className="text-[12.5px] font-semibold text-[#5C6672]">배지</div>
    <OemBadgeToggle checked={hasOemBadge(stored)} onChange={toggle} disabled={busy} busy={busy} />
    {error && <p role="alert" className="text-[12px] text-[#B23B2E]">{error}</p>}
  </div>;
}

/**
 * 매입 입력 · 매입 수정의 품목 하나에 붙는 OEM 배지 칸. item.oem_badge 가 없으면(손대지 않음) 저장하지 않는다.
 * partKeyOf(item): 이 품목의 부품 키(없으면 '')
 */
export function ItemOemBadgeInput({ item, partKeyOf, onChange, className = '' }) {
  const map = usePartBadges();
  const key = partKeyOf(item);
  const stored = key ? hasOemBadge(map.get(key)) : false;
  const value = item.oem_badge ?? stored;
  return <div className={className}>
    <OemBadgeToggle checked={value} onChange={onChange} disabled={!key} note={item.oem_badge !== undefined && item.oem_badge !== stored ? '· 저장할 때 반영' : ''} />
  </div>;
}
