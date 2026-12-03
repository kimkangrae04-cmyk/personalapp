import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { manufacturerList } from '@/lib/catalog';
import { manufacturerMatches } from '@/lib/manufacturer-matches';

// '정품'은 회사 이름이 아니라 '그 회사의 정품(순정) 부품'이라는 뜻이라 노란 바탕으로 구분한다.
export const isGenuineWord=name=>String(name || '').trim()==='정품';
const RECENT_PREFIX='tm-recent-manufacturer-';
const readRecent=key=>{try{const v=JSON.parse(localStorage.getItem(RECENT_PREFIX+key) || '[]');return Array.isArray(v)?v:[];}catch{return [];}};
const pushRecent=(key,name)=>{const n=String(name || '').trim();if(!key || !n)return;const next=[n,...readRecent(key).filter(v=>v.toLowerCase()!==n.toLowerCase())].slice(0,20);try{localStorage.setItem(RECENT_PREFIX+key,JSON.stringify(next));}catch{/* 저장 불가 환경 */}};

/** recentKey: 주면 이 칸에서 고른 제조사를 기억해 두고, 가장 최근에 고른 것부터 맨 위에 보여 준다(예: 'oem' = 정품(OEM) 제조사 칸) */
export default function ManufacturerPicker({value,onChange,className,placeholder='제조사 입력 또는 선택',recentKey=''}) {
  const [open,setOpen]=useState(false),[active,setActive]=useState(0),[position,setPosition]=useState(null);
  const input=useRef(null),popup=useRef(null),id=useId();
  const {data=[],isFetching,error,refetch}=useQuery({queryKey:['manufacturers'],queryFn:manufacturerList,staleTime:30000,enabled:open});
  const [recent,setRecent]=useState(()=>recentKey?readRecent(recentKey):[]);
  const rank=new Map(recent.map((n,i)=>[n.toLowerCase(),i]));
  const found=manufacturerMatches(data,value);
  // 최근에 고른 제조사를 고른 순서대로 맨 위에, 나머지는 원래 순서대로
  const matches=recentKey?[...found.filter(m=>rank.has(String(m.name).toLowerCase())).sort((a,b)=>rank.get(String(a.name).toLowerCase())-rank.get(String(b.name).toLowerCase())),...found.filter(m=>!rank.has(String(m.name).toLowerCase()))]:found;
  const index=Math.min(active,Math.max(0,matches.length-1));
  const choose=item=>{if(recentKey){pushRecent(recentKey,item.name);setRecent(readRecent(recentKey));}onChange(item.name);setOpen(false);input.current?.focus();};
  useEffect(()=>{
    if(!open)return;
    const update=()=>{
      const rect=input.current?.getBoundingClientRect();if(!rect)return;
      const width=Math.min(340,Math.max(260,rect.width),window.innerWidth-24);
      const below=window.innerHeight-rect.bottom-12,above=rect.top-12;
      const up=below<180 && above>below;
      const height=Math.min(320,Math.max(80,up?above:below));
      setPosition({width,left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),
        ...(up?{bottom:window.innerHeight-rect.top+4}:{top:rect.bottom+4}),maxHeight:height});
    };
    update();window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};
  },[open]);
  useEffect(()=>{
    if(open)popup.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
  },[open,index,value]);
  return <div className="relative col-span-2 min-w-0 md:col-span-1">
    <input ref={input} value={value || ''} onChange={e=>{onChange(e.target.value);setOpen(true);setActive(0);}}
      onFocus={()=>{setOpen(true);setActive(0);}} onBlur={()=>setOpen(false)}
      role="combobox" aria-label="제조사" aria-autocomplete="list" aria-expanded={open} aria-controls={id}
      aria-activedescendant={open && matches[index]?id+'-'+index:undefined} autoComplete="off"
      placeholder={placeholder} className={className+' pr-8'+(isGenuineWord(value)?' !bg-[#FFF3C4] font-semibold text-[#7A5600]':'')} title={isGenuineWord(value)?'정품: 그 회사의 정품(순정) 부품이라는 뜻입니다.':undefined}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return;
        if(e.key==='Escape'){e.preventDefault();setOpen(false);}
        else if(e.key==='ArrowDown'){e.preventDefault();setOpen(true);setActive(v=>Math.min(v+1,Math.max(0,matches.length-1)));}
        else if(e.key==='ArrowUp'){e.preventDefault();setActive(v=>Math.max(0,v-1));}
        else if(e.key==='Enter' && open && matches[index]){e.preventDefault();choose(matches[index]);}
      }} />
    <button type="button" aria-label="등록된 제조사 목록" aria-expanded={open} onPointerDown={e=>e.preventDefault()} onClick={()=>{if(open)setOpen(false);else{input.current?.focus();setOpen(true);}}} className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#8A93A0] hover:bg-[#EEF3F9]"><ChevronDown className="h-4 w-4" /></button>
    {open && position && createPortal(<div ref={popup} id={id} role="listbox" aria-label="등록된 제조사 후보" style={{position:'fixed',zIndex:110,...position}} className="overflow-y-auto overscroll-contain rounded-xl border border-[#DCE4EE] bg-white p-1.5 shadow-xl">
      <p className="sticky top-0 bg-white px-3 py-2 text-xs font-semibold text-[#6B7684]">{String(value || '').trim()?'후보 제조사':'등록된 제조사'} · {matches.length}개</p>
      {matches.map((item,i)=><button type="button" role="option" aria-selected={index===i} id={id+'-'+i} key={item.id || item.name} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(item)}
        className={`flex w-full items-center gap-2 break-words rounded-lg px-3 py-2 text-left text-sm ${isGenuineWord(item.name)?(index===i?'bg-[#FBE38C] text-[#5C4100] ring-1 ring-[#E8A600]':'bg-[#FFF3C4] text-[#7A5600] hover:bg-[#FDEBA6]'):index===i?'bg-[#EEF3F9] text-[#13406E]':'hover:bg-[#F5F7FA]'}`}>
          <span className={'min-w-0 flex-1 '+(isGenuineWord(item.name)?'font-semibold':'')}>{item.name}{isGenuineWord(item.name) && <span className="ml-1.5 text-[11.5px] font-normal text-[#8A6A10]">그 회사의 정품(순정) 부품</span>}</span>
          {recentKey && rank.has(String(item.name).toLowerCase()) && <span className="shrink-0 rounded bg-white/70 px-1.5 py-0.5 text-[10.5px] font-medium text-[#6B7684] ring-1 ring-[#E3E7ED]">최근</span>}
        </button>)}
      {!matches.length && <p className="px-3 py-3 text-xs text-[#6B7684]">{isFetching?'제조사를 불러오는 중입니다…':error?'제조사 목록을 불러오지 못했습니다.':String(value || '').trim()?'일치하는 제조사가 없습니다. 이 이름은 매입 저장 시 새 제조사로 등록됩니다.':'등록된 제조사가 없습니다.'}</p>}
      {error && <button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>refetch()} className="px-3 py-2 text-xs text-[#13406E] underline">다시 불러오기</button>}
    </div>,document.body)}
  </div>;
}
