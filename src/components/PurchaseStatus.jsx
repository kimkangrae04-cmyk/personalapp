import { confirmDialog } from '@/lib/confirm-dialog';
import { friendlyError } from '@/lib/format';
import { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { isPlanned } from '@/lib/purchase-status';
import { PartFlagIconsByKey } from '@/components/PartFlags';
import { partKey } from '@/lib/parts';
import OemLine from '@/components/OemLine';
export default function PurchaseStatus({items,onConfirmed,onCancelled}) {
  const planned=items.filter(isPlanned);
  // 이 창에는 미리 매입 예정으로 올린 품목만 보인다(아직 예정이거나, 예정이었다가 매입 확인한 품목). 당일 바로 매입으로 올린 품목은 나오지 않는다.
  const fromPlan=items.filter(item=>isPlanned(item) || item.confirmed_at);
  const [saving,setSaving]=useState(null), [error,setError]=useState('');
  const inFlight=useRef(false), confirmed=useRef(new Set());
  const confirm=async(item)=>{
    if(inFlight.current || !isPlanned(item) || confirmed.current.has(item.id))return;
    inFlight.current=true;setSaving(item.id);setError('');
    try {
      await base44.entities.PurchaseItem.update(item.id,{purchase_status:'confirmed',confirmed_at:new Date().toISOString()});
      confirmed.current.add(item.id);
      queryClientInstance.invalidateQueries({queryKey:['purchase-candidates']});
      await onConfirmed([item.id]);
    } catch(err){setError(friendlyError(err) || '매입 확인을 저장하지 못했습니다. 다시 시도해 주세요.');}
    finally {inFlight.current=false;setSaving(null);}
  };
  // 매입 예정을 실제로 사지 않게 된 경우: 예정 품목을 지운다.
  const cancel=async(item)=>{
    if(inFlight.current || !isPlanned(item))return;
    const name=item.product_name || item.part_no || '품목';
    const ok=await confirmDialog({tone:'danger',title:name+' ('+(item.vendor_name || '거래처 미지정')+') 매입 예정을 취소할까요?',description:'이 예정 품목 기록이 삭제되며 되돌릴 수 없습니다.',confirmLabel:'예정 취소',cancelLabel:'그대로 두기'});
    if(!ok)return;
    inFlight.current=true;setSaving('cancel:'+item.id);setError('');
    try {
      await base44.entities.PurchaseItem.delete(item.id);
      queryClientInstance.invalidateQueries({queryKey:['purchase-candidates']});
      await onCancelled?.([item.id]);
    } catch(err){setError(friendlyError(err) || '매입 취소를 저장하지 못했습니다. 다시 시도해 주세요.');}
    finally {inFlight.current=false;setSaving(null);}
  };
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-3" aria-live="polite">
      <span className={planned.length?'rounded-lg bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900':'rounded-lg bg-green-100 px-3 py-1 text-sm font-semibold text-green-800'}>{planned.length ? '매입 예정 · 미확인 '+planned.length+'건' : '매입 완료'}</span>
      {planned.length>0 && <><span className="text-xs text-amber-900">매입 확인한 품목만 누적 수량에 포함됩니다. 사지 않게 된 품목은 매입 취소하세요.</span>{fromPlan.length>planned.length && <span className="text-xs text-[#6B7684]">예정에서 매입 확인 {fromPlan.length-planned.length}건</span>}</>}
    </div>
    {planned.length>0 && <details open className="rounded-xl border border-[#E6E8EC] bg-white">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-[#13406E]">품목별 매입 확인 · 취소</summary>
      <ul className="max-h-80 divide-y overflow-y-auto border-t">
        {fromPlan.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-medium">{item.product_name || item.part_no || '품목'}</p><PartFlagIconsByKey partKey={partKey(item)} className="mt-0.5 flex" />
            <p className="mt-1 break-words text-xs text-[#6B7684]">{[item.vendor_name || '거래처 미지정',item.part_no,item.manufacturer,'수량 '+(item.quantity ?? 0)].filter(Boolean).join(' · ')}</p><OemLine item={item} />
          </div>
          {isPlanned(item)?<div className="flex shrink-0 gap-2"><button type="button" aria-label={(item.product_name || item.part_no || '품목')+' · '+(item.vendor_name || '거래처 미지정')+' 매입 취소'} onClick={()=>cancel(item)} disabled={saving!==null || confirmed.current.has(item.id)} className="rounded-lg border border-[#E7C3BE] bg-white px-3 py-2 text-sm font-medium text-[#B23B2E] hover:bg-[#FDF3F2] disabled:opacity-50">{saving==='cancel:'+item.id?'취소 중…':'매입 취소'}</button><button type="button" aria-label={(item.product_name || item.part_no || '품목')+' · '+(item.vendor_name || '거래처 미지정')+' 매입 확인'} onClick={()=>confirm(item)} disabled={saving!==null || confirmed.current.has(item.id)} className="shrink-0 rounded-lg bg-[#13406E] px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{saving===item.id?'확인 중…':'매입 확인'}</button></div>:<span className="shrink-0 rounded-lg bg-green-100 px-2 py-1 text-xs font-semibold text-green-800">매입 완료</span>}
        </li>)}
      </ul>
    </details>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
