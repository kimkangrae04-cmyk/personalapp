import { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, X } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { uploadPartPhoto } from '@/lib/part-images';

/**
 * 부품 미리보기 사진 칸. 사진을 고르면 바로 올리고 URL을 onChange로 넘깁니다.
 * variant="slot"  : 매입 입력 줄에 들어가는 작은 정사각 칸
 * variant="panel" : 부품 상세 팝업의 큰 사진 칸
 */
export default function PartPhotoInput({ value = '', onChange, onRemove = undefined, variant = 'slot', label = '부품 사진' }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = () => { if (!busy) fileRef.current?.click(); };
  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setError('');
    try { await onChange(await uploadPartPhoto(file)); }
    catch (err) { setError(friendlyError(err) || '사진을 올리지 못했습니다.'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setError('');
    try { await (onRemove ? onRemove() : onChange('')); }
    catch (err) { setError(friendlyError(err) || '사진을 지우지 못했습니다.'); }
    finally { setBusy(false); }
  };

  const input = <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} aria-label={label + ' 파일 선택'} />;

  if (variant === 'panel') {
    return <div>
      {input}
      <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#F5F7FA]">
        {value ? <img src={value} alt={label} className="h-full w-full object-contain" /> :
          <button type="button" onClick={pick} disabled={busy} className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#8A93A0] transition hover:text-[#13406E]">
            <ImagePlus className="h-7 w-7" strokeWidth={1.6} />
            <span className="text-[12.5px] font-medium">사진 첨부</span>
          </button>}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-white/70"><Loader2 className="h-5 w-5 animate-spin text-[#13406E]" /></div>}
      </div>
      {value && <div className="mt-2 flex gap-2">
        <button type="button" onClick={pick} disabled={busy} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DDE1E7] bg-white px-3 py-2 text-[12.5px] font-medium text-[#13406E] disabled:opacity-50"><Camera className="h-3.5 w-3.5" />사진 바꾸기</button>
        <button type="button" onClick={remove} disabled={busy} className="rounded-lg border border-[#DDE1E7] bg-white px-3 py-2 text-[12.5px] text-[#6B7684] hover:text-[#B23B2E] disabled:opacity-50">삭제</button>
      </div>}
      {error && <p role="alert" className="mt-2 text-[12px] text-[#B23B2E]">{error}</p>}
    </div>;
  }

  return <div className="flex items-center gap-2.5">
    {input}
    <div className="relative h-14 w-14 shrink-0">
      <button type="button" onClick={pick} disabled={busy} title={value ? '사진 바꾸기' : '사진 첨부'}
        className={'flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg border bg-white transition ' + (value ? 'border-[#DDE1E7]' : 'border-dashed border-[#CFD6DE] text-[#98A1AC] hover:border-[#13406E] hover:text-[#13406E]')}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin text-[#13406E]" /> : value ? <img src={value} alt={label} className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5" strokeWidth={1.6} />}
      </button>
      {value && !busy && <button type="button" onClick={remove} aria-label="사진 빼기" className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#DDE1E7] bg-white text-[#6B7684] shadow-sm hover:text-[#B23B2E]"><X className="h-3 w-3" /></button>}
    </div>
    <div className="min-w-0 text-xs text-[#6B7684]">
      <div>{label} · 선택</div>
      <div className="text-[11px] text-[#98A1AC]">{value ? '저장하면 부품 목록에 표시됩니다' : '눌러서 사진 첨부'}</div>
      {error && <div role="alert" className="text-[11px] text-[#B23B2E]">{error}</div>}
    </div>
  </div>;
}
