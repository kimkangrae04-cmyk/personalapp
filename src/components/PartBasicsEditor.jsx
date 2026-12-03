import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import ManufacturerPicker from '@/components/ManufacturerPicker';
import { friendlyError } from '@/lib/format';
import { renamePart, renamePlan } from '@/lib/part-rename';

const field = 'h-9 w-full rounded-lg border border-[#DDE1E7] bg-white px-2.5 text-[14px] outline-none focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10';

/**
 * 부품 상세의 기본 정보(품명·제조사·품번) — 바로 고칠 수 있다.
 * 저장하면 이 부품의 모든 매입·반품 기록에 반영되고.
 * autoFocus: 'product_name' 등 처음 커서를 둘 칸
 */
export default function PartBasicsEditor({ part, parts = [], onSaved, autoFocus = '' }) {
  const initial = { product_name: part.product_name || '', manufacturer: part.manufacturer || '', part_no: part.part_no || '' };
  const [draft, setDraft] = useState(initial);
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const dirty = Object.keys(initial).some((k) => draft[k].trim() !== initial[k].trim());
  const set = (patch) => { setDraft((d) => ({ ...d, ...patch })); setPlan(null); setError(''); };
  const check = async () => {
    setBusy(true); setError('');
    try { setPlan(await renamePlan(part, draft)); } catch (err) { setError(friendlyError(err) || err.message); } finally { setBusy(false); }
  };
  const run = async () => {
    setBusy(true); setError('');
    try { const r = await renamePart(plan, (d, t) => setProgress(`${d}/${t}`)); await onSaved?.(r.newKey, plan.values); }
    catch (err) { setError((friendlyError(err) || '저장하지 못했습니다.') + ' 일부만 바뀌었을 수 있으니 다시 저장해 주세요.'); }
    finally { setBusy(false); setProgress(''); }
  };
  const merged = plan?.keyChanged ? parts.find((p) => p.key === plan.newKey && p.key !== part.key) : null;
  const enter = (e) => { if (e.key === 'Enter' && dirty && !busy) { e.preventDefault(); plan ? run() : check(); } };

  return <div className="space-y-2">
    <div className="grid gap-2 sm:grid-cols-[1.6fr_1fr_1fr]">
      <label className="text-[11.5px] font-medium text-[#8A93A0]">품명<input value={draft.product_name} disabled={busy} autoFocus={autoFocus === 'product_name'} onChange={(e) => set({ product_name: e.target.value })} onKeyDown={enter} className={field + ' mt-0.5 font-semibold'} /></label>
      <label className="text-[11.5px] font-medium text-[#8A93A0]">제조사<ManufacturerPicker value={draft.manufacturer} onChange={(v) => set({ manufacturer: v })} className={field + ' mt-0.5'} /></label>
      <label className="text-[11.5px] font-medium text-[#8A93A0]">품번<input value={draft.part_no} disabled={busy} onChange={(e) => set({ part_no: e.target.value })} onKeyDown={enter} className={field + ' mt-0.5 tabular-nums'} /></label>
    </div>
    {dirty && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-[12.5px] leading-5 text-[#3F4954]">
      {plan ? <span className="min-w-0 flex-1">매입 {plan.purchases.length}건{plan.returns.length ? `, 반품 ${plan.returns.length}건` : ''}{plan.manual.length ? ', 직접 만든 부품' : ''}을 함께 바꿉니다.{merged && <b className="text-amber-800"> 같은 품번·제조사의 부품이 이미 있어 하나로 합쳐집니다.</b>}</span>
        : <span className="min-w-0 flex-1 text-[#6B7684]">이 부품의 모든 매입·반품 기록에 반영됩니다.</span>}
      <button type="button" disabled={busy} onClick={() => { setDraft(initial); setPlan(null); setError(''); }} className="rounded-lg border px-3 py-1.5 text-[12.5px] text-[#6B7684]">취소</button>
      {plan ? <button type="button" disabled={busy} onClick={run} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-3 py-1.5 text-[12.5px] text-white disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{busy ? '저장 중 ' + progress : '저장'}</button>
        : <button type="button" disabled={busy} onClick={check} className="rounded-lg border border-[#13406E] px-3 py-1.5 text-[12.5px] text-[#13406E] disabled:opacity-40">{busy ? '확인 중…' : '바뀔 기록 확인'}</button>}
    </div>}
    {error && <p role="alert" className="text-[12.5px] text-red-700">{error}</p>}
  </div>;
}
