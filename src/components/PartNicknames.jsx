import { useEffect, useRef, useState } from 'react';
import { Loader2, Tag, X } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { cleanNicknames, savePartNicknames, usePartNicknames } from '@/lib/part-nicknames';

const SEP = /[,，、\n]/;

/** 부품 카드·목록·후보에 붙는 닉네임 한 줄 */
export function NicknameLine({ names, className = '' }) {
  if (!names?.length) return null;
  return <span className={'flex min-w-0 items-center gap-1 text-[11.5px] leading-4 text-[#6B7684] ' + className} title={'닉네임: ' + names.join(', ')}>
    <Tag className="h-3 w-3 shrink-0 text-[#98A1AC]" /><span className="truncate">{names.join(', ')}</span>
  </span>;
}

/**
 * 닉네임 편집(부품 편집 화면). 쓰고 쉼표(,)나 Enter를 누르면 추가되고, 바로 저장된다.
 */
export function NicknamesEditor({ part }) {
  const map = usePartNicknames();
  const stored = map.get(part.key);
  const list = stored?.nicknames || [];
  const [local, setLocal] = useState(null);
  const shown = local ?? list;
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const latest = useRef(stored);
  latest.current = stored;
  const listKey = JSON.stringify(list);
  useEffect(() => { if (local && JSON.stringify(local) === listKey) setLocal(null); }, [local, listKey]);

  const change = (next) => {
    const clean = cleanNicknames(next);
    setLocal(clean); setError(''); setSaving(true);
    queue.current = queue.current.then(async () => {
      try { await savePartNicknames(part.key, clean, latest.current); }
      catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); setLocal(null); }
    }).finally(() => setSaving(false));
  };
  const commit = (values, rest = '') => {
    setDraft(rest);
    const next = cleanNicknames([...shown, ...values]);
    if (next.length !== shown.length) change(next);
  };
  const type = (text) => {
    if (!SEP.test(text)) { setDraft(text); return; }
    const parts = text.split(SEP);
    const rest = parts.pop();
    commit(parts, rest.trimStart());
  };

  return <div className="space-y-2">
    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#5C6672]">닉네임 <span className="font-normal text-[#8A93A0]">· 현장에서 부르는 이름, 여러 개 가능</span>{saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#13406E]" />}</div>
    <div className="flex min-h-10 w-full flex-wrap items-center gap-1 rounded-lg border border-[#DDE1E7] bg-white px-1.5 py-1 focus-within:border-[#13406E] focus-within:ring-2 focus-within:ring-[#13406E]/10">
      {shown.map((name) => <span key={name} className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#EEF3F9] px-1.5 py-0.5 text-[12.5px] text-[#13406E]">
        <span className="truncate">{name}</span>
        <button type="button" onClick={() => change(shown.filter((v) => v !== name))} aria-label={name + ' 빼기'} className="opacity-70 hover:opacity-100"><X className="h-3 w-3" /></button>
      </span>)}
      <input value={draft} onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if ((e.key === 'Enter' || e.key === ',') && draft.trim()) { e.preventDefault(); commit([draft]); }
          if (e.key === 'Backspace' && !draft && shown.length) change(shown.slice(0, -1));
        }}
        onBlur={() => { if (draft.trim()) commit([draft]); }}
        aria-label="닉네임 추가" placeholder={shown.length ? '닉네임 추가' : '예: 뒷바퀴 베어링, 왕눈이 · 쉼표나 Enter로 추가'}
        className="h-8 min-w-[8rem] flex-1 bg-transparent px-1.5 text-[13.5px] outline-none placeholder:text-[#AFB6C0]" />
    </div>
    <p className="text-[11.5px] text-[#8A93A0]">닉네임으로도 부품 검색 · 매입 입력 후보에서 찾을 수 있고, 부품 카드에 함께 보입니다.</p>
    {error && <p role="alert" className="text-[12px] text-[#B23B2E]">{error}</p>}
  </div>;
}

/** 닉네임 칩 입력(저장은 부르는 쪽이 한다). value: string[] */
export function NicknameChipsInput({ value = [], onChange, disabled, placeholder = '닉네임 입력 후 쉼표(,)나 Enter' }) {
  const [draft, setDraft] = useState('');
  const list = value || [];
  const commit = (values, rest = '') => {
    setDraft(rest);
    const next = cleanNicknames([...list, ...values]);
    if (next.length !== list.length) onChange(next);
  };
  const type = (text) => {
    if (!SEP.test(text)) { setDraft(text); return; }
    const parts = text.split(SEP);
    const rest = parts.pop();
    commit(parts, rest.trimStart());
  };
  return <div className={'flex min-h-9 w-full flex-wrap items-center gap-1 rounded-lg border border-[#DDE1E7] bg-white px-1.5 py-1 focus-within:border-[#13406E] focus-within:ring-2 focus-within:ring-[#13406E]/10 ' + (disabled ? 'opacity-50' : '')}>
    {list.map((name) => <span key={name} className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#EEF3F9] px-1.5 py-0.5 text-[12.5px] text-[#13406E]">
      <span className="truncate">{name}</span>
      <button type="button" disabled={disabled} onClick={() => onChange(list.filter((v) => v !== name))} aria-label={name + ' 빼기'} className="opacity-70 hover:opacity-100"><X className="h-3 w-3" /></button>
    </span>)}
    <input value={draft} disabled={disabled} onChange={(e) => type(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if ((e.key === 'Enter' || e.key === ',') && draft.trim()) { e.preventDefault(); commit([draft]); }
        if (e.key === 'Backspace' && !draft && list.length) onChange(list.slice(0, -1));
      }}
      onBlur={() => { if (draft.trim()) commit([draft]); }}
      aria-label="닉네임 추가" placeholder={list.length ? '닉네임 추가' : placeholder}
      className="h-7 min-w-[8rem] flex-1 bg-transparent px-1.5 text-[13px] outline-none placeholder:text-[#AFB6C0]" />
  </div>;
}

/**
 * 매입 입력 · 매입 수정의 품목 하나에 붙는 닉네임 칸.
 * 이미 있는 부품이면 저장된 닉네임에서 시작하고, 고치면 매입을 저장할 때 부품 닉네임도 바뀐다.
 * item.nicknames 가 없으면(손대지 않음) 저장하지 않는다. partKeyOf(item): 이 품목의 부품 키(없으면 '')
 */
export function ItemNicknamesInput({ item, partKeyOf, onChange, className = '' }) {
  const map = usePartNicknames();
  const key = partKeyOf(item);
  const stored = key ? map.get(key)?.nicknames || [] : [];
  const value = item.nicknames ?? stored;
  return <div className={'text-xs text-[#6B7684] ' + className}>
    <span className="flex flex-wrap items-center gap-1"><Tag className="h-3 w-3" />닉네임 · 선택 <span className="text-[#98A1AC]">(현장에서 부르는 이름, 여러 개 가능)</span>{item.nicknames !== undefined && <span className="text-[11px] text-[#A5620C]">· 저장할 때 부품 닉네임에 반영</span>}</span>
    <div className="mt-1"><NicknameChipsInput value={value} onChange={onChange} disabled={!key} placeholder={key ? '닉네임 입력 후 쉼표(,)나 Enter' : '품번이나 제품명을 먼저 입력해 주세요'} /></div>
  </div>;
}

/** 부품 키만 알 때(매입 내역 표 등) 닉네임 한 줄 */
export function NicknameLineByKey({ partKey, className = '' }) {
  const map = usePartNicknames();
  return <NicknameLine names={map.get(partKey)?.nicknames} className={className} />;
}
