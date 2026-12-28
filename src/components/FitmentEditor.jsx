import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Truck, X } from 'lucide-react';
import { ANY_EMISSION, cleanFitments, cleanFitValue, FIT_FIELDS, formatFitment } from '@/lib/part-fitment';
import { useFitmentHistory, usePartFitments } from '@/lib/part-fitment-store';
import { formItemKey } from '@/lib/item-links';

const chip = (on) => 'rounded-full border px-2.5 py-1 text-[12.5px] tabular-nums transition ' + (on ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E]');
const blank = () => ({ models: [], powers: [], emissions: [] });

function FieldRow({ field, values, history = [], onChange }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const has = (v) => values.some((x) => x.toLowerCase() === v.toLowerCase());
  const set = (next) => {
    if (field.key === 'emissions' && next.includes(ANY_EMISSION)) onChange(values.includes(ANY_EMISSION) ? next.filter((v) => v !== ANY_EMISSION) : [ANY_EMISSION]);
    else onChange(next);
  };
  const toggle = (v) => (has(v) ? onChange(values.filter((x) => x.toLowerCase() !== v.toLowerCase())) : set([...values, v]));
  const commit = () => {
    const parts = text.split(/[,，、/\n]/).map((v) => v.trim()).filter(Boolean);
    if (!parts.length) { setText(''); return; }
    const good = parts.map((p) => cleanFitValue(field.key, p)).filter(Boolean);
    const add = [...new Set(good)].filter((v) => !has(v));
    if (add.length) set([...values, ...add]);
    setBad(good.length < parts.length);
    setText('');
  };
  const options = [...new Set([...field.options, ...history, ...values])];
  if (field.numeric) options.sort((a, b) => Number(a) - Number(b));
  return <div className="flex flex-wrap items-center gap-1.5">
    <span className="w-[86px] shrink-0 text-[12.5px] font-semibold text-[#5C6672]">{field.label}</span>
    {options.map((o) => <button key={o} type="button" aria-pressed={has(o)} className={chip(has(o))} onClick={() => toggle(o)}>{o}</button>)}
    <input value={text} aria-label={field.label + ' 직접 입력'} inputMode={field.numeric ? 'numeric' : undefined} placeholder={field.placeholder}
      onChange={(e) => { setText(e.target.value); setBad(false); }} onBlur={commit}
      onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
      className="h-8 w-36 min-w-0 rounded-lg border border-[#DDE1E7] bg-white px-2.5 text-[12.5px] outline-none focus:border-[#13406E]" />
    {bad && <span role="alert" className="text-[11.5px] text-[#B23B2E]">마력은 숫자로 적어 주세요 (예: 480)</span>}
  </div>;
}

/** 적용 차량 편집. 한 줄 = 함께 맞는 모델 · 마력 · 배기 규제. 하나만 적어도 된다. */
export default function FitmentEditor({ value = [], onChange, disabled }) {
  const history = useFitmentHistory();
  const rows = value.length ? value : [blank()];
  const update = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...blank(), ...r, ...patch } : r)));
  const filled = (r) => FIT_FIELDS.some(({ key }) => r[key]?.length);
  return <fieldset disabled={disabled} className="space-y-2">
    {rows.map((row, i) => <div key={i} className="relative space-y-1.5 rounded-lg border border-[#E6E8EC] bg-white py-2 pl-2.5 pr-9">
      {FIT_FIELDS.map((field) => <FieldRow key={field.key} field={field} values={row[field.key] || []} history={history[field.key]} onChange={(list) => update(i, { [field.key]: list })} />)}
      {(rows.length > 1 || filled(row)) && <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="이 차량 빼기" title="이 차량 빼기" className="absolute right-1.5 top-1.5 rounded p-1 text-[#98A1AC] hover:bg-[#FDF2F2] hover:text-[#B23B2E]"><X className="h-3.5 w-3.5" /></button>}
    </div>)}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={!filled(rows[rows.length - 1])} onClick={() => onChange([...rows, blank()])} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#13406E] px-3 py-1.5 text-[12.5px] font-medium text-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-40"><Plus className="h-3.5 w-3.5" />다른 차량 추가</button>
      <span className="text-[11.5px] text-[#8A93A0]">셋 중 하나만 적어도 되고, 칸마다 여러 개를 고를 수 있습니다. 마력이나 규제가 다른 차량은 따로 추가하세요.</span>
    </div>
  </fieldset>;
}

/** 매입 품목의 적용 차량. 손대지 않으면(item.fitments 없음) 저장하지 않는다. */
export function ItemFitmentInput({ item, onChange, className = 'col-span-2 md:col-span-8', compact = false }) {
  const [open, setOpen] = useState(false);
  const all = usePartFitments();
  const key = formItemKey(item);
  const stored = key ? all.get(key)?.fitments || [] : [];
  const value = item.fitments ?? stored;
  const shown = cleanFitments(value);
  return <div className={className}>
    <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[12.5px] font-medium text-[#5C6672] hover:text-[#13406E]">
      {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}<Truck className="h-3.5 w-3.5 shrink-0" />적용 차량{!compact && ' (모델 · 마력 · 배기 규제)'}
      {shown.length > 0 && <span className="rounded-full bg-[#13406E] px-1.5 text-[11px] text-white">{shown.length}</span>}
      {item.fitments !== undefined && !compact && <span className="text-[11px] font-normal text-[#A5620C]">· 저장할 때 부품에 반영</span>}
    </button>
    {!open && shown.length > 0 && <span className="ml-1 text-[12px] text-[#3F4954]">{shown.map(formatFitment).join(', ')}</span>}
    {open && <div className="mt-1.5 rounded-lg border border-[#E6E8EC] bg-[#FAFBFC] p-2.5">
      {!key && <p className="mb-2 text-[12px] text-amber-800">품번이나 제품명을 먼저 입력해 주세요.</p>}
      <FitmentEditor value={value} onChange={onChange} disabled={!key} />
    </div>}
  </div>;
}
