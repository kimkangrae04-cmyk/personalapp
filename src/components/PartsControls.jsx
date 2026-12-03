import { useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { PART_SORTS } from '@/lib/part-filters';
export default function PartsControls({parts,sort,onSort,vendors,manufacturers,onVendors,onManufacturers,onReset}) {
  const [open,setOpen]=useState(false);
  const allVendors=[...new Set(parts.flatMap(part=>part.vendors))].sort((a,b)=>a.localeCompare(b,'ko'));
  const allManufacturers=[...new Set(parts.map(part=>part.manufacturer || ''))].sort((a,b)=>a.localeCompare(b,'ko'));
  const toggle=(values,value,callback)=>callback(values.includes(value)?values.filter(item=>item!==value):[...values,value]);
  return <div className="rounded-2xl border bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 p-4">
      <button type="button" aria-expanded={open} aria-controls="parts-sort-filters" onClick={()=>setOpen(value=>!value)} className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-[#13406E]">
        <SlidersHorizontal className="h-4 w-4" />정렬 기준 · 필터 {open?<ChevronUp className="h-4 w-4" />:<ChevronDown className="h-4 w-4" />}
      </button>
      <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm text-[#4E5968]">정렬<select aria-label="정렬 기준" value={sort} onChange={event=>onSort(event.target.value)} className="rounded-lg border px-2 py-1.5 text-sm text-[#13406E]">{PART_SORTS.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <span className="text-xs text-[#6B7684]">거래처 {vendors.length?vendors.length+'곳':'전체'} · 제조사 {manufacturers.length?manufacturers.length+'곳':'전체'}</span>
      </div>
    </div>
    {open && <div id="parts-sort-filters" className="space-y-5 border-t p-4">
      <fieldset><legend className="mb-2 text-sm font-semibold">정렬 기준</legend><div className="flex flex-wrap gap-2">{PART_SORTS.map(item=><label key={item.value} className={sort===item.value?'flex cursor-pointer items-center gap-2 rounded-lg border border-[#13406E] bg-[#EEF3F9] px-3 py-2 text-sm text-[#13406E]':'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm'}><input type="radio" name="parts-sort" value={item.value} checked={sort===item.value} onChange={()=>onSort(item.value)} />{item.label}</label>)}</div><p className="mt-2 text-xs text-[#6B7684]">날짜와 매입가는 목록에 표시된 최근 매입일·최근 단가 기준입니다. 매입가가 없는 부품은 매입가 정렬에서 맨 뒤에 둡니다.</p></fieldset>
      <p className="text-xs text-[#6B7684]">같은 항목에서는 체크한 거래처·제조사 중 하나와 일치하면 표시합니다. 거래처와 제조사를 함께 선택하면 두 조건을 모두 적용합니다. 체크가 없으면 전체를 표시합니다.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="rounded-xl border p-3"><legend className="px-1 text-sm font-semibold">거래처</legend><button type="button" onClick={()=>onVendors([])} className="mb-2 text-xs text-[#13406E] underline">거래처 전체 보기</button><div className="max-h-56 space-y-1 overflow-y-auto">{allVendors.map(value=><label key={value} className="flex cursor-pointer items-center gap-2 rounded-lg p-2 text-sm hover:bg-[#F5F7FA]"><input type="checkbox" checked={vendors.includes(value)} onChange={()=>toggle(vendors,value,onVendors)} />{value}</label>)}{!allVendors.length && <p className="p-2 text-xs text-gray-500">등록된 거래처가 없습니다.</p>}</div></fieldset>
        <fieldset className="rounded-xl border p-3"><legend className="px-1 text-sm font-semibold">제조사</legend><button type="button" onClick={()=>onManufacturers([])} className="mb-2 text-xs text-[#13406E] underline">제조사 전체 보기</button><div className="max-h-56 space-y-1 overflow-y-auto">{allManufacturers.map(value=><label key={value} className="flex cursor-pointer items-center gap-2 rounded-lg p-2 text-sm hover:bg-[#F5F7FA]"><input type="checkbox" checked={manufacturers.includes(value)} onChange={()=>toggle(manufacturers,value,onManufacturers)} />{value || '제조사 미등록'}</label>)}{!allManufacturers.length && <p className="p-2 text-xs text-gray-500">등록된 제조사가 없습니다.</p>}</div></fieldset>
      </div>
      <button type="button" onClick={onReset} className="rounded-lg border px-3 py-2 text-sm text-[#6B7684]">정렬·필터 초기화</button>
    </div>}
  </div>;
}
