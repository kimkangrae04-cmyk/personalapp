import { useState } from 'react';
import { X } from 'lucide-react';

const SEP = /[,，、\n]/;

/**
 * 정품(OEM) 부품 번호 여러 개 입력. 번호를 쓰고 Enter·쉼표·탭으로 추가하고, 맨 앞 번호가 대표.
 * value: string[]  onChange(next: string[])
 */
export default function OemChipsInput({ value = [], onChange, className = '', placeholder = '정품 번호 입력 후 쉼표(,)나 Enter' }) {
  const [draft, setDraft] = useState('');
  const list = (value || []).filter(Boolean);
  // 쉼표(, ，、)·줄바꿈 앞까지를 번호로 등록하고, 뒤에 남은 글자는 다음 번호로 이어서 입력한다.
  const add = (text, rest = '') => {
    const parts = String(text || '').split(SEP).map((v) => v.trim()).filter(Boolean);
    setDraft(rest);
    if (!parts.length) return;
    const have = new Set(list.map((v) => v.toLowerCase()));
    const next = [...list];
    for (const p of parts) if (!have.has(p.toLowerCase())) { have.add(p.toLowerCase()); next.push(p.slice(0, 120)); }
    onChange(next.slice(0, 30));
  };
  const remove = (index) => onChange(list.filter((_, i) => i !== index));
  const makeMain = (index) => { if (index > 0) onChange([list[index], ...list.filter((_, i) => i !== index)]); };
  return <div className={'flex min-h-10 w-full flex-wrap items-center gap-1 rounded-lg border border-[#E3E6EB] bg-white px-1.5 py-1 focus-within:border-[#13406E] focus-within:ring-2 focus-within:ring-[#13406E]/10 ' + className}>
    {list.map((number, index) => <span key={number} className={'inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] tabular-nums ' + (index === 0 ? 'bg-[#13406E] text-white' : 'bg-[#EEF3F9] text-[#13406E]')}>
      {index === 0 && <span className="text-[10.5px] font-semibold opacity-80">대표</span>}
      <button type="button" onClick={() => makeMain(index)} title={index === 0 ? '대표 번호' : '대표 번호로 지정'} className="truncate">{number}</button>
      <button type="button" onClick={() => remove(index)} aria-label={number + ' 빼기'} className="opacity-70 hover:opacity-100"><X className="h-3 w-3" /></button>
    </span>)}
    <input value={draft} onChange={(e) => { const v = e.target.value; if (SEP.test(v)) { const parts = v.split(SEP); const rest = parts.pop(); add(parts.join(','), rest.trimStart()); } else setDraft(v); }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === ',' ) { e.preventDefault(); add(draft); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && draft.trim()) { e.preventDefault(); add(draft); }
        if (e.key === 'Backspace' && !draft && list.length) remove(list.length - 1);
      }}
      onBlur={() => add(draft)} onPaste={(e) => { const t = e.clipboardData.getData('text'); if (SEP.test(t)) { e.preventDefault(); add(draft + t); } }}
      aria-label="정품 OEM 부품 번호" placeholder={list.length ? '번호 추가' : placeholder}
      className="h-7 min-w-[7rem] flex-1 bg-transparent px-1.5 text-[13.5px] outline-none placeholder:text-[#AFB6C0]" />
  </div>;
}
