import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { friendlyError, num } from '@/lib/format';
import { cleanNeed, savePartNeeds, usePartNeeds } from '@/lib/part-stock-need';

/** 부품 상세(보기)용: 저장된 필요 수량 */
export function useNeedOf(partKey) {
  return usePartNeeds().get(partKey)?.quantity;
}
export const formatNeed = (q) => (q === undefined || q === null || q === '' ? '' : num(q) + '개');

/** 부품 편집: 필요 수량(정기 재고 점검 양식의 '필요 재고') */
export default function PartNeedEditor({ part }) {
  const stored = usePartNeeds().get(part.key)?.quantity;
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const value = draft ?? String(stored ?? '');
  const dirty = draft !== null && String(cleanNeed(draft)) !== String(stored ?? '');
  const save = async () => {
    setBusy(true); setError(''); setSaved(false);
    try { await savePartNeeds([{ key: part.key, quantity: draft }]); setDraft(null); setSaved(true); }
    catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-1">
    <div className="text-[12.5px] font-semibold text-[#5C6672]">필요 수량 <span className="font-normal text-[#8A93A0]">· 정기 재고 점검 양식의 필요 재고</span></div>
    <form onSubmit={(e) => { e.preventDefault(); if (dirty) save(); }} className="flex items-center gap-2">
      <input type="number" min="0" step="any" inputMode="decimal" value={value} onChange={(e) => { setDraft(e.target.value); setSaved(false); }} placeholder="미정" aria-label="필요 수량"
        className="h-9 w-28 rounded-lg border border-[#DDE1E7] bg-white px-3 text-right text-[13.5px] tabular-nums outline-none focus:border-[#13406E]" />
      <span className="text-[12.5px] text-[#6B7684]">개</span>
      <button type="submit" disabled={!dirty || busy} className="inline-flex items-center gap-1 rounded-lg border border-[#13406E] px-3 py-1.5 text-[12.5px] font-medium text-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-40">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}저장</button>
      {saved && !dirty && <span className="inline-flex items-center gap-1 text-[12px] text-[#2E7D4F]"><Check className="h-3.5 w-3.5" />저장했습니다</span>}
    </form>
    {error && <p role="alert" className="text-[12px] text-[#B23B2E]">{error}</p>}
  </div>;
}
