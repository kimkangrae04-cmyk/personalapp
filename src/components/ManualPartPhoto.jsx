import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, ImagePlus, Images, Loader2, Package, X } from 'lucide-react';
import { usePartImages } from '@/hooks/use-part-images';
import { PART_PHOTO_LIST_QUERY, addExtraPartImage, loadPartPhotoLists, uploadPartPhoto } from '@/lib/part-images';
import { friendlyError } from '@/lib/format';

const EMPTY = new Map();
export function usePartPhotoLists() {
  const q = useQuery({ queryKey: PART_PHOTO_LIST_QUERY, queryFn: loadPartPhotoLists, staleTime: 60_000 });
  return q.data || EMPTY;
}

/**
 * 매뉴얼 속 부품 사진: 미리보기 + 그 자리에서 사진 고르기·올리기.
 * value: 매뉴얼에서 보일 사진(비우면 부품 대표 사진). 올린 사진은 부품 사진 목록에 저장되지만 대표 사진은 바꾸지 않는다.
 */
export default function ManualPartPhoto({ partKey, label = '부품', value = '', onChange, size = 'md' }) {
  const { images } = usePartImages();
  const lists = usePartPhotoLists();
  const cover = images.get(partKey) || '';
  const photos = lists.get(partKey) || [];
  const shown = value || cover;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const box = size === 'lg' ? 'h-24 w-24' : 'h-16 w-16';

  const choose = async (url) => {
    setBusy(true); setError('');
    try { await onChange(url === cover ? '' : url); setOpen(false); }
    catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setError('');
    try {
      const url = await uploadPartPhoto(file);
      await addExtraPartImage(partKey, url);
      await onChange(url);
      setOpen(false);
    } catch (err) { setError(friendlyError(err) || '사진을 올리지 못했습니다.'); }
    finally { setBusy(false); }
  };

  return <>
    <button type="button" onClick={() => { setOpen(true); setError(''); }} title="사진 고르기 · 올리기" className={'group relative shrink-0 overflow-hidden rounded-lg border border-[#E3E6EB] bg-[#F7F8FA] ' + box}>
      {shown ? <img src={shown} alt={label + ' 사진'} loading="lazy" className="h-full w-full object-contain" />
        : <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-[10.5px] text-[#98A1AC]"><ImagePlus className="h-4 w-4" />사진 첨부</span>}
      {value && <span className="absolute left-0.5 top-0.5 rounded bg-[#13406E] px-1 text-[9.5px] text-white">매뉴얼용</span>}
      <span className="absolute inset-x-0 bottom-0 bg-black/45 py-0.5 text-center text-[10px] text-white opacity-0 transition group-hover:opacity-100">사진 바꾸기</span>
    </button>
    <Dialog.Root open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[55] bg-[#0B1A2B]/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[56] max-h-[88vh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border bg-white p-5 shadow-xl">
          <Dialog.Title className="flex items-center gap-2 pr-8 text-[17px] font-semibold"><Images className="h-5 w-5 text-[#13406E]" />매뉴얼에 보일 사진</Dialog.Title>
          <Dialog.Description className="mt-1 text-[12.5px] text-[#6B7684]">{label} · 이 부품의 사진 목록에서 고르거나 새로 올리세요. 여기서 고른 사진은 이 매뉴얼에만 쓰이고, 부품의 대표 사진은 바뀌지 않습니다.</Dialog.Description>
          <Dialog.Close disabled={busy} className="absolute right-4 top-4 rounded-lg p-1.5 text-[#8A93A0] hover:bg-[#F5F7FA]" aria-label="닫기"><X className="h-5 w-5" /></Dialog.Close>
          <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {photos.map((p) => { const selected = (value || cover) === p.url; return <button key={p.url} type="button" disabled={busy} onClick={() => choose(p.url)} className={'relative aspect-square overflow-hidden rounded-xl border-2 bg-[#F7F8FA] ' + (selected ? 'border-[#13406E]' : 'border-transparent ring-1 ring-[#E3E6EB] hover:ring-[#13406E]')}>
              <img src={p.url} alt="" loading="lazy" className="h-full w-full object-contain" />
              {p.url === cover && <span className="absolute left-1 top-1 rounded bg-white/95 px-1.5 text-[10.5px] font-medium text-[#13406E] ring-1 ring-[#DCE4EE]">대표</span>}
              {selected && <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#13406E] text-white"><Check className="h-3 w-3" /></span>}
            </button>; })}
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#CFD6DE] text-[12px] text-[#5C6672] hover:border-[#13406E] hover:text-[#13406E]">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}새 사진 올리기
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={upload} aria-label="새 사진 파일 선택" />
          {!photos.length && <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-[#8A93A0]"><Package className="h-4 w-4" />이 부품에 저장된 사진이 없습니다. 새로 올리면 부품 사진 목록에도 저장됩니다.</p>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            {value ? <button type="button" disabled={busy} onClick={() => choose('')} className="text-[12.5px] text-[#13406E] underline">매뉴얼용 지정 풀기 (대표 사진 쓰기)</button> : <span className="text-[12px] text-[#8A93A0]">지금은 부품 대표 사진을 그대로 씁니다.</span>}
            {error && <span role="alert" className="text-[12.5px] text-[#B23B2E]">{error}</span>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
