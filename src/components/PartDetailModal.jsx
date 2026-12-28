import { confirmDialog } from '@/lib/confirm-dialog';
import { friendlyError } from '@/lib/format';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import WorkspaceModal from '@/components/WorkspaceModal';
import { partDetail, relatedParts, unlinkParts } from '@/lib/part-workspace';
import { ArrowLeft, Check, Loader2, Package, Pencil, Unlink } from 'lucide-react';
import { historyUrl } from '@/lib/parts';
import { vendorPrices } from '@/lib/trade-history';
import { isPlanned } from '@/lib/purchase-status';
import { num, won } from '@/lib/format';
import { useVat } from '@/hooks/use-vat';
import PartPhotoInput from '@/components/PartPhotoInput';
import OemNumbersEditor from '@/components/OemNumbersEditor';
import { NicknamesEditor } from '@/components/PartNicknames';
import { PartFlagIconsByKey, PartFlagNotice, PartHazardEditor } from '@/components/PartFlags';
import CautionNotice from '@/components/CautionNotice';
import { usePartNicknames } from '@/lib/part-nicknames';
import PartClassEditor from '@/components/PartClassEditor';
import PartBasicsEditor from '@/components/PartBasicsEditor';
import PartLinkAdder from '@/components/PartLinkAdder';
import PartSpecsPanel from '@/components/PartSpecsPanel';
import PartFitmentPanel, { FitmentList } from '@/components/PartFitmentPanel';
import { usePartFitments } from '@/lib/part-fitment-store';
import { SpecsView } from '@/components/SpecsEditor';
import { usePartImages } from '@/hooks/use-part-images';
import { ExtraPhotosEditor, PartPhotoThumbs, usePartPhotos } from '@/components/PartPhotoStrip';
import { removePartImage, setPartImage } from '@/lib/part-images';
import { usePartOems, withOem } from '@/lib/part-oem';
import { itemOemNumbers } from '@/lib/search';
import { classValue, useFacetList, usePartClasses } from '@/lib/part-class';
import { usePartSpecs } from '@/lib/part-spec-store';
import { savePartNote, usePartNotes } from '@/lib/part-notes';
import { manualTitle, necessityOf, useManuals } from '@/lib/manuals';
import { base44 } from '@/api/base44Client';
import { OemBadgeByKey, PartOemBadgeEditor } from '@/components/OemBadge';
import PartNeedEditor, { formatNeed, useNeedOf } from '@/components/PartNeedEditor';
import { queryClientInstance } from '@/lib/query-client';
export function priceChanges(rows) {
  const previous=new Map(),changes=new Map();
  for(const item of [...rows].sort((a,b)=>String(a.purchase_date).localeCompare(String(b.purchase_date)) || String(a.created_date || '').localeCompare(String(b.created_date || '')))){
    if(isPlanned(item))continue;
    const before=previous.get(item.vendor_name),price=Number(item.unit_price)||0;
    changes.set(item.id,before===undefined?null:price-before);previous.set(item.vendor_name,price);
  }
  return changes;
}

const LINK_KINDS=[['compatible','상호 호환 부품','서로 바꿔 쓸 수 있는 부품'],['sibling','형제(자매) 부품','좌·우처럼 짝이 되는 부품'],['needs','함께 필요한 부품 (의존)','이 부품을 교체할 때 같이 필요한 부품'],['usedBy','이 부품이 필요한 부품 (의존)','이 부품을 함께 쓰는 주 부품']];
const Row=({label,children})=><div className="flex gap-3 py-1.5 text-[13.5px]"><dt className="w-24 shrink-0 text-[#8A93A0]">{label}</dt><dd className="min-w-0 flex-1 text-[#16202A]">{children}</dd></div>;
const Empty=({children='-'})=><span className="text-[#B6BDC7]">{children}</span>;

const NOTE_INFO={
  purpose:{title:'왜 필요한 부품인가요?',add:'왜 필요한지 쓰기',placeholder:'예: 엔진 보링 때 피스톤이 커지므로 함께 교체. 마모되면 압축이 새서 출력이 떨어짐.'},
  description:{title:'부품 설명',add:'부품 설명 쓰기',placeholder:'예: 좌측(L/H)과 짝. 장착 시 브래킷 볼트 2개 함께 교체.'},
};
/** 부품 메모 한 칸(왜 필요한지 / 부품 설명). 보기에서는 쓴 글이 있을 때만 보이고(그 자리에서 수정 가능), 편집에서는 항상 보인다. */
function PartNoteBox({part,field='description',always=false}) {
  const info=NOTE_INFO[field];
  const notes=usePartNotes();
  const stored=notes.get(part.key);
  const text=stored?.[field] || '';
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const start=()=>{setDraft(text);setEditing(true);setError('');};
  const save=async()=>{setBusy(true);setError('');try{await savePartNote(part.key,draft,stored,field);setEditing(false);}catch(err){setError(friendlyError(err) || '저장하지 못했습니다.');}finally{setBusy(false);}};
  if(!always && !text && !editing)return null;
  return <section className={'rounded-xl border p-4 '+(field==='purpose'?'border-[#CFE0F1] bg-[#F7FAFD]':'border-[#E6E8EC]')}>
    <div className="mb-2 flex items-center gap-2"><h3 className="font-semibold">{info.title}</h3>{!editing && <button type="button" onClick={start} className="inline-flex items-center gap-1 text-[12.5px] text-[#13406E] underline"><Pencil className="h-3.5 w-3.5" />{text?'수정':info.add}</button>}</div>
    {editing?<div className="space-y-2">
      <textarea autoFocus value={draft} onChange={e=>setDraft(e.target.value)} disabled={busy} rows={4} maxLength={4000} placeholder={info.placeholder} className="w-full rounded-lg border border-[#DDE1E7] bg-white px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-[#13406E]" />
      <div className="flex items-center gap-2"><button type="button" disabled={busy || draft.trim()===text} onClick={save} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 py-2 text-[13px] text-white disabled:opacity-40">{busy?<Loader2 className="h-3.5 w-3.5 animate-spin" />:<Check className="h-3.5 w-3.5" />}저장</button><button type="button" disabled={busy} onClick={()=>setEditing(false)} className="rounded-lg border px-3 py-2 text-[13px] text-[#6B7684]">취소</button>{error && <span role="alert" className="text-[12px] text-[#B23B2E]">{error}</span>}</div>
    </div>:text?<p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#16202A]">{text}</p>:<p className="text-[12.5px] text-[#8A93A0]">아직 없습니다.</p>}
  </section>;
}

export default function PartDetailModal({part,onClose,onPart,onChanged,onRenamed}) {
  const [data,setData]=useState(null),[error,setError]=useState(''),{lineAmount}=useVat();
  const [version,setVersion]=useState(0),[unlinking,setUnlinking]=useState('');
  const [editing,setEditing]=useState(false);
  const nicknames=usePartNicknames().get(part.key)?.nicknames || [];
  const need=useNeedOf(part.key);
  const {images}=usePartImages();
  const photo=images.get(part.key) || '';
  const {extras,photos}=usePartPhotos(part.key,photo);
  const [picked,setPicked]=useState('');
  const big=photos.includes(picked)?picked:photos[0] || '';
  const oems=usePartOems(), classes=usePartClasses(), facets=useFacetList(), specsAll=usePartSpecs(), fitments=usePartFitments().get(part.key)?.fitments || [];
  useEffect(()=>{let alive=true;setData(null);setError('');partDetail(part.key).then(value=>{if(alive)setData(value);}).catch(err=>{if(alive)setError(friendlyError(err));});return()=>{alive=false;};},[part.key,version]);
  const [removing,setRemoving]=useState(false);
  const removeManual=async()=>{if(!(await confirmDialog({title:'직접 만든 이 부품을 목록에서 지울까요?',description:'매입 기록이 없는 부품만 지울 수 있습니다.',confirmLabel:'지우기'})))return;setRemoving(true);try{await base44.entities.ManualPart.delete(part.manual_id);queryClientInstance.invalidateQueries({queryKey:['purchase-candidates']});await onChanged?.();onClose();}catch(err){setError(friendlyError(err));}finally{setRemoving(false);}};
  const unlink=async edge=>{setUnlinking(edge.id);try{await unlinkParts(edge.id);setVersion(v=>v+1);}catch(err){setError(friendlyError(err));}finally{setUnlinking('');}};
  const vendors=data?vendorPrices(data.purchases.filter(item=>!isPlanned(item))):[];
  const changes=data?priceChanges(data.purchases):new Map();
  const related=data?relatedParts(data.edges,part.key):null;
  // 보기 화면에 모아 보여 줄 정보
  const fromParts=data?.parts.find(p=>p.key===part.key)?.item_oem_numbers || part.item_oem_numbers || [];
  const oemNumbers=withOem({item_oem_numbers:[...new Set([...fromParts,...(data?data.purchases.flatMap(item=>itemOemNumbers(item)):[])].filter(Boolean))]},oems.get(part.key)).oem_numbers;
  const cls=classValue(classes.get(part.key),facets);
  const specs=specsAll.get(part.key)?.specs || [];
  const vendorNames=data?[...new Set([...data.purchases,...data.returns].map(item=>item.vendor_name).filter(Boolean))]:[];
  const oemMakers=data?[...new Set(data.purchases.map(item=>item.oem_manufacturer).filter(Boolean))]:[];
  const returned=data?data.returns.reduce((s,item)=>s+Number(item.quantity || 0),0):0;
  const {data:manuals=[]}=useManuals();
  const usedIn=manuals.flatMap(manual=>(manual.parts||[]).filter(row=>row.part_key===part.key).map(row=>({manual,row})));

  const linksView=(allowUnlink,onlyFilled=false)=><div className="grid gap-3 md:grid-cols-2">
    {LINK_KINDS.filter(([kind])=>!onlyFilled || related[kind].length).map(([kind,title,hint])=>{const rows=related[kind];return <div key={kind} className="rounded-xl border border-[#E6E8EC] p-3">
      <div className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold">{title}</span><span className="text-[11.5px] text-[#8A93A0]">{hint}</span></div>
      {rows.length?<ul className="mt-2 space-y-1">{rows.map(({edge,key})=>{const match=data.parts.find(item=>item.key===key);return <li key={edge.id} className="flex items-center gap-2">{match?<button type="button" onClick={()=>{setEditing(false);onPart(match);}} className="min-w-0 flex-1 truncate text-left text-sm text-[#13406E] underline">{match.part_no || '-'} · {match.manufacturer || '-'} · {match.product_name}</button>:<span className="min-w-0 flex-1 text-sm text-gray-500">연결된 부품 (현재 매입 목록에 없음)</span>}<PartFlagIconsByKey partKey={key} />{allowUnlink && <button type="button" disabled={unlinking===edge.id} onClick={()=>unlink(edge)} title="연결 해제" aria-label="연결 해제" className="rounded-md p-1 text-[#98A1AC] hover:bg-[#FDF2F2] hover:text-[#B23B2E] disabled:opacity-40"><Unlink className="h-3.5 w-3.5" /></button>}</li>;})}</ul>:<p className="mt-2 text-[12.5px] text-[#8A93A0]">없음</p>}
    </div>;})}
  </div>;

  const toggle=<button type="button" onClick={()=>setEditing(v=>!v)} className={editing?'inline-flex items-center gap-1.5 rounded-xl border border-[#13406E] px-4 py-2 text-[13.5px] font-medium text-[#13406E] hover:bg-[#EEF3F9]':'inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#0F3358]'}>{editing?<><ArrowLeft className="h-4 w-4" />보기로 돌아가기</>:<><Pencil className="h-4 w-4" />편집</>}</button>;

  return <WorkspaceModal open onClose={onClose} title={editing?'부품 편집':'부품 상세'} description={editing?'사진 · 품명 · 제조사 · 품번 · OEM 배지 · 닉네임 · 정품(OEM) 번호 · 위험 품목 · 분류 · 적용 차량 · 스펙 · 부품 연결을 고칩니다. 다 고치면 "보기로 돌아가기"를 누르세요.':'부품 정보를 한눈에 봅니다. 정보를 고치려면 "편집"을 누르세요. 부품 설명은 여기서 바로 쓸 수 있습니다.'}>
    {error?<p role="alert" className="text-red-700">{error}</p>:!data?<p>상세 정보를 불러오는 중입니다…</p>:<div className="space-y-6">
      <div className="flex justify-end">{toggle}</div>

      {editing?<>
        {/* ===== 편집 ===== */}
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]"><div><PartPhotoInput variant="panel" label={(part.part_no || part.product_name)+' 사진'} value={photo} onChange={url=>setPartImage(part.key,url)} onRemove={()=>removePartImage(part.key)} /><ExtraPhotosEditor partKey={part.key} cover={photo} extras={extras} /></div>
        <div className="rounded-xl bg-[#F5F7FA] p-3.5 text-sm">
          <PartBasicsEditor key={part.key} part={part} parts={data.parts} onSaved={async(newKey,values)=>{await onChanged?.();onRenamed?.(newKey,values.product_name || values.part_no);}} />
          {part.manual_id && <p className="mt-2.5 inline-flex items-center gap-2 text-[13px]"><span className="rounded bg-[#EEF3F9] px-1.5 py-0.5 text-[12px] text-[#13406E]">직접 만든 부품</span>{part.manual_only && <button type="button" disabled={removing} onClick={removeManual} className="text-[12px] text-[#B23B2E] underline disabled:opacity-40">{removing?'지우는 중…':'이 부품 지우기'}</button>}</p>}
          <div className="mt-3 border-t border-[#E3E7ED] pt-3"><PartOemBadgeEditor key={'badge'+part.key} part={part} /></div><div className="mt-3 border-t border-[#E3E7ED] pt-3"><PartNeedEditor key={'need'+part.key} part={part} /></div><div className="mt-3 border-t border-[#E3E7ED] pt-3"><NicknamesEditor key={'nick'+part.key} part={part} /></div><div className="mt-3 border-t border-[#E3E7ED] pt-3"><OemNumbersEditor part={part} /></div><div className="mt-3 border-t border-[#E3E7ED] pt-3"><PartClassEditor part={part} /></div></div></div>
        <PartHazardEditor key={'hazard'+part.key} part={part} />
        <PartNoteBox key={'purpose-e'+part.key} part={part} field="purpose" always />
        <PartFitmentPanel key={'fit'+part.key} part={part} />
        <PartSpecsPanel key={'spec'+part.key} part={part} />
        <PartNoteBox key={'note-e'+part.key} part={part} field="description" always />
        <section><h3 className="mb-3 font-semibold">연결된 부품</h3>{linksView(true)}<div className="mt-3"><PartLinkAdder part={part} parts={data.parts} onLinked={()=>setVersion(v=>v+1)} /></div><p className="mt-2 text-xs text-[#6B7684]">여러 부품을 한 번에 연결하려면 부품 목록에서 체크한 뒤 고급 작업 → 부품 연동을 쓰세요.</p></section>
        <div className="flex justify-end">{toggle}</div>
      </>:<>
        {/* ===== 보기 ===== */}
        <PartFlagNotice partKey={part.key} onNavigate={onClose} />
        <CautionNotice part={part} />
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          <div><div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#F7F8FA]">{big?<img src={big} alt={(part.part_no || part.product_name)+' 사진'} className="h-full w-full object-contain p-3" />:<span className="flex flex-col items-center gap-1 text-[12px] text-[#AFB6C0]"><Package className="h-8 w-8" strokeWidth={1.3} />사진 없음</span>}</div><PartPhotoThumbs photos={photos} shown={big} onSelect={setPicked} /></div>
          <div className="rounded-xl bg-[#F5F7FA] p-4">
            <p className="text-[20px] font-semibold leading-snug text-[#16202A]"><OemBadgeByKey partKey={part.key} size="lg" className="mr-2 align-middle" />{part.product_name || <Empty>품명 없음</Empty>}</p>
            <p className="mt-1 text-[14px]"><b className="text-[#13406E]">{part.manufacturer || '제조사 미입력'}</b><span className="mx-2 text-[#C5CBD3]">|</span><span className="tabular-nums text-[#3F4954]">{part.part_no || '품번 없음'}</span>{part.manual_id && <span className="ml-2 rounded bg-[#EEF3F9] px-1.5 py-0.5 text-[11.5px] text-[#13406E]">직접 만든 부품</span>}</p>
            <dl className="mt-3 divide-y divide-[#E3E7ED] border-t border-[#E3E7ED]">
              {nicknames.length>0 && <Row label="닉네임"><span className="flex flex-wrap gap-1.5">{nicknames.map(n=><span key={n} className="rounded-md bg-white px-2 py-0.5 text-[12.5px] text-[#3F4954] ring-1 ring-[#E3E7ED]">{n}</span>)}</span></Row>}
              {oemNumbers.length>0 && <Row label="정품(OEM) 번호"><span className="flex flex-wrap gap-1.5">{oemNumbers.map((n,i)=><span key={n} className={'rounded-md px-2 py-0.5 text-[12.5px] tabular-nums '+(i===0?'bg-[#13406E] text-white':'bg-white text-[#3F4954] ring-1 ring-[#E3E7ED]')}>{i===0 && <span className="mr-1 text-[10.5px] opacity-80">대표</span>}{n}</span>)}</span></Row>}
              {oemMakers.length>0 && <Row label="OEM 제조사">{oemMakers.join(', ')}</Row>}
              {(cls.type || cls.systems.length>0) && <Row label="부품 분류"><span className="flex flex-wrap items-center gap-1.5">{cls.type && <span className="rounded-md bg-[#EEF3F9] px-2 py-0.5 text-[12.5px] font-medium text-[#13406E]">{cls.type}</span>}{cls.systems.map(name=><span key={name} className="rounded-md bg-white px-2 py-0.5 text-[12.5px] text-[#5C6672] ring-1 ring-[#E3E7ED]">{name}</span>)}</span></Row>}
              {fitments.length>0 && <Row label="적용 차량"><FitmentList list={fitments} /></Row>}
              {vendorNames.length>0 && <Row label="거래처">{vendorNames.join(', ')}</Row>}
              {formatNeed(need) && <Row label="필요 수량"><b className="tabular-nums">{formatNeed(need)}</b> <span className="text-[12px] text-[#8A93A0]">· 정기 재고 점검</span></Row>}
              <Row label="누적">매입 {num(part.total_quantity)}개 · 예정 {num(part.planned_quantity)}개 · 반품 {num(returned)}개</Row>
            </dl>
          </div>
        </div>
        <PartNoteBox key={'purpose'+part.key} part={part} field="purpose" />
        {specs.length>0 && <section className="rounded-xl border border-[#E6E8EC] p-4"><h3 className="mb-2 font-semibold">스펙</h3><SpecsView specs={specs} /></section>}
        <PartNoteBox key={'note'+part.key} part={part} field="description" />
        {usedIn.length>0 && <section className="rounded-xl border border-[#E6E8EC] p-4"><h3 className="mb-2 font-semibold">쓰이는 작업 (매뉴얼)</h3><ul className="space-y-2">{usedIn.map(({manual,row})=>{const n=necessityOf(row.necessity);return <li key={manual.id} className={'rounded-lg border-l-[5px] px-3 py-2 '+n.bar+' '+n.tint}><div className="flex flex-wrap items-center gap-2"><span className={'rounded-md px-2 py-0.5 text-[11.5px] font-semibold '+n.className}>{n.label}</span><Link to={'/manuals/'+manual.id} onClick={onClose} className="text-[13.5px] font-medium text-[#13406E] underline">{manualTitle(manual)}</Link>{row.quantity && <span className="text-[12px] text-[#6B7684]">필요 {row.quantity}개</span>}{row.safety_stock && <span className="text-[12px] text-[#6B7684]">· 적정 재고 {row.safety_stock}개</span>}</div>{row.reason && <p className="mt-1 whitespace-pre-wrap text-[13px] text-[#16202A]">{row.reason}</p>}</li>;})}</ul></section>}
        {LINK_KINDS.some(([kind])=>related[kind].length) && <section><h3 className="mb-3 font-semibold">연결된 부품</h3>{linksView(false,true)}</section>}
      </>}

      {!editing && <>
      <section><h3 className="mb-2 font-semibold">거래처별 매입 단가 요약 (부가세 별도)</h3><div className="overflow-auto"><table className="w-full min-w-[650px] text-sm"><thead><tr>{['거래처','최근 매입일','최근 단가','최저 단가','최고 단가','매입 건수'].map(label=><th key={label} className="p-2 text-left">{label}</th>)}</tr></thead><tbody>{vendors.map(row=><tr key={row.vendor} className="border-t"><td className="p-2">{row.vendor}</td><td className="p-2">{row.latest_date}</td><td className="p-2">{won(row.latest_price)}</td><td className="p-2">{won(row.min)}</td><td className="p-2">{won(row.max)}</td><td className="p-2">{row.count}</td></tr>)}</tbody></table></div>{!vendors.length && <p className="p-2 text-sm text-gray-500">매입 완료 기록이 없습니다.</p>}</section>
      <section><h3 className="mb-2 font-semibold">모든 매입일·거래처별 가격 변동</h3><p className="mb-2 text-xs text-[#6B7684]">가격 변동은 같은 거래처의 직전 매입 완료 단가와 비교합니다. 매입 예정은 비교 기준에서 제외합니다.</p><div className="max-h-80 overflow-auto"><table className="w-full min-w-[850px] text-sm"><thead className="sticky top-0 bg-white"><tr>{['매입일','거래처','상태','수량','단가','직전 대비','금액','OEM','비고'].map(label=><th key={label} className="p-2 text-left">{label}</th>)}</tr></thead><tbody>{data.purchases.map(item=><tr key={item.id} className="border-t align-top"><td className="whitespace-nowrap p-2">{item.purchase_date}</td><td className="p-2">{item.vendor_name}</td><td className="p-2">{isPlanned(item)?'매입 예정':'매입 완료'}</td><td className="p-2">{num(item.quantity)}</td><td className="p-2">{won(item.unit_price)}</td><td className="p-2">{!changes.has(item.id)||changes.get(item.id)===null?'-':(changes.get(item.id)>0?'+':'')+won(changes.get(item.id))}</td><td className="p-2">{won(lineAmount(item))}</td><td className="p-2">{[item.oem_part_no,item.oem_manufacturer].filter(Boolean).join(' · ') || '-'}</td><td className="max-w-[200px] whitespace-pre-wrap p-2">{item.memo}</td></tr>)}</tbody></table></div></section>
      <section><h3 className="mb-2 font-semibold">반품 이력 · 반품 대상 거래처</h3>{!data.returns.length?<p className="text-sm text-gray-500">반품 기록이 없습니다.</p>:<div className="max-h-64 overflow-auto"><table className="w-full min-w-[700px] text-sm"><thead><tr>{['반품일','거래처','반품 수량','단가','원래 매입일','비고'].map(label=><th key={label} className="p-2 text-left">{label}</th>)}</tr></thead><tbody>{data.returns.map(item=><tr key={item.id} className="border-t align-top"><td className="p-2">{item.return_date}</td><td className="p-2">{item.vendor_name}</td><td className="p-2">{num(item.quantity)}</td><td className="p-2">{won(item.unit_price)}</td><td className="p-2">{item.source_purchase_date}</td><td className="whitespace-pre-wrap p-2">{item.memo}</td></tr>)}</tbody></table></div>}</section>
      <Link to={historyUrl(part)} onClick={onClose} className="inline-block text-sm text-[#13406E] underline">전체 거래 히스토리 페이지 열기</Link>
      </>}
    </div>}
  </WorkspaceModal>;
}
