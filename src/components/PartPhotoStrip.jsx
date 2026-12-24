import { useState } from 'react';
import { Loader2, Star, Trash2 } from 'lucide-react';
import { usePartPhotoLists } from '@/components/ManualPartPhoto';
import { confirmDialog } from '@/lib/confirm-dialog';
import { promotePartImage, removeExtraPartImage } from '@/lib/part-images';
import { friendlyError } from '@/lib/format';

/** 이 부품의 사진 중 보여 줄 것: 대표 사진 + 추가 사진(휴대폰 PhotoDrop·매뉴얼에서 올린 것). 예전 대표 사진은 넣지 않는다 */
export function usePartPhotos(partKey, cover) {
  const extras = (usePartPhotoLists().get(partKey) || []).filter((p) => p.extra && p.url !== cover).map((p) => p.url);
  return { extras, photos: [...(cover ? [cover] : []), ...extras] };
}

/** 부품 상세의 큰 사진 아래 작은 사진 줄. 누르면 크게 보인다 */
export function PartPhotoThumbs({ photos, shown, onSelect }) {
  if (photos.length < 2) return null;
  return <div className="mt-2 grid grid-cols-4 gap-1.5">
    {photos.map((url, i) => <button key={url} type="button" onClick={() => onSelect(url)} aria-label={'사진 ' + (i + 1) + ' 크게 보기'} aria-pressed={url === shown}
      className={'aspect-square overflow-hidden rounded-lg border-2 bg-[#F7F8FA] ' + (url === shown ? 'border-[#13406E]' : 'border-[#E6E8EC] hover:border-[#9DB4CE]')}>
      <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
    </button>)}
  </div>;
}

/** 편집 화면: 추가 사진을 대표로 정하거나 지우기 */
export function ExtraPhotosEditor({ partKey, cover, extras }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  if (!extras.length) return null;
  const run = async (url, work) => {
    setBusy(url); setError('');
    try { await work(); } catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); } finally { setBusy(''); }
  };
  const remove = async (url) => {
    if (!(await confirmDialog({ title: '이 추가 사진을 지울까요?', description: '이 부품의 사진 목록에서 빠집니다. 대표 사진은 그대로입니다.', confirmLabel: '지우기' }))) return;
    run(url, () => removeExtraPartImage(partKey, url));
  };
  return <div className="mt-3">
    <p className="mb-1.5 text-[12.5px] font-semibold text-[#3F4954]">추가 사진 {extras.length}장</p>
    <ul className="space-y-1.5">
      {extras.map((url) => <li key={url} className="flex items-center gap-2 rounded-lg border border-[#E6E8EC] p-1.5">
        <img src={url} alt="추가 사진" loading="lazy" className="h-14 w-14 shrink-0 rounded-md bg-[#F7F8FA] object-cover" />
        {busy === url ? <Loader2 className="mx-auto h-4 w-4 animate-spin text-[#13406E]" /> : <div className="flex flex-1 flex-col gap-1">
          <button type="button" disabled={Boolean(busy)} onClick={() => run(url, () => promotePartImage(partKey, url, cover))} className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DDE1E7] px-2 py-1 text-[12px] font-medium text-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-50"><Star className="h-3 w-3" />대표로</button>
          <button type="button" disabled={Boolean(busy)} onClick={() => remove(url)} className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DDE1E7] px-2 py-1 text-[12px] text-[#6B7684] hover:text-[#B23B2E] disabled:opacity-50"><Trash2 className="h-3 w-3" />삭제</button>
        </div>}
      </li>)}
    </ul>
    {error && <p role="alert" className="mt-1.5 text-[12px] text-[#B23B2E]">{error}</p>}
  </div>;
}
