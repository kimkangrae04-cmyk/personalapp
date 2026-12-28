import { useState } from 'react';
import { Loader2, Pencil, Truck } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import FitmentEditor from '@/components/FitmentEditor';
import { fitmentsKey, formatFitment } from '@/lib/part-fitment';
import { savePartFitments, usePartFitments } from '@/lib/part-fitment-store';

export function FitmentList({ list }) {
  return <ul className="flex flex-wrap gap-1.5">{list.map((f, i) => <li key={i} className="rounded-md bg-[#EAF3EE] px-2 py-0.5 text-[13px] font-medium text-[#1F5B3C]">{formatFitment(f)}</li>)}</ul>;
}

/** 부품 상세 편집의 적용 차량 */
export default function PartFitmentPanel({ part }) {
  const stored = usePartFitments().get(part.key);
  const list = stored?.fitments || [];
  const [draft, setDraft] = useState(null); // null 이면 보기
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const save = async () => {
    setBusy(true); setMessage('');
    try { await savePartFitments(part.key, draft, stored); setDraft(null); setMessage('저장했습니다.'); }
    catch (err) { setMessage(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  return <section className="rounded-xl border border-[#E6E8EC] p-3.5">
    <div className="mb-2 flex items-center gap-2">
      <h3 className="flex items-center gap-1.5 font-semibold"><Truck className="h-4 w-4 text-[#13406E]" />적용 차량</h3>
      {!draft && <button type="button" onClick={() => { setDraft(list); setMessage(''); }} className="inline-flex items-center gap-1 text-[12.5px] text-[#13406E] underline"><Pencil className="h-3.5 w-3.5" />{list.length ? '적용 차량 수정' : '적용 차량 추가'}</button>}
      {message && <span role="status" className="text-[12px] text-[#6B7684]">{message}</span>}
    </div>
    {draft ? <div className="space-y-2">
      <FitmentEditor value={draft} onChange={setDraft} disabled={busy} />
      <div className="flex gap-2">
        <button type="button" disabled={busy || fitmentsKey(draft) === fitmentsKey(list)} onClick={save} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 py-2 text-[13px] text-white disabled:opacity-40">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}적용 차량 저장</button>
        <button type="button" disabled={busy} onClick={() => setDraft(null)} className="rounded-lg border px-3 py-2 text-[13px] text-[#6B7684]">취소</button>
      </div>
    </div> : list.length ? <FitmentList list={list} /> : <p className="text-[12.5px] text-[#8A93A0]">적어 둔 차량이 없습니다. 모델 · 마력 · 배기 규제를 적으면 부품 목록에서 차량으로 거를 수 있습니다.</p>}
  </section>;
}
