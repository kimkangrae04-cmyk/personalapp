import { friendlyError } from '@/lib/format';
import { useEffect, useState } from 'react';
import WorkspaceModal from '@/components/WorkspaceModal';
import { listVendors } from '@/lib/purchases';
import { changeVendors, linkParts, RELATIONS } from '@/lib/part-workspace';
export default function PartAdvancedModal({parts,onClose,onChanged}) {
  const [mode,setMode]=useState('link'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [relation,setRelation]=useState('compatible'),[mainKey,setMainKey]=useState(parts[0]?.key||'');
  const [vendors,setVendors]=useState([]),[bulk,setBulk]=useState(''),[changes,setChanges]=useState(parts.map(part=>({key:part.key,source:'',target:''})));
  useEffect(()=>{listVendors().then(rows=>setVendors([...new Set([...rows.map(row=>row.name),...parts.flatMap(part=>part.vendors)])].sort())).catch(err=>setError(friendlyError(err)));},[parts]);
  const save=async()=>{
    setBusy(true);setError('');setMessage('');
    try {
      const count=mode==='link'?await linkParts(parts.map(part=>part.key),relation,mainKey):await changeVendors(changes,(done,total)=>setMessage(`저장 중 ${done}/${total}건`));
      await onChanged();setMessage(mode==='link'?`${RELATIONS[relation].label} 연결 ${count}개를 저장했습니다.${count===0?' (이미 모두 연결되어 있습니다)':''}`:`매입·반품 기록 ${count}건의 거래처를 수정했습니다.`);
    }catch(err){setError(friendlyError(err));await onChanged();}finally{setBusy(false);}
  };
  return <WorkspaceModal open onClose={()=>{if(!busy)onClose();}} title="고급 작업" description={`선택 부품 ${parts.length}종에 적용합니다. 실행 전 대상과 변경 내용을 확인하세요.`}>
    <fieldset disabled={busy} className="space-y-4">
      <div className="flex gap-2"><button type="button" onClick={()=>setMode('link')} className={mode==='link'?'rounded-lg bg-[#13406E] px-4 py-2 text-sm text-white':'rounded-lg border px-4 py-2 text-sm'}>부품 연동</button><button type="button" onClick={()=>setMode('vendors')} className={mode==='vendors'?'rounded-lg bg-[#13406E] px-4 py-2 text-sm text-white':'rounded-lg border px-4 py-2 text-sm'}>거래처 일괄·개별 수정</button></div>
      {mode==='link'?<div className="space-y-3">
        <div role="radiogroup" aria-label="연결 종류" className="grid gap-2 sm:grid-cols-3">{Object.entries(RELATIONS).map(([value,info])=><label key={value} className={'cursor-pointer rounded-xl border p-3 text-sm '+(relation===value?'border-[#13406E] bg-[#F5F8FC]':'')}><span className="flex items-center gap-2 font-semibold"><input type="radio" name="relation" checked={relation===value} onChange={()=>setRelation(value)} className="accent-[#13406E]" />{info.label}</span><span className="mt-1 block text-[12.5px] leading-5 text-[#6B7684]">{info.text}</span></label>)}</div>
        <div className="rounded-xl bg-[#F5F7FA] p-4 text-sm leading-6">
          {relation==='dependency'?<><p className="font-medium">주 부품을 고르세요. 나머지 부품이 이 부품을 교체할 때 함께 필요한 부품으로 연결됩니다.</p>
            <ul className="mt-2 space-y-1">{parts.map(part=><li key={part.key}><label className="flex cursor-pointer items-center gap-2"><input type="radio" name="main-part" checked={mainKey===part.key} onChange={()=>setMainKey(part.key)} className="accent-[#13406E]" /><span className={mainKey===part.key?'font-semibold text-[#13406E]':''}>{part.part_no || '-'} · {part.manufacturer || '-'} · {part.product_name}</span>{mainKey===part.key?<span className="rounded bg-[#13406E] px-1.5 text-[11px] text-white">주 부품</span>:<span className="text-[11.5px] text-[#8A93A0]">함께 필요한 부품</span>}</label></li>)}</ul></>
          :<><p>선택 부품을 서로 {RELATIONS[relation].label}(으)로 연결합니다. 최소 2종을 선택해야 합니다. 기존 연결은 유지하며 같은 연결은 중복 저장하지 않습니다.</p><ul className="mt-3 list-disc pl-5">{parts.map(part=><li key={part.key}>{part.part_no || '-'} · {part.manufacturer || '-'} · {part.product_name}</li>)}</ul></>}
        </div></div>:<>
        <p className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">기존 매입 이력의 거래처명을 수정하는 작업입니다. 연결된 반품의 대상 거래처도 함께 수정합니다. 날짜·수량·단가는 유지합니다. 원래 거래처를 고르면 해당 거래처 기록만, ‘모든 기존 거래처’를 고르면 해당 부품 전체 기록에 적용합니다. 바꿀 거래처를 비워 둔 부품은 수정하지 않습니다.</p>
        <div className="flex flex-wrap gap-2"><select aria-label="일괄 변경 거래처" value={bulk} onChange={e=>setBulk(e.target.value)} className="rounded-lg border p-2 text-sm"><option value="">일괄 지정할 거래처 선택</option>{vendors.map(v=><option key={v}>{v}</option>)}</select><button type="button" disabled={!bulk} onClick={()=>setChanges(prev=>prev.map(change=>({...change,target:bulk})))} className="rounded-lg border px-3 text-sm disabled:opacity-40">선택 부품 모두에 지정</button></div>
        <div className="max-h-96 space-y-3 overflow-auto">{parts.map(part=>{const change=changes.find(item=>item.key===part.key);return <div key={part.key} className="rounded-xl border p-3 text-sm"><p className="mb-2 font-medium">{part.part_no || '-'} · {part.manufacturer || '-'} · {part.product_name}</p><div className="flex flex-wrap gap-3"><label>원래 거래처<select value={change.source} onChange={e=>setChanges(prev=>prev.map(item=>item.key===part.key?{...item,source:e.target.value}:item))} className="ml-2 rounded-lg border p-2"><option value="">모든 기존 거래처</option>{part.vendors.map(v=><option key={v}>{v}</option>)}</select></label><label>바꿀 거래처<select value={change.target} onChange={e=>setChanges(prev=>prev.map(item=>item.key===part.key?{...item,target:e.target.value}:item))} className="ml-2 rounded-lg border p-2"><option value="">변경 안 함</option>{vendors.map(v=><option key={v}>{v}</option>)}</select></label></div></div>;})}</div>
      </>}
      <button type="button" disabled={busy || (mode==='link'&&parts.length<2) || (mode==='vendors'&&!changes.some(item=>item.target))} onClick={save} className="rounded-xl bg-[#13406E] px-5 py-3 text-sm text-white disabled:opacity-40">{busy?'작업 중…':mode==='link'?RELATIONS[relation].label+' 연결 저장':'거래처 변경 적용'}</button>
    </fieldset>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}{message && <p role="status" className="mt-3 text-sm text-green-700">{message}</p>}
  </WorkspaceModal>;
}
