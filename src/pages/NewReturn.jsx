import { itemOemNumbers, matchesQuery } from '@/lib/search';
import { friendlyError } from '@/lib/format';
import { isPlanned } from '@/lib/purchase-status';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { loadPurchaseHistory } from '@/lib/parts';
import { loadReturns, remainingQuantity, saveReturns } from '@/lib/catalog';
import { keyOf, listVendors } from '@/lib/purchases';
import { todayStr, num, won } from '@/lib/format';
import { PartFlagIconsByKey } from '@/components/PartFlags';
import { partKey } from '@/lib/parts';
import { useVat } from '@/hooks/use-vat';
const emptyRow=()=>({key:keyOf(),source_purchase_id:'',quantity:'',memo:''});
const emptyGroup=()=>({key:keyOf(),vendor:'',items:[emptyRow()]});
export default function NewReturn() {
  const navigate=useNavigate(),{lineAmount}=useVat();
  const [date,setDate]=useState(todayStr()),[blocks,setBlocks]=useState([emptyGroup()]);
  const [purchases,setPurchases]=useState([]),[returns,setReturns]=useState([]),[vendors,setVendors]=useState([]);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
  useEffect(()=>{Promise.all([loadPurchaseHistory(),loadReturns(),listVendors()]).then(([p,r,v])=>{
    setPurchases(p.filter(item=>!isPlanned(item)));setReturns(r);
    setVendors([...new Set([...v.map(item=>item.name),...p.map(item=>item.vendor_name)])].sort());
  }).catch(err=>setError(friendlyError(err) || '목록을 불러오지 못했습니다.')).finally(()=>setLoading(false));},[]);
  const update=(key,patch)=>setBlocks(prev=>prev.map(block=>block.key===key?{...block,...patch}:block));
  const total=blocks.reduce((sum,block)=>sum+block.items.reduce((s,item)=>{
    const source=purchases.find(row=>row.id===item.source_purchase_id);
    return s+lineAmount({quantity:item.quantity,unit_price:source?.unit_price || 0});
  },0),0);
  const save=async()=>{
    setError('');setSaving(true);
    try{await saveReturns(date,blocks);navigate('/returns?date='+encodeURIComponent(date));}
    catch(err){setError(friendlyError(err) || '반품을 저장하지 못했습니다.');}finally{setSaving(false);}
  };
  if(loading)return <div className="flex gap-2 py-12"><Loader2 className="h-5 w-5 animate-spin" />매입 품목을 불러오는 중입니다</div>;
  return <div className="space-y-5">
    <h1 className="text-2xl font-semibold">새 반품일 등록</h1><p className="text-sm text-[#6B7684]">거래처와 원래 매입 품목을 선택한 뒤 반품 수량과 비고를 입력하세요. 단가는 선택한 매입 기록을 따릅니다.</p>
    <fieldset disabled={saving} className="space-y-4">
      <label className="block rounded-xl border bg-white p-4 text-sm">반품 날짜<input aria-label="반품 날짜" type="date" value={date} onChange={e=>setDate(e.target.value)} className="ml-3 rounded-lg border px-3 py-2" /></label>
      {blocks.map(block=><ReturnVendor key={block.key} block={block} purchases={purchases} returns={returns} vendors={vendors}
        onChange={patch=>update(block.key,patch)} onRemove={()=>setBlocks(prev=>prev.filter(item=>item.key!==block.key))} />)}
      <button type="button" onClick={()=>setBlocks(prev=>[...prev,emptyGroup()])} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed bg-white p-3 text-sm"><Plus className="h-4 w-4" />반품 거래처 추가</button>
    </fieldset>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="sticky bottom-4 flex items-center justify-between rounded-xl border bg-white p-4 shadow-lg"><span className="font-semibold">반품 합계 {won(total)}</span><button type="button" onClick={save} disabled={saving || !blocks.length} className="rounded-xl bg-[#13406E] px-5 py-3 text-sm text-white disabled:opacity-50">{saving?'저장 중…':'반품 등록 완료'}</button></div>
  </div>;
}
function ReturnVendor({block,purchases,returns,vendors,onChange,onRemove}) {
  const [query,setQuery]=useState('');
  const sources=purchases.filter(item=>item.vendor_name===block.vendor);
  const filtered=sources.filter(item=>matchesQuery([item.part_no,...itemOemNumbers(item),item.product_name,item.manufacturer,item.purchase_date],query));
  const [limit,setLimit]=useState(20);
  const changeRow=(key,patch)=>onChange({items:block.items.map(item=>item.key===key?{...item,...patch}:item)});
  const pick=source=>{
    const empty=block.items.find(item=>!item.source_purchase_id);
    if(empty)changeRow(empty.key,{source_purchase_id:source.id});
    else onChange({items:[...block.items,{...emptyRow(),source_purchase_id:source.id}]});
  };
  return <div className="space-y-4 rounded-2xl border bg-white p-5">
    <div className="flex justify-between gap-3"><label className="flex-1 text-sm font-medium">반품 거래처<select aria-label="반품 거래처" value={block.vendor} onChange={e=>{onChange({vendor:e.target.value,items:[emptyRow()]});setQuery('');setLimit(20);}} className="mt-2 block w-full rounded-lg border p-3"><option value="">거래처 선택</option>{vendors.map(v=><option key={v} value={v}>{v}</option>)}</select></label><button type="button" onClick={onRemove} aria-label="반품 거래처 삭제"><Trash2 className="h-4 w-4 text-gray-400" /></button></div>
    {block.vendor && <>
      <div className="rounded-xl bg-[#F5F7FA] p-3">
        <p className="mb-2 text-sm font-semibold">이 거래처의 매입 부품 ({sources.length}건)</p>
        <input aria-label="반품 대상 부품 검색" value={query} onChange={e=>{setQuery(e.target.value);setLimit(20);}} placeholder="품번·제조사·제품명·매입일 검색" className="w-full rounded-lg border bg-white px-3 py-2 text-sm" />
        <div className="mt-2 max-h-72 space-y-1 overflow-auto">{filtered.slice(0,limit).map(source=>{
          const available=remainingQuantity(source,returns);
          return <div key={source.id} className="flex items-center justify-between gap-3 rounded-lg bg-white p-3 text-sm"><div><p className="font-medium">{source.part_no || '-'} · {source.manufacturer || '-'} · {source.product_name}</p><PartFlagIconsByKey partKey={partKey(source)} className="mt-0.5 flex" /><p className="mt-1 text-xs text-[#6B7684]">{source.purchase_date} · 단가 {won(source.unit_price)} · 반품 가능 {num(available)}개</p></div><button type="button" disabled={available<=0} onClick={()=>pick(source)} className="shrink-0 rounded-lg border px-3 py-2 text-[#13406E] disabled:opacity-40">선택</button></div>;
        })}{filtered.length>limit && <button type="button" onClick={()=>setLimit(v=>v+20)} className="p-2 text-sm text-[#13406E]">더 보기</button>}{!filtered.length && <p className="p-3 text-sm text-[#6B7684]">매입 품목 또는 검색 결과가 없습니다.</p>}</div>
      </div>
      {block.items.map((item,index)=><div key={item.key} className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
        <label className="text-xs text-[#6B7684] sm:col-span-2">반품 품목 {index+1}<select aria-label="원래 매입 품목" value={item.source_purchase_id} onChange={e=>changeRow(item.key,{source_purchase_id:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm text-[#16202A]"><option value="">매입 품목 선택</option>{sources.map(source=><option key={source.id} value={source.id} disabled={remainingQuantity(source,returns)<=0}>{source.part_no || '-'} / {source.manufacturer || '-'} / {source.product_name} / {source.purchase_date} / {won(source.unit_price)}</option>)}</select></label>
        <label className="text-xs text-[#6B7684]">반품 수량<input aria-label="반품 수량" type="number" min="0" step="any" value={item.quantity} onChange={e=>changeRow(item.key,{quantity:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm text-[#16202A]" /></label>
        <label className="text-xs text-[#6B7684]">비고<input aria-label="반품 비고" value={item.memo} onChange={e=>changeRow(item.key,{memo:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm text-[#16202A]" /></label>
        <button type="button" onClick={()=>onChange({items:block.items.length>1?block.items.filter(row=>row.key!==item.key):[emptyRow()]})} className="justify-self-end text-xs text-red-700 sm:col-span-2">이 반품 행 삭제</button>
      </div>)}
      <button type="button" onClick={()=>onChange({items:[...block.items,emptyRow()]})} className="inline-flex items-center gap-1 rounded-lg border border-dashed px-3 py-2 text-sm text-[#13406E]"><Plus className="h-4 w-4" />이 거래처에 반품 품목 추가</button>
    </>}
  </div>;
}
