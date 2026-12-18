import { friendlyError } from '@/lib/format';
import { useVat } from '@/hooks/use-vat';
import { isPlanned } from '@/lib/purchase-status';
import NickBadge from '@/components/NickBadge';
import QuoteCheaperNote from '@/components/QuoteCheaperNote';
import { useState } from 'react';
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import VendorBlock from '@/components/VendorBlock';
import PurchaseItemEditor from '@/components/PurchaseItemEditor';
import { emptyBlock, UNDECIDED_VENDOR } from '@/lib/purchases';
import VendorPicker from '@/components/VendorPicker';
import { num, won } from '@/lib/format';
import OemLine from '@/components/OemLine';
import QuantityStepper from '@/components/QuantityStepper';
import SpecBadges from '@/components/SpecBadges';
import { NicknameLineByKey } from '@/components/PartNicknames';
import { PartFlagIconsByKey, useFlagStripe } from '@/components/PartFlags';
import { partKey } from '@/lib/parts';

export default function PurchaseVendorGroup({ group, onDelete, onUpdate, onAdd, onSetVendor, vendors = [] }) {
  const stripe = useFlagStripe();
  const [picking, setPicking] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const setVendor = async () => {
    const name = vendorName.trim();
    if (!name || name === UNDECIDED_VENDOR) return;
    setSaving(true); setError('');
    try { await onSetVendor(group.list, name); setPicking(false); setVendorName(''); }
    catch (err) { setError(friendlyError(err) || '거래처를 정하지 못했습니다.'); }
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
    <div className="overflow-hidden rounded-2xl border border-[#E6E8EC] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF0F3] bg-[#FAFBFC] px-5 py-3">
        <div>
          <span className="text-sm font-semibold">{group.vendor}</span>
          <span className="ml-3 text-xs text-[#6B7684]">{group.list.length}개 품목 · {won(subtotal)}</span>
          {group.vendor === UNDECIDED_VENDOR && onSetVendor && !picking && <button type="button" onClick={() => setPicking(true)} className="ml-3 rounded-lg bg-[#A5620C] px-2.5 py-1 text-xs font-medium text-white">거래처 정하기</button>}
        </div>
        {picking && <div className="flex w-full flex-wrap items-start gap-2">
          <div className="min-w-[240px] flex-1"><VendorPicker value={vendorName} onChange={setVendorName} vendors={vendors} placeholder="이 품목들의 거래처" /></div>
          <button type="button" disabled={saving || !vendorName.trim() || vendorName.trim() === UNDECIDED_VENDOR} onClick={setVendor} className="h-11 rounded-lg bg-[#13406E] px-4 text-sm text-white disabled:opacity-40">{saving ? '저장 중…' : '거래처 적용'}</button>
          <button type="button" disabled={saving} onClick={() => setPicking(false)} className="h-11 rounded-lg border px-3 text-sm">취소</button>
          <p className="w-full text-[11.5px] text-[#6B7684]">이 날짜의 미정 품목 {group.list.length}개가 고른 거래처로 바뀝니다.</p>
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
                  <td className="px-4 py-3 font-medium">{item.product_name || '-'}<span className="mt-1 flex flex-wrap items-center gap-1.5"><span className={isPlanned(item)?'text-xs font-semibold text-amber-800':'text-xs text-green-700'}>{isPlanned(item)?'매입 예정 · 미확인':'매입 완료'}</span><NickBadge item={item} /></span><QuoteCheaperNote item={item} /><NicknameLineByKey partKey={partKey(item)} className="mt-1 font-normal" /><SpecBadges partKey={partKey(item)} max={4} className="mt-1 font-normal" /></td>
                  <td className="px-3 py-2 text-right"><QuantityStepper value={item.quantity} label={(item.product_name || item.part_no || '품목') + ' 수량'} onSave={(quantity) => onUpdate(item.id, { quantity }, { quiet: true })} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{num(item.unit_price)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{won(lineAmount(item))}</td>
                  <td className="max-w-[240px] whitespace-pre-wrap break-words px-4 py-3">{item.memo || ''}</td>
                  <td className="px-4 py-3"><div className="flex gap-3">
                    <button type="button" onClick={() => setEditing(item.id)} aria-label="품목 수정" className="inline-flex items-center gap-1 whitespace-nowrap text-[#13406E]"><Pencil className="h-4 w-4" />수정</button>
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
