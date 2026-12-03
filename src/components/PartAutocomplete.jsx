import { useEffect, useRef, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { loadCandidateItems, partKey } from '@/lib/parts';
import { purchaseCandidates } from '@/lib/catalog';
import { usePartOems, withOem } from '@/lib/part-oem';
import { usePartNicknames } from '@/lib/part-nicknames';
import { NicknameLine } from '@/components/PartNicknames';
import { PartFlagBadges } from '@/components/PartFlags';
import { flagBorder, usePartFlags } from '@/lib/part-flags';
import { alertHazard } from '@/lib/hazard-guard';
export default function PartAutocomplete({ value, field, vendor, onChange, onSelect, className, placeholder }) {
  const [open,setOpen]=useState(false), [active,setActive]=useState(0), [position,setPosition]=useState(null);
  const anchor=useRef(null), listId=useId();
  const {data=[],isFetching,error}=useQuery({queryKey:['purchase-candidates'],queryFn:()=>loadCandidateItems(),staleTime:30000,enabled:open});
  const oems=usePartOems();
  const nicks=usePartNicknames();
  const flagsOf=usePartFlags();
  const nicknamesOf=item=>nicks.get(partKey(item))?.nicknames || [];
  // 부품 목록과 같은 순서로 정품(OEM) 번호를 보여 준다(맨 앞이 대표).
  const oemOf=item=>withOem({item_oem_numbers:item.all_oem_numbers || []},oems.get(partKey(item))).oem_numbers;
  const matches=purchaseCandidates(data,value,field,vendor,nicknamesOf);
  useEffect(()=>{
    if(!open)return;
    const update=()=>{
      const rect=anchor.current?.getBoundingClientRect();if(!rect)return;
      const width=Math.min(380,window.innerWidth-24), right=rect.right+10;
      const beside=right+width<=window.innerWidth-12;
      const top=Math.max(12,Math.min(beside?rect.top:rect.bottom+6,window.innerHeight-320));
      setPosition({left:beside?right:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),
        top,width,maxHeight:Math.max(80,Math.min(400,window.innerHeight-top-12))});
    };
    update();window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    return ()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};
  },[open,value]);
  // 위험 품목은 고를 수 없다(주문 불가 안내)
  const choose=item=>{const f=flagsOf(partKey(item));if(f.hazard){setOpen(false);alertHazard([{key:partKey(item),name:[item.part_no,item.manufacturer,item.product_name].filter(Boolean).join(' · '),hazard:f.hazard}]);return;}onSelect(item);setOpen(false);};
  const show=open && String(value || '').trim() && position;
  return <>
    <input ref={anchor} value={value || ''} onChange={e=>{onChange(e.target.value);setOpen(true);setActive(0);}} onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)}
      role="combobox" aria-label={placeholder} aria-expanded={Boolean(show)} aria-controls={listId} aria-autocomplete="list"
      aria-activedescendant={show && matches[active] ? listId+'-'+active:undefined}
      onKeyDown={e=>{
        if(e.key==='Escape'){setOpen(false);return;}
        if(!open || !matches.length)return;
        if(e.key==='ArrowDown'){e.preventDefault();setActive(v=>Math.min(v+1,matches.length-1));}
        if(e.key==='ArrowUp'){e.preventDefault();setActive(v=>Math.max(v-1,0));}
        if(e.key==='Enter'){e.preventDefault();choose(matches[Math.min(active,matches.length-1)]);}
      }} placeholder={placeholder} className={className} />
    {show && createPortal(<div id={listId} role="listbox" aria-label="후보 품목" style={{position:'fixed',...position,zIndex:100}} className="overflow-auto rounded-2xl border border-[#DCE4EE] bg-white p-2 shadow-xl">
      <p className="px-2 py-1 text-xs font-semibold text-[#6B7684]">후보 품목 · 최대 5개 · 모든 거래처 {vendor?'(선택한 거래처에서 산 품목 먼저)':''}</p>
      {matches.map((item,index)=><button type="button" role="option" aria-selected={active===index} id={listId+'-'+index} key={item.id} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(item)} className={`block w-full rounded-xl px-3 py-2 text-left text-sm ${flagsOf(partKey(item)).level?'my-1 border-2 '+flagBorder(flagsOf(partKey(item)).level)+' ':''}${active===index?'bg-[#EEF3F9]':'hover:bg-[#F5F7FA]'}`}>
        <div className="font-semibold">{item.part_no || '품번 없음'} · {item.manufacturer || '제조사 미등록'}</div><PartFlagBadges flags={flagsOf(partKey(item))} className="mt-0.5" />
        {(()=>{const list=oemOf(item);return list.length>0 && <div className="mt-0.5 text-[11.5px] leading-4 text-[#8A93A0] tabular-nums" title={'정품(OEM) 번호: '+list.join(', ')}>OEM {list[0]}{list.length>1 && <span className="ml-1 text-[#AFB6C0]">+{list.length-1}</span>}</div>;})()}
        <div className="mt-1 break-words">{item.product_name || '제품명 없음'}</div><NicknameLine names={nicknamesOf(item)} className="mt-0.5" /><div className="mt-1 text-[11.5px] leading-4 text-[#8A93A0]">{!item.vendors?.length && !item.vendor_name ? '부품 목록에서 직접 만든 부품 · 매입 기록 없음' : '매입처: '}{(item.vendors?.length ? item.vendors : item.vendor_name ? [item.vendor_name] : []).map((name,i)=><span key={name} className={vendor && name.trim().toLowerCase()===String(vendor).trim().toLowerCase()?'font-semibold text-[#13406E]':''}>{i?', ':''}{name}</span>)}</div>
      </button>)}
      {!matches.length && <p className="p-3 text-xs text-[#6B7684]">{isFetching?'후보를 불러오는 중입니다':error?'후보를 불러오지 못했습니다. 직접 입력할 수 있습니다.':'일치하는 부품이 없습니다. 직접 입력할 수 있습니다.'}</p>}
    </div>,document.body)}
  </>;
}
