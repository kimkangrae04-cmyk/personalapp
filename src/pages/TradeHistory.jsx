import { friendlyError } from '@/lib/format';
import { isPlanned } from '@/lib/purchase-status';
import { useVat } from '@/hooks/use-vat';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import NickBadge from '@/components/NickBadge';
import { useQuery } from '@tanstack/react-query';
import PartDetailModal from '@/components/PartDetailModal';
import { usePartOems, withOem } from '@/lib/part-oem';
import { usePartNicknames, withNicknames } from '@/lib/part-nicknames';
import { ArrowLeft, Loader2, RefreshCw, Search } from 'lucide-react';
import { loadReturns, normalizeName } from '@/lib/catalog';
import { historyUrl, loadParts, loadPurchaseHistory, partKey } from '@/lib/parts';
import { filterHistory, selectHistory, vendorPrices } from '@/lib/trade-history';
import { num, won } from '@/lib/format';
import { NicknameLineByKey } from '@/components/PartNicknames';
import { PartFlagIconsByKey, useFlagStripe } from '@/components/PartFlags';
import OemLine from '@/components/OemLine';

export default function TradeHistory({ mode }) {
  const { lineAmount } = useVat();
  const [params] = useSearchParams();
  const name = params.get('name') || '';
  const key = params.get('key') || '';
  const isPart = mode === 'part';
  const isManufacturer = mode === 'manufacturer';
  const [returned,setReturned] = useState([]);
  const [kind,setKind] = useState('purchase');
  const [items,setItems] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [vendor,setVendor] = useState('');
  const [start,setStart] = useState('');
  const [end,setEnd] = useState('');
  const [page,setPage] = useState(1);
  // 품번·제품명을 누르면 부품 상세 팝업을 연다
  const navigate = useNavigate();
  const stripe = useFlagStripe();
  const [detail,setDetail] = useState(null);
  const { data: allParts = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const oems = usePartOems();
  const nicks = usePartNicknames();
  const openPart = (item) => { const k = partKey(item); const p = allParts.find((x) => x.key === k); if (p) setDetail(withNicknames(withOem(p, oems.get(k)), nicks.get(k))); else navigate(historyUrl(item)); };
  const [revision,setRevision] = useState(0);
  useEffect(()=>{
    let alive = true;
    setLoading(true);setError('');setItems([]);setReturned([]);setKind('purchase');setQuery('');setVendor('');setStart('');setEnd('');setPage(1);
    if (!(isPart ? key : name)) { setError('조회할 부품 또는 거래처가 지정되지 않았습니다.');setLoading(false);return; }
    const query = isPart || isManufacturer ? {} : {vendor_name:name};
    Promise.all([loadPurchaseHistory(query),loadReturns(query)]).then(([rows,returns])=>{
      if(!alive)return;
      if(isManufacturer) {
        // 제조사 칸에 고른 제조사만. 정품(OEM) 제조사로만 적힌 품목은 넣지 않는다.
        rows=rows.filter(item=>normalizeName(item.manufacturer)===normalizeName(name));
        const manufacturerPurchaseIds=new Set(rows.map(item=>item.id));
        returns=returns.filter(item=>normalizeName(item.manufacturer)===normalizeName(name) || manufacturerPurchaseIds.has(item.source_purchase_id));
      }
      setItems(selectHistory(rows,isPart ? key : ''));
      setReturned(selectHistory(returns.filter(item=>!isPart || (item.part_key || partKey(item))===key).map(item=>({...item,purchase_date:item.return_date}))));
    }).catch(err=>{if(alive)setError(friendlyError(err) || '거래 내역을 불러오지 못했습니다.');})
      .finally(()=>{if(alive)setLoading(false);});
    return ()=>{alive=false;};
  },[isPart,isManufacturer,key,name,revision]);
  const records=kind==='return'?returned:items;
  const filtered = useMemo(()=>filterHistory(records,{query,vendor,start,end}),[records,query,vendor,start,end]);
  const comparisons = useMemo(()=>vendorPrices(filtered.filter(item=>!isPlanned(item))),[filtered]);
  const vendors = useMemo(()=>[...new Set([...items,...returned].map(item=>item.vendor_name).filter(Boolean))].sort(),[items,returned]);
  const pages=Math.max(1,Math.ceil(filtered.length/50)), current=Math.min(page,pages);
  const part=items[0] || returned[0];
  const change=(setter)=>(event)=>{setter(event.target.value);setPage(1);};
  const total=filtered.filter(item=>!isPlanned(item)).reduce((sum,item)=>sum+lineAmount(item),0);
  return <div className="space-y-5">
    <Link to={isPart?'/parts':isManufacturer?'/manufacturers':'/vendors'} className="inline-flex items-center gap-1 text-sm text-[#6B7684]"><ArrowLeft className="h-4 w-4" />{isPart?'부품 목록':isManufacturer?'제조사':'거래처'}</Link>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">{isPart?'부품 거래 히스토리':name+(isManufacturer?' 제조사 거래 히스토리':' 거래 히스토리')}</h1>
        {isPart && part && <p className="mt-2 text-sm">{part.part_no || '품번 없음'} · {part.manufacturer || '제조사 미등록'} · {part.product_name}</p>}
        <p className="mt-2 text-sm text-[#6B7684]">{isPart?'동일 품번·제조사의 모든 거래처 매입·반품 이력입니다. 거래마다 저장된 단가를 표시합니다.':isManufacturer?'이 제조사의 부품을 어느 거래처에서 언제 매입·반품했는지 검색할 수 있습니다.':'이 거래처의 모든 부품 매입·반품을 검색할 수 있습니다.'}</p>
      </div>
      <button type="button" disabled={loading} onClick={()=>setRevision(v=>v+1)} className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm"><RefreshCw className="h-4 w-4" />새로고침</button>
    </div>
    {loading ? <div className="flex justify-center gap-2 py-16"><Loader2 className="h-5 w-5 animate-spin" />거래 내역을 불러오는 중입니다</div> :
    error ? <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}<button type="button" onClick={()=>setRevision(v=>v+1)} className="ml-3 underline">다시 시도</button></div> : <>
      <div className="flex gap-2" role="group" aria-label="이력 종류">
        <button type="button" aria-pressed={kind==='purchase'} onClick={()=>{setKind('purchase');setPage(1);}} className={kind==='purchase'?'rounded-full bg-[#13406E] px-4 py-2 text-sm text-white':'rounded-full border bg-white px-4 py-2 text-sm'}>매입 이력 ({items.length})</button>
        <button type="button" aria-pressed={kind==='return'} onClick={()=>{setKind('return');setPage(1);}} className={kind==='return'?'rounded-full bg-[#13406E] px-4 py-2 text-sm text-white':'rounded-full border bg-white px-4 py-2 text-sm'}>반품 이력 ({returned.length})</button>
      </div>
      <div className="space-y-3 rounded-2xl border bg-white p-4">
        <label className="flex items-center gap-2 rounded-lg border px-3 py-2"><Search className="h-4 w-4 text-[#8A93A0]" /><input aria-label="거래 내역 검색" value={query} onChange={change(setQuery)} placeholder="품번, 제조사, 제품명, 거래처, 비고, 날짜, 단가 검색" className="w-full text-sm outline-none" /></label>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          {(isPart || isManufacturer) && <label>거래처<select aria-label="거래처 필터" value={vendor} onChange={change(setVendor)} className="ml-2 rounded-lg border px-3 py-2"><option value="">모든 거래처</option>{vendors.map(v=><option key={v} value={v}>{v}</option>)}</select></label>}
          <label>시작일<input aria-label="시작일" type="date" value={start} onChange={change(setStart)} className="ml-2 rounded-lg border px-3 py-2" /></label>
          <label>종료일<input aria-label="종료일" type="date" value={end} onChange={change(setEnd)} className="ml-2 rounded-lg border px-3 py-2" /></label>
          <button type="button" onClick={()=>{setQuery('');setVendor('');setStart('');setEnd('');setPage(1);}} className="rounded-lg border px-3 py-2 text-[#6B7684]">필터 초기화</button>
        </div>
        {start && end && start>end && <p role="alert" className="text-sm text-red-700">시작일은 종료일보다 늦을 수 없습니다.</p>}
      </div>
      <p className="text-sm text-[#6B7684]">전체 {num(records.length)}건 · 검색 결과 {num(filtered.length)}건 · {kind==='return'?'반품':'매입'} 합계 {won(total)}</p>
      {isPart && kind==='purchase' && comparisons.length>0 && <section className="space-y-2"><h2 className="text-base font-semibold">거래처별 매입가 비교</h2><p className="text-xs text-[#6B7684]">현재 검색·기간 조건에 해당하는 기록 기준입니다. 최근 단가는 각 거래처의 마지막 거래 단가입니다.</p>
        <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[700px] text-sm"><thead className="bg-[#FAFBFC]"><tr>{['거래처','최근 거래일','최근 단가','최저 단가','최고 단가','거래 건수'].map(t=><th key={t} className="px-4 py-3 text-left font-medium">{t}</th>)}</tr></thead><tbody>{comparisons.map(row=><tr key={row.vendor} className="border-t"><td className="px-4 py-3"><Link to={'/vendors/history?name='+encodeURIComponent(row.vendor)} className="text-[#13406E] underline">{row.vendor}</Link></td><td className="px-4 py-3">{row.latest_date}</td><td className="px-4 py-3">{won(row.latest_price)}</td><td className="px-4 py-3">{won(row.min)}</td><td className="px-4 py-3">{won(row.max)}</td><td className="px-4 py-3">{num(row.count)}</td></tr>)}</tbody></table></div>
      </section>}
      <section className="space-y-2"><h2 className="text-base font-semibold">전체 거래 내역</h2>
      {!filtered.length ? <p className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-[#6B7684]">{records.length?'검색 조건에 맞는 거래가 없습니다.':'등록된 거래 내역이 없습니다.'}</p> :
      <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[1100px] text-sm"><thead className="bg-[#FAFBFC]"><tr>{[kind==='return'?'반품일':'매입일','거래처','품번','제조사','제품명','수량',kind==='return'?'반품 단가':'매입 단가','금액','비고'].map(t=><th key={t} className="px-4 py-3 text-left font-medium">{t}</th>)}</tr></thead>
        <tbody>{filtered.slice((current-1)*50,current*50).map(item=><tr key={item.id} className={'border-t align-top '+stripe(item.part_key || partKey(item))}>
          <td className="whitespace-nowrap px-4 py-3"><Link to={kind==='return'?'/returns?date='+item.return_date:'/history/'+item.purchase_date} className="text-[#13406E] underline">{item.purchase_date}</Link><NickBadge item={item} className="ml-1.5 align-middle" /></td>
          <td className="px-4 py-3"><Link to={'/vendors/history?name='+encodeURIComponent(item.vendor_name)} className="text-[#13406E] underline">{item.vendor_name}</Link></td>
          <td className="px-4 py-3"><button type="button" onClick={()=>openPart(item)} title="부품 상세 보기" className="text-left text-[#13406E] underline">{item.part_no || '품번 없음'}</button><OemLine item={item} /><NicknameLineByKey partKey={partKey(item)} className="mt-0.5" /><PartFlagIconsByKey partKey={item.part_key || partKey(item)} className="mt-1 flex" /></td><td className="px-4 py-3">{item.manufacturer || '-'}</td>
          <td className="px-4 py-3"><button type="button" onClick={()=>openPart(item)} title="부품 상세 보기" className="text-left text-[#13406E] underline">{item.product_name || '-'}</button>{kind==='purchase' && <span className={isPlanned(item)?'mt-1 block text-xs text-amber-800':'mt-1 block text-xs text-green-700'}>{isPlanned(item)?'매입 예정 · 미확인':'매입 완료'}</span>}</td><td className="px-4 py-3 text-right">{num(item.quantity)}</td><td className="px-4 py-3 text-right">{won(item.unit_price)}</td><td className="px-4 py-3 text-right">{won(lineAmount(item))}</td><td className="max-w-[200px] whitespace-pre-wrap break-words px-4 py-3">{item.memo}</td>
        </tr>)}</tbody></table></div>}</section>
      {pages>1 && <div className="flex justify-end gap-3 text-sm"><button type="button" disabled={current===1} onClick={()=>setPage(current-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">이전</button><span>{current} / {pages}</span><button type="button" disabled={current===pages} onClick={()=>setPage(current+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">다음</button></div>}
    </>}
    {detail && <PartDetailModal part={detail} onClose={()=>setDetail(null)} onPart={setDetail} />}
  </div>;
}
