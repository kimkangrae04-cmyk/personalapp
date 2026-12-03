import { friendlyError } from '@/lib/format';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Factory, Loader2, Plus } from 'lucide-react';
import { ensureManufacturers, manufacturerList, normalizeName } from '@/lib/catalog';
import ManufacturerRenameRow from '@/components/ManufacturerRenameRow';
export default function Manufacturers() {
  const [items,setItems]=useState([]),[name,setName]=useState(''),[query,setQuery]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
  const load=useCallback(async()=>{
    setError('');setLoading(true);
    try{setItems(await manufacturerList());}catch(err){setError(friendlyError(err) || '제조사를 불러오지 못했습니다.');}finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  const filtered=useMemo(()=>items.filter(item=>normalizeName(item.name).includes(normalizeName(query))),[items,query]);
  const add=async event=>{
    event.preventDefault();setError('');
    if(!name.trim()){setError('제조사명을 입력해 주세요.');return;}
    if(items.some(item=>normalizeName(item.name)===normalizeName(name))){setError('이미 등록된 제조사입니다.');return;}
    setSaving(true);
    try{await ensureManufacturers([name]);setName('');await load();}catch(err){setError(friendlyError(err) || '저장하지 못했습니다.');}finally{setSaving(false);}
  };
  return <div className="space-y-5">
    <h1 className="flex items-center gap-2 text-2xl font-semibold"><Factory className="h-6 w-6 text-[#13406E]" />제조사</h1>
    <p className="text-sm text-[#6B7684]">매입에 입력한 제조사가 자동으로 추가됩니다. 제조사를 클릭하면 거래처·매입일별 부품 거래 내역을 볼 수 있습니다. 연필을 누르면 제조사 이름을 고칠 수 있고, 그 제조사로 적힌 모든 매입 이력이 함께 바뀝니다.</p>
    <form onSubmit={add} className="flex gap-3 rounded-xl border bg-white p-4"><input aria-label="새 제조사명" value={name} onChange={e=>setName(e.target.value)} placeholder="제조사명" className="min-w-0 flex-1 rounded-lg border px-3 py-2" /><button disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 text-sm text-white disabled:opacity-50"><Plus className="h-4 w-4" />제조사 추가</button></form>
    <input aria-label="제조사 검색" value={query} onChange={e=>setQuery(e.target.value)} placeholder="제조사 검색" className="w-full rounded-xl border bg-white px-4 py-3 text-sm" />
    {error && <p role="alert" className="text-sm text-red-700">{error}<button onClick={load} className="ml-3 underline">다시 시도</button></p>}
    {message && <p role="status" className="rounded-lg bg-[#EEF3F9] p-3 text-sm">{message}</p>}
    {loading?<Loader2 className="h-5 w-5 animate-spin" />:<div className="divide-y rounded-xl border bg-white">{filtered.map(item=><ManufacturerRenameRow key={item.id+item.name} item={item} onRenamed={async(from,to,count)=>{setMessage(`제조사 "${from}"을(를) "${to}"(으)로 바꿨습니다. 기록 ${count}건을 고쳤고, 예전 이름은 남아 있지 않습니다.`);await load();}} />)}{!filtered.length && <p className="p-10 text-center text-sm text-[#6B7684]">등록된 제조사 또는 검색 결과가 없습니다.</p>}</div>}
  </div>;
}
