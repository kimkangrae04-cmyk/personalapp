import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Pencil } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { manufacturerRenamePlan, renameManufacturer } from '@/lib/manufacturer-rename';

/** 제조사 목록 한 줄: 이름 수정(이 제조사로 적힌 모든 기록 일괄 수정) */
export default function ManufacturerRenameRow({ item, onRenamed }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const close = () => { setEditing(false); setPlan(null); setName(item.name); setError(''); };
  const check = async () => {
    setBusy(true); setError(''); setPlan(null);
    try { setPlan(await manufacturerRenamePlan(item.name, name)); } catch (err) { setError(friendlyError(err) || err.message); } finally { setBusy(false); }
  };
  const run = async () => {
    setBusy(true); setError('');
    try {
      const r = await renameManufacturer(plan, (d, t) => setProgress(`${d}/${t}`));
      if (r.left) setError(`예전 이름 기록 ${r.left}건이 아직 남아 있습니다. 다시 실행해 주세요.`);
      else { await onRenamed?.(item.name, plan.to, r.changed); close(); }
    } catch (err) { setError((friendlyError(err) || '바꾸지 못했습니다.') + ' 일부만 바뀌었을 수 있으니 다시 실행해 주세요.'); }
    finally { setBusy(false); setProgress(''); }
  };
  if (!editing) return <div className="flex items-center justify-between gap-3 p-4 hover:bg-[#F5F7FA]">
    <Link to={'/manufacturers/history?name=' + encodeURIComponent(item.name)} className="min-w-0 flex-1 truncate font-medium text-[#13406E]">{item.name}</Link>
    <span className="text-sm text-[#6B7684]">매입 {item.count}건 · <Link to={'/manufacturers/history?name=' + encodeURIComponent(item.name)} className="underline">거래 히스토리 →</Link></span>
    <button type="button" onClick={() => setEditing(true)} title="제조사 이름 수정" aria-label={item.name + ' 이름 수정'} className="rounded-lg p-1.5 text-[#98A1AC] hover:bg-[#EEF3F9] hover:text-[#13406E]"><Pencil className="h-4 w-4" /></button>
  </div>;
  const same = name.trim() === item.name.trim();
  return <div className="space-y-2 bg-[#F8FAFC] p-4">
    <div className="flex flex-wrap gap-2">
      <input autoFocus value={name} disabled={busy} onChange={(e) => { setName(e.target.value); setPlan(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && !same && name.trim()) { e.preventDefault(); plan ? run() : check(); } if (e.key === 'Escape') close(); }}
        aria-label="새 제조사 이름" className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[#13406E]" />
      {!plan ? <button type="button" disabled={busy || same || !name.trim()} onClick={check} className="rounded-lg border border-[#13406E] px-3 text-sm text-[#13406E] disabled:opacity-40">{busy ? '확인 중…' : '바뀔 기록 확인'}</button>
        : <button type="button" disabled={busy} onClick={run} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 text-sm text-white disabled:opacity-40">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{busy ? '바꾸는 중 ' + progress : '이름 바꾸기'}</button>}
      <button type="button" disabled={busy} onClick={close} className="rounded-lg border px-3 text-sm text-[#6B7684]">취소</button>
    </div>
    {plan && <div className="rounded-lg bg-white p-3 text-[13px] leading-6">
      <p>"{plan.from}" → "<b>{plan.to}</b>" · 매입 {plan.items.length}건{plan.returns.length ? `, 반품 ${plan.returns.length}건` : ''}{plan.manual.length ? `, 직접 만든 부품 ${plan.manual.length}개` : ''}의 제조사(정품(OEM) 제조사 칸 포함)를 바꿉니다. 부품 {plan.parts}종에 해당합니다.</p>
      {plan.merged && <p className="text-amber-800">"{plan.target.name}" 제조사가 이미 있어 하나로 합칩니다. 같은 품번이면 같은 부품으로 합쳐집니다.</p>}
      {plan.keyMap.size > 0 && <p className="text-[#6B7684]">부품의 사진·정품 번호·분류·스펙·연결 기록도 새 제조사 이름으로 옮깁니다.</p>}
      <p className="text-[12px] text-[#8A93A0]">바꾼 뒤 예전 이름이 남았는지 다시 확인합니다.</p>
    </div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
