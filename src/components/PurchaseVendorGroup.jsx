import { friendlyError } from '@/lib/format';
import { useVat } from '@/hooks/use-vat';
import { isPlanned } from '@/lib/purchase-status';
import NickBadge from '@/components/NickBadge';
import QuoteCheaperNote from '@/components/QuoteCheaperNote';
import { useState } from 'react';
import { ArrowRightLeft, Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import VendorBlock from '@/components/VendorBlock';
import PurchaseItemEditor from '@/components/PurchaseItemEditor';
import { emptyBlock, UNDECIDED_VENDOR } from '@/lib/purchases';
import VendorPicker from '@/components/VendorPicker';
import { num, won } from '@/lib/format';
import OemLine from '@/components/OemLine';
import QuantityStepper from '@/components/QuantityStepper';
import SpecBadges from '@/components/SpecBadges';
import FitmentBadges from '@/components/FitmentBadges';
import { NicknameLineByKey } from '@/components/PartNicknames';
import { PartFlagIconsByKey, useFlagStripe } from '@/components/PartFlags';
import { partKey } from '@/lib/parts';

export default function PurchaseVendorGroup({ group, onDelete, onUpdate, onAdd, onSetVendor, vendors = [] }) {
  const stripe = useFlagStripe();
  // 거래처 정하기(미정) · 거래처 바꾸기(잘못 넣은 품목을 다른 거래처로): picking = 옮길 품목 id 집합
  const [picking, setPicking] = useState(null);
  const [vendorName, setVendorName] = useState('');
  const undecided = group.vendor === UNDECIDED_VENDOR;
  const startPick = (ids) => { setPicking(new Set(ids)); setVendorName(''); setError(''); };
  const togglePick = (id) => setPicking((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const chosen = picking ? group.list.filter((it) => picking.has(it.id)) : [];
  const sameVendor = vendorName.trim().toLowerCase() === String(group.vendor || '').trim().toLowerCase();
  const setVendor = async () => {
    const name = vendorName.trim();
    if (!name || name === UNDECIDED_VENDOR || sameVendor || !chosen.length) return;
    setSaving(true); setError('');
    try { await onSetVendor(chosen, name, { from: group.vendor }); setPicking(null); setVendorName(''); }
    catch (err) { setError(friendlyError(err) || '거래처를 바꾸지 못했습니다.'); }
    finally { setSaving(false); }
  };
  const { lineAmount } = useVat();
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const subtotal = group.list.reduce((sum, item) => sum + lineAmount(item), 0);
  const add = () => {
    if (draft) {
      document.getElementById('vendor-add-' + group.list[0].id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setError('');
    setDraft({ ...emptyBlock(), vendor: group.vendor });
  };
  const save = async () => {
    setSaving(true); setError('');
    try { if ((await onAdd(draft)) !== false) setDraft(null); }
    catch (err) { setError(friendlyError(err) || '추가하지 못했습니다. 다시 시도해 주세요.'); }
    finally { setSaving(false); }
  };
  return (
    <div id={'vendor-group-' + group.list[0].id} className="overflow-hidden rounded-2xl border border-[#E6E8EC] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF0F3] bg-[#FAFBFC] px-5 py-3">
        <div>
          <span className="text-sm font-semibold">{group.vendor}</span>
          <span className="ml-3 text-xs text-[#6B7684]">{group.list.length}개 품목 · {won(subtotal)}</span>
          {undecided && onSetVendor && !picking && <button type="button" onClick={() => startPick(group.list.map((it) => it.id))} className="ml-3 rounded-lg bg-[#A5620C] px-2.5 py-1 text-xs font-medium text-white">거래처 정하기</button>}
          {!undecided && onSetVendor && !picking && <button type="button" onClick={() => startPick(group.list.length === 1 ? [group.list[0].id] : [])} className="ml-3 inline-flex items-center gap-1 rounded-lg border border-[#CFD6DE] bg-white px-2.5 py-1 text-xs font-medium text-[#5C6672] hover:border-[#13406E] hover:text-[#13406E]"><ArrowRightLeft className="h-3.5 w-3.5" />거래처 바꾸기</button>}
        </div>
        {picking && <div className="w-full space-y-2 rounded-xl border border-[#CFE0F1] bg-[#F5F9FD] p-3">
          <p className="text-[13px] font-semibold text-[#13406E]">{undecided ? '거래처 정하기' : '다른 거래처로 옮길 품목'} <span className="font-normal text-[#5C6672]">· {chosen.length}개 골랐습니다. 품번·수량·단가는 그대로이고 거래처만 바뀝니다.</span></p>
          <div className="flex flex-wrap gap-1.5">
            {group.list.map((it) => <label key={it.id} className={'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[12.5px] ' + (picking.has(it.id) ? 'border-[#13406E] bg-white text-[#13406E]' : 'border-[#DCE4EE] bg-white/60 text-[#5C6672]')}>
              <input type="checkbox" checked={picking.has(it.id)} onChange={() => togglePick(it.id)} className="h-3.5 w-3.5 accent-[#13406E]" />
              <b className="font-semibold">{it.part_no || it.product_name || '-'}</b>{it.part_no && it.product_name && <span className="text-[#6B7684]">{it.product_name}</span>}<span className="tabular-nums text-[#6B7684]">×{num(it.quantity)}</span>
            </label>)}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-[240px] flex-1"><VendorPicker value={vendorName} onChange={setVendorName} vendors={vendors.filter((v) => v.name !== group.vendor)} allowUndecided={false} placeholder="옮길 거래처" /></div>
            <button type="button" disabled={saving || !vendorName.trim() || vendorName.trim() === UNDECIDED_VENDOR || sameVendor || !chosen.length} onClick={setVendor} className="h-11 rounded-lg bg-[#13406E] px-4 text-sm text-white disabled:opacity-40">{saving ? '저장 중…' : chosen.length ? `${chosen.length}개 옮기기` : '품목을 고르세요'}</button>
            <button type="button" disabled={saving} onClick={() => setPicking(null)} className="h-11 rounded-lg border px-3 text-sm">취소</button>
          </div>
          {sameVendor && <p className="text-[12px] text-[#A5620C]">지금과 같은 거래처입니다.</p>}
        </div>}
        <button type="button" onClick={add} className="inline-flex items-center gap-1 rounded-lg border border-[#CFD6DE] bg-white px-3 py-2 text-sm font-medium text-[#13406E]">
          <Plus className="h-4 w-4" />품목 추가
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-xs text-[#8A93A0]"><tr>
            {['품번','제조사','제품명','수량','단가','금액','비고','작업'].map((label) => <th key={label} className="px-4 py-3 text-left font-medium">{label}</th>)}
          </tr></thead>
          <tbody>
            {group.list.map((item) => (
              <tr key={item.id} className={'border-t border-[#F1F3F6] align-top ' + stripe(partKey(item))}>
                {editing === item.id ? <td colSpan={8} className="p-3">
                  <PurchaseItemEditor item={item} onCancel={() => setEditing(null)} onSave={async (id,patch) => { await onUpdate(id,patch); setEditing(null); }} />
                </td> : <>
                  <td className="px-4 py-3">{item.part_no || '-'}<OemLine item={item} /><PartFlagIconsByKey partKey={partKey(item)} className="mt-1 flex" /></td>
                  <td className="px-4 py-3">{item.manufacturer || '-'}</td>
                  <td className="px-4 py-3 font-medium">{item.product_name || '-'}<span className="mt-1 flex flex-wrap items-center gap-1.5"><span className={isPlanned(item)?'text-xs font-semibold text-amber-800':'text-xs text-green-700'}>{isPlanned(item)?'매입 예정 · 미확인':'매입 완료'}</span><NickBadge item={item} /></span><QuoteCheaperNote item={item} /><NicknameLineByKey partKey={partKey(item)} className="mt-1 font-normal" /><FitmentBadges partKey={partKey(item)} className="mt-1" /><SpecBadges partKey={partKey(item)} max={4} className="mt-1 font-normal" /></td>
                  <td className="px-3 py-2 text-right"><QuantityStepper value={item.quantity} label={(item.product_name || item.part_no || '품목') + ' 수량'} onSave={(quantity) => onUpdate(item.id, { quantity }, { quiet: true })} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{num(item.unit_price)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{won(lineAmount(item))}</td>
                  <td className="max-w-[240px] whitespace-pre-wrap break-words px-4 py-3">{item.memo || ''}</td>
                  <td className="px-4 py-3"><div className="flex gap-3">
                    <button type="button" onClick={() => setEditing(item.id)} aria-label="품목 수정" className="inline-flex items-center gap-1 whitespace-nowrap text-[#13406E]"><Pencil className="h-4 w-4" />수정</button>
                    {onSetVendor && !undecided && <button type="button" onClick={() => { startPick([item.id]); window.scrollTo({ top: Math.max(0, (document.getElementById('vendor-group-' + group.list[0].id)?.getBoundingClientRect().top || 0) + window.scrollY - 90), behavior: 'smooth' }); }} aria-label="이 품목 거래처 바꾸기" title="거래처 바꾸기 (잘못 넣었을 때)" className="text-[#8A93A0] hover:text-[#13406E]"><ArrowRightLeft className="h-4 w-4" /></button>}
                    <button type="button" onClick={() => onDelete(item)} aria-label="품목 삭제" className="text-[#B6BDC7] hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                  </div></td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {draft && <div id={'vendor-add-' + group.list[0].id} className="space-y-3 border-t bg-[#F8FAFC] p-4">
        <fieldset disabled={saving}><VendorBlock block={draft} onChange={setDraft} lockedVendor /></fieldset>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={() => { setDraft(null); setError(''); }} className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-sm"><X className="h-4 w-4" />취소</button>
          <button type="button" disabled={saving} onClick={save} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 py-2 text-sm text-white disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}품목 저장
          </button>
        </div>
      </div>}
    </div>
  );
}
