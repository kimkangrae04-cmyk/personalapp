import NickBadge from '@/components/NickBadge';
import { matchesQuery } from '@/lib/search';
import { friendlyError } from '@/lib/format';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { loadReturns } from '@/lib/catalog';
import { historyUrl, partKey } from '@/lib/parts';
import { num, won } from '@/lib/format';
import { PartFlagIconsByKey, useFlagStripe } from '@/components/PartFlags';
import { useVat } from '@/hooks/use-vat';
export default function Returns() {
  const [params]=useSearchParams(),{lineAmount}=useVat();
  const stripe=useFlagStripe();
  const [items,setItems]=useState([]),[query,setQuery]=useState(''),[date,setDate]=useState(params.get('date') || ''),[page,setPage]=useState(1),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const load=useCallback(async()=>{setLoading(true);setError('');try{setItems(await loadReturns());}catch(err){setError(friendlyError(err) || '반품 내역을 불러오지 못했습니다.');}finally{setLoading(false);}},[]);
  useEffect(()=>{load();},[load]);
  // 다른 화면(부품 반품 이력)에서 날짜를 눌러 들어오면 그 날짜로 맞춘다
  const paramDate=params.get('date') || '';
  useEffect(()=>{setDate(paramDate);setPage(1);},[paramDate]);
  const filtered=useMemo(()=>items.filter(item=>(!date || item.return_date===date) && matchesQuery([item.part_no,item.manufacturer,item.product_name,item.vendor_name,item.memo,item.return_date],query)),[items,query,date]);
  const pages=Math.max(1,Math.ceil(filtered.length/50)),current=Math.min(page,pages);
  return <div className="space-y-5"><div className="flex justify-between gap-3"><h1 className="text-2xl font-semibold">반품 내역</h1><Link to="/returns/new" className="rounded-lg bg-[#13406E] px-4 py-2 text-sm text-white">새 반품일 등록</Link></div>
    <div className="flex flex-wrap gap-3 rounded-xl border bg-white p-4"><input aria-label="반품 내역 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="부품·제조사·거래처·비고 검색" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" /><input aria-label="반품일 필터" type="date" value={date} onChange={e=>{setDate(e.target.value);setPage(1);}} className="rounded-lg border px-3 py-2" /><button onClick={()=>{setDate('');setQuery('');setPage(1);}} className="text-sm">전체 보기</button></div>
    {error?<p role="alert" className="text-red-700">{error}<button onClick={load} className="ml-3 underline">다시 시도</button></p>:loading?<p>불러오는 중입니다…</p>:<>
      <p className="text-sm text-[#6B7684]">반품 {num(filtered.length)}건 · 반품 합계 {won(filtered.reduce((sum,item)=>sum+lineAmount(item),0))}</p>
      <div className="overflow-auto rounded-xl border bg-white"><table className="w-full min-w-[1050px] text-sm"><thead className="bg-[#FAFBFC]"><tr>{['반품일','거래처','품번','제조사','제품명','반품 수량','단가','금액','원래 매입일','비고'].map(label=><th key={label} className="px-3 py-3 text-left font-medium">{label}</th>)}</tr></thead>
        <tbody>{filtered.slice((current-1)*50,current*50).map(item=><tr key={item.id} className={'border-t align-top '+stripe(item.part_key || partKey(item))}><td className="whitespace-nowrap p-3">{item.return_date}<NickBadge item={item} className="ml-1.5 align-middle" /></td><td className="p-3">{item.vendor_name}</td><td className="p-3"><Link to={historyUrl(item)} className="text-[#13406E] underline">{item.part_no || '품번 없음'}</Link><PartFlagIconsByKey partKey={item.part_key || partKey(item)} className="mt-1 flex" /></td><td className="p-3">{item.manufacturer || '-'}</td><td className="p-3"><Link to={historyUrl(item)} className="text-[#13406E] underline">{item.product_name}</Link></td><td className="p-3">{num(item.quantity)}</td><td className="p-3">{won(item.unit_price)}</td><td className="p-3">{won(lineAmount(item))}</td><td className="whitespace-nowrap p-3"><Link to={'/history/'+item.source_purchase_date} className="text-[#13406E] underline">{item.source_purchase_date}</Link></td><td className="max-w-[200px] whitespace-pre-wrap break-words p-3">{item.memo}</td></tr>)}</tbody>
      </table>{!filtered.length && <p className="p-10 text-center text-sm text-[#6B7684]">등록된 반품 또는 검색 결과가 없습니다.</p>}</div>
      {pages>1 && <div className="flex justify-end gap-3 text-sm"><button disabled={current===1} onClick={()=>setPage(current-1)}>이전</button><span>{current} / {pages}</span><button disabled={current===pages} onClick={()=>setPage(current+1)}>다음</button></div>}
    </>}
  </div>;
}
