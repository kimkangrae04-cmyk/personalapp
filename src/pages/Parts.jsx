import { friendlyError } from '@/lib/format';
import PartDetailModal from '@/components/PartDetailModal';
import PartAdvancedModal from '@/components/PartAdvancedModal';
import PartsControls from '@/components/PartsControls';
import { selectParts } from '@/lib/part-filters';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, List, Loader2, Package, Pencil, Plus, RefreshCw, Search, ShoppingCart } from 'lucide-react';
import { addToCart } from '@/lib/cart';
import PartCardGrid from '@/components/PartCardGrid';
import { usePartImages } from '@/hooks/use-part-images';
import { loadParts } from '@/lib/parts';
import { usePartOems, withOem } from '@/lib/part-oem';
import { usePartNicknames, withNicknames } from '@/lib/part-nicknames';
import { NicknameLine } from '@/components/PartNicknames';
import { PartFlagIcons } from '@/components/PartFlags';
import { flagStripe, usePartFlags } from '@/lib/part-flags';
import { classValue, useFacetList, usePartClasses } from '@/lib/part-class';
import { facetCounts } from '@/lib/part-facets';
import PartClassFilter, { matchesClass, partSystemKeys, partTypeKey } from '@/components/PartClassFilter';
import FacetManagerModal from '@/components/FacetManagerModal';
import ClassifyPartsModal from '@/components/ClassifyPartsModal';
import ClassBadges from '@/components/ClassBadges';
import NewPartModal from '@/components/NewPartModal';
import PartBasicsEditor from '@/components/PartBasicsEditor';
import WorkspaceModal from '@/components/WorkspaceModal';
import CopyPartNo from '@/components/CopyPartNo';
import SpecBadges from '@/components/SpecBadges';
import FitmentBadges from '@/components/FitmentBadges';
import FitmentFilter from '@/components/FitmentFilter';
import { emptyFitFilter, matchesFitment } from '@/lib/part-fitment';
import { usePartFitments, withFitments } from '@/lib/part-fitment-store';
import { usePartSpecs } from '@/lib/part-spec-store';
import { num, won } from '@/lib/format';

const VIEW_KEY = 'parts-view';
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'card' ? 'card' : 'table'; } catch { return 'table'; } };

export default function Parts() {
  const [rawParts,setParts] = useState([]);
  const oems = usePartOems();
  const nicks = usePartNicknames();
  const flagsOf = usePartFlags();
  const facets = useFacetList();
  const classes = usePartClasses();
  const fits = usePartFitments();
  const specs = usePartSpecs();
  // 정품 번호는 사용자가 정한 순서(맨 앞이 대표)를 반영한다. 분류(종류·장착 부위)도 붙인다.
  const parts = useMemo(() => rawParts.map(part => { const c = classValue(classes.get(part.key), facets); return { ...withFitments(withNicknames(withOem(part, oems.get(part.key)), nicks.get(part.key)), fits.get(part.key), specs.get(part.key)?.specs), class_type: c.type, class_systems: c.systems }; }), [rawParts, oems, nicks, classes, facets, fits, specs]);
  const [classSel,setClassSel] = useState({ type: '', system: '' });
  const [fitSel,setFitSel] = useState(emptyFitFilter); // 적용 차량(모델·마력·배기 규제)
  const [facetOpen,setFacetOpen] = useState(false);
  const [classifyOpen,setClassifyOpen] = useState(false);
  const [renaming,setRenaming] = useState(null);
  const afterRename=(oldKey,newKey,name)=>{setSelected(prev=>prev.map(k=>k===oldKey?newKey:k));setActionMessage(`부품 정보를 수정했습니다 (${name}). 모든 매입 내역에 바뀐 이름으로 표시됩니다.`);};
  const [newOpen,setNewOpen] = useState(false);
  const [selected,setSelected]=useState([]);
  const [detailPart,setDetailPart]=useState(null);
  const [advanced,setAdvanced]=useState(false);
  const [actionMessage,setActionMessage]=useState('');
  const [query,setQuery] = useState('');
  const [sort,setSort] = useState('recent');
  const [selectedVendors,setSelectedVendors] = useState([]);
  const [selectedManufacturers,setSelectedManufacturers] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [page,setPage] = useState(1);
  const [view,setViewState] = useState(readView);
  const {images,refetch:refetchImages} = usePartImages();
  const setView = value => { setViewState(value); try { localStorage.setItem(VIEW_KEY,value); } catch { /* 저장 불가 환경 */ } };
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { setParts(await loadParts()); refetchImages(); }
    catch (err) { setError(friendlyError(err) || '부품 목록을 불러오지 못했습니다.'); }
    finally { setLoading(false); }
  },[refetchImages]);
  useEffect(() => { refresh(); },[refresh]);
  const searched = useMemo(() => selectParts(parts,{query,sort,vendors:selectedVendors,manufacturers:selectedManufacturers}),[parts,query,sort,selectedVendors,selectedManufacturers]);
  const classed = useMemo(() => searched.filter(part => matchesClass(part, classSel)),[searched,classSel]);
  const filtered = useMemo(() => classed.filter(part => matchesFitment(part.fitments, fitSel)),[classed,fitSel]);
  const fitted = useMemo(() => searched.filter(part => matchesFitment(part.fitments, fitSel)),[searched,fitSel]);
  const classCounts = useMemo(() => facetCounts(fitted,{ getType: partTypeKey, getSystems: partSystemKeys, typeId: classSel.type === 'none' ? '' : classSel.type }),[fitted,classSel.type]);
  const chosenParts=parts.filter(part=>selected.includes(part.key));
  const toggle=key=>setSelected(prev=>prev.includes(key)?prev.filter(item=>item!==key):[...prev,key]);
  const pages = Math.max(1,Math.ceil(filtered.length/50));
  const current = Math.min(page,pages);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="flex items-center gap-2 text-[26px] font-semibold"><Package className="h-6 w-6 text-[#13406E]" />부품 목록</h1>
        <p className="mt-2 text-sm text-[#6B7684]">매입에 저장한 부품을 자동으로 모았습니다. 매입 전 부품은 '부품 직접 추가'로 미리 만들 수 있습니다. 같은 품번·제조사는 한 항목으로 표시하며, 품번이 없으면 제품명으로 구분합니다.</p>
        <p className="mt-1 text-xs text-[#8A93A0]">부품을 클릭하면 거래처별 단가와 전체 거래 히스토리를 볼 수 있습니다. 목록의 단가는 최근 매입 기준입니다.</p>
      </div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setNewOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#13406E] px-4 py-2 text-sm text-white"><Plus className="h-4 w-4" />부품 직접 추가</button>
      <button type="button" onClick={refresh} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm"><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />새로고침</button></div>
    </div>
    <label className="flex items-center gap-2 rounded-xl border bg-white px-4 py-3">
      <Search className="h-4 w-4 text-[#8A93A0]" />
      <input aria-label="부품 검색" placeholder="품번, 제조사, 제품명, 닉네임, 적용 차량, 거래처, 비고 검색" value={query} onChange={(e)=>{setQuery(e.target.value);setPage(1);}} className="w-full bg-transparent text-sm outline-none" />
    </label>
    <PartsControls parts={parts} sort={sort} vendors={selectedVendors} manufacturers={selectedManufacturers}
      onSort={value=>{setSort(value);setPage(1);}}
      onVendors={values=>{setSelectedVendors(values);setPage(1);}}
      onManufacturers={values=>{setSelectedManufacturers(values);setPage(1);}}
      onReset={()=>{setSort('recent');setSelectedVendors([]);setSelectedManufacturers([]);setFitSel(emptyFitFilter());setPage(1);}} />
    <PartClassFilter facets={facets} counts={classCounts} value={classSel} onChange={value=>{setClassSel(value);setPage(1);}} />
    <FitmentFilter parts={classed} value={fitSel} onChange={value=>{setFitSel(value);setPage(1);}} />
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      <button type="button" onClick={()=>setClassifyOpen(true)} className="rounded-lg border border-[#13406E] px-3 py-1.5 text-[#13406E]">분류 정리</button>
      <button type="button" onClick={()=>setFacetOpen(true)} className="rounded-lg border px-3 py-1.5 text-[#5C6672]">분류 관리</button>
      <span className="text-xs text-[#8A93A0]">부품 종류(볼트·너트…)를 누른 뒤 장착 부위(엔진·휠…)로 좁혀 찾을 수 있습니다.</span>
    </div>
    {facetOpen && <FacetManagerModal onClose={()=>setFacetOpen(false)} />}
    {newOpen && <NewPartModal parts={parts} onClose={()=>setNewOpen(false)} onCreated={async()=>{await refresh();setActionMessage('부품을 만들었습니다. 매입 입력 때 후보로도 나옵니다.');}} />}
    {classifyOpen && <ClassifyPartsModal parts={parts} onClose={()=>setClassifyOpen(false)} />}
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3">
      <span className="mr-auto text-sm font-medium">선택 {chosenParts.length}종</span>
      <button type="button" onClick={()=>setSelected(prev=>[...new Set([...prev,...filtered.map(part=>part.key)])])} className="rounded-lg border px-3 py-2 text-sm">검색 결과 전체 선택</button>
      <button type="button" onClick={()=>setSelected([])} className="rounded-lg border px-3 py-2 text-sm">선택 해제</button>
      <button type="button" disabled={!chosenParts.length} onClick={()=>setAdvanced(true)} className="rounded-lg border border-[#13406E] px-4 py-2 text-sm text-[#13406E] disabled:opacity-40">고급 작업</button>
      <button type="button" disabled={!chosenParts.length} onClick={()=>{addToCart(chosenParts);setActionMessage(`카트에 ${chosenParts.length}종을 담았습니다. 위쪽 '카트' 메뉴에서 확인하세요.`);}} className="inline-flex items-center gap-1 rounded-lg border border-[#13406E] px-4 py-2 text-sm text-[#13406E] disabled:opacity-40"><ShoppingCart className="h-4 w-4" />카트에 담기</button>
    </div>
    <p className="text-xs text-[#6B7684]">체크는 고급 작업·카트 담기 대상을 선택합니다. 부품 {view==='card'?'카드':'행이나 품번·제품명'}을 클릭하면 상세 팝업이 열립니다. 사진은 카드나 상세 팝업에서 첨부할 수 있습니다. 선택은 페이지·검색 조건을 바꿔도 유지됩니다.</p>
    {actionMessage && <p role="status" className="rounded-lg bg-[#EEF3F9] p-3 text-sm">{actionMessage}</p>}
    {detailPart && <PartDetailModal part={detailPart} onClose={()=>setDetailPart(null)} onPart={setDetailPart} onChanged={refresh} onRenamed={(newKey,name)=>{const old=detailPart.key;setDetailPart(null);afterRename(old,newKey,name);}} />}
    {renaming && <WorkspaceModal open onClose={()=>setRenaming(null)} title="품명·제조사·품번 수정" description="이 부품의 모든 매입·반품 기록에 반영됩니다.">
      <div className="rounded-xl bg-[#F5F7FA] p-3.5"><PartBasicsEditor key={renaming.key} part={renaming} parts={parts} autoFocus="product_name" onSaved={async(newKey,values)=>{const old=renaming.key;await refresh();setRenaming(null);afterRename(old,newKey,values.product_name || values.part_no);}} /></div>
    </WorkspaceModal>}
    {advanced && <PartAdvancedModal parts={chosenParts} onClose={()=>setAdvanced(false)} onChanged={refresh} />}
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button type="button" onClick={refresh} className="ml-3 underline">다시 시도</button></div> :
    loading ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#6B7684]"><Loader2 className="h-4 w-4 animate-spin" />부품을 불러오는 중입니다</div> :
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#6B7684]">전체 {num(parts.length)}종 · 검색 결과 {num(filtered.length)}종</p>
        <div role="group" aria-label="보기 방식" className="inline-flex rounded-xl border border-[#E1E5EA] bg-white p-1">
          {[['table','표',List],['card','카드',LayoutGrid]].map(([value,label,Icon])=><button key={value} type="button" aria-pressed={view===value} onClick={()=>setView(value)}
            className={'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition '+(view===value?'bg-[#13406E] text-white':'text-[#5C6672] hover:text-[#13406E]')}><Icon className="h-3.5 w-3.5" />{label}</button>)}
        </div>
      </div>
      {!filtered.length ? <div className="rounded-2xl border border-dashed bg-white p-12 text-center text-sm text-[#6B7684]">{parts.length ? '검색 결과가 없습니다.' : <><p>등록된 부품이 없습니다.</p><Link className="mt-3 inline-block text-[#13406E] underline" to="/new">매입 등록하기</Link></>}</div> :
      view==='card' ? <PartCardGrid parts={filtered.slice((current-1)*50,current*50)} images={images} selected={selected} onToggle={toggle} onOpen={setDetailPart} onRename={setRenaming} /> :
      <div className="overflow-x-auto rounded-2xl border bg-white">
        <table className="w-full min-w-[950px] text-sm">
          <thead className="bg-[#FAFBFC] text-xs text-[#6B7684]"><tr>{['선택','사진','품번','제조사','제품명','거래처','전체 거래처 최근 단가','누적 수량 (매입 완료)','최근 매입일','비고'].map(label=><th key={label} className="px-4 py-3 text-left font-medium">{label}</th>)}</tr></thead>
          <tbody>{filtered.slice((current-1)*50,current*50).map(part=><tr key={part.key} tabIndex={0} onClick={()=>setDetailPart(part)} onKeyDown={event=>{if(event.target===event.currentTarget && (event.key==='Enter'||event.key===' ')){event.preventDefault();setDetailPart(part);}}} aria-label={(part.part_no || part.product_name)+' 상세 보기'} className={'cursor-pointer border-t align-top hover:bg-[#F8FAFC] focus:outline focus:outline-[#13406E] '+flagStripe(flagsOf(part.key).level)}>
            <td className="px-4 py-3" onClick={event=>event.stopPropagation()}><input type="checkbox" aria-label={(part.part_no || part.product_name)+' 선택'} checked={selected.includes(part.key)} onChange={()=>toggle(part.key)} /></td>
            <td className="px-2 py-2"><div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-[#EEF0F3] bg-[#F5F7FA]">{images.get(part.key)?<img src={images.get(part.key)} alt="" loading="lazy" className="h-full w-full object-cover" />:<Package className="h-4 w-4 text-[#C5CBD3]" strokeWidth={1.5} />}</div></td>
            <td className="px-4 py-3 font-medium"><span className="inline-flex items-center gap-1"><CopyPartNo value={part.part_no} /><PartFlagIcons labeled flags={flagsOf(part.key)} /></span>{part.oem_numbers?.length>0 && <span className="mt-0.5 block text-[11.5px] font-normal leading-4 text-[#8A93A0] tabular-nums" title={'정품(OEM) 번호: '+part.oem_numbers.join(', ')}>OEM {part.oem_numbers[0]}{part.oem_numbers.length>1 && <span className="ml-1 text-[#AFB6C0]">+{part.oem_numbers.length-1}</span>}</span>}</td><td className="px-4 py-3">{part.manufacturer || '-'}</td><td className="px-4 py-3"><span className="inline-flex items-start gap-1"><button type="button" onClick={event=>{event.stopPropagation();setDetailPart(part);}} className="text-left text-[#13406E] underline">{part.product_name || '부품 상세'}</button><button type="button" onClick={event=>{event.stopPropagation();setRenaming(part);}} title="품명·제조사·품번 수정" aria-label={(part.product_name || part.part_no)+' 수정'} className="shrink-0 rounded p-0.5 text-[#98A1AC] hover:bg-[#EEF3F9] hover:text-[#13406E]"><Pencil className="h-3.5 w-3.5" /></button></span><NicknameLine names={part.nicknames} className="mt-1" /><ClassBadges part={part} className="mt-1" /><FitmentBadges partKey={part.key} className="mt-1" /><SpecBadges partKey={part.key} className="mt-1" /></td>
            <td className="min-w-[90px] max-w-[180px] px-4 py-3">{part.vendors.join(', ') || '-'}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{won(part.unit_price)}</td>
            <td className="px-4 py-3 text-right tabular-nums">{num(part.total_quantity)}{part.planned_quantity>0 && <span className="mt-1 block text-xs text-amber-800">예정 {num(part.planned_quantity)}개 별도</span>}</td><td className="whitespace-nowrap px-4 py-3">{part.last_date ? <Link onClick={event=>event.stopPropagation()} to={'/history/'+part.last_date} className="text-[#13406E] underline">{part.last_date}</Link> : <span className="rounded bg-[#F1F3F5] px-1.5 py-0.5 text-[11.5px] text-[#5C6672]">직접 등록 · 매입 전</span>}</td>
            <td className="max-w-[200px] whitespace-pre-wrap break-words px-4 py-3">{part.memo}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {pages>1 && <div className="flex items-center justify-end gap-3 text-sm"><button type="button" disabled={current===1} onClick={()=>setPage(current-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">이전</button><span>{current} / {pages}</span><button type="button" disabled={current===pages} onClick={()=>setPage(current+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">다음</button></div>}
    </>}
  </div>;
}
