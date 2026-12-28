import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { SPEC_TYPES, displaySpecs, specType } from '@/lib/part-specs';
import { useCustomSpecLabels, useSpecHistory } from '@/lib/part-spec-store';

const chip = (on) => 'rounded-full border px-2.5 py-1 text-[12.5px] transition ' + (on ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E]');
const input = 'h-8 min-w-0 rounded-lg border border-[#DDE1E7] bg-white px-2.5 text-[13px] outline-none focus:border-[#13406E]';

// 이전에 쓴 값 미리보기: 누르면 바로 넣는다
function Recent({ list = [], skip = [], onPick }) {
  const rest = list.filter((v) => !skip.some((s) => s.toLowerCase() === v.toLowerCase())).slice(0, 8);
  if (!rest.length) return null;
  return <div className="mt-1 flex w-full flex-wrap items-center gap-1"><span className="text-[11px] text-[#98A1AC]">이전 입력</span>{rest.map((v) => <button key={v} type="button" onClick={() => onPick(v)} className="rounded-full border border-dashed border-[#CFD6DE] px-2 py-0.5 text-[12px] text-[#5C6672] hover:border-[#13406E] hover:text-[#13406E]">+ {v}</button>)}</div>;
}

function MultiInput({ type, values, onChange, history = [] }) {
  const [text, setText] = useState('');
  const set = (next) => {
    const ex = type.exclusive;
    if (ex && next.includes(ex) && !values.includes(ex)) onChange([ex]);
    else onChange(ex ? next.filter((v) => v !== ex || next.length === 1) : next);
  };
  const toggle = (v) => set(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  const commit = (source, rest = '') => {
    const parts = source.split(/[,，、\n]/).map((v) => v.trim()).filter(Boolean);
    if (parts.length) set([...values, ...parts.filter((p) => !values.some((v) => v.toLowerCase() === p.toLowerCase()))]);
    setText(rest);
  };
  const add = () => commit(text);
  const custom = values.filter((v) => !type.options.includes(v));
  const listId = 'spec-hist-' + type.key;
  return <div className="flex flex-wrap items-center gap-1.5">
    {type.options.map((o) => <button key={o} type="button" aria-pressed={values.includes(o)} className={chip(values.includes(o))} onClick={() => toggle(o)}>{o}</button>)}
    {custom.map((v) => <span key={v} className="inline-flex items-center gap-1 rounded-full bg-[#13406E] px-2.5 py-1 text-[12.5px] text-white">{v}<button type="button" aria-label={v + ' 빼기'} onClick={() => onChange(values.filter((x) => x !== v))}><X className="h-3 w-3" /></button></span>)}
    {type.free && <input value={text} onChange={(e) => { const v = e.target.value; if (/[,，、]/.test(v)) { const parts = v.split(/[,，、]/); const rest = parts.pop(); commit(parts.join(','), rest.trimStart()); } else setText(v); }}
      onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={add}
      list={history.length ? listId : undefined} placeholder={type.placeholder} className={input + ' w-44'} />}
    {type.free && history.length > 0 && <datalist id={listId}>{history.map((v) => <option key={v} value={v} />)}</datalist>}
    {type.free && <Recent list={history} skip={values} onPick={(v) => set([...values, v])} />}
  </div>;
}

/**
 * 부품 스펙 편집. value: [{ key, label, values }]. "스펙 추가"로 종류를 골라 한 줄씩 추가한다.
 * 방향은 L·R 중 하나. 적용 배기 규제는 '적용 차량'(FitmentEditor)에서 적는다. 예전에 스펙으로 적은 것은 여기서 고치거나 뺄 수 있다.
 */
export default function SpecsEditor({ value = [], onChange, disabled, history: given }) {
  // 이전에 저장한 값(발전기 정격 등)을 자동완성 미리보기로 쓴다
  const saved = useSpecHistory();
  const history = given || saved;
  // 직접 이름을 정해 쓴 스펙(예: 방수형)은 저장되어 다음부터 '스펙 추가'에 바로 나온다
  const customLabels = useCustomSpecLabels();
  const [menu, setMenu] = useState(false);
  const rows = value;
  const used = new Set(rows.map((r) => r.key).filter((k) => k !== 'custom'));
  const usedCustom = new Set(rows.filter((r) => r.key === 'custom').map((r) => String(r.label || '').trim().toLowerCase()));
  const savedCustom = customLabels.filter((l) => !usedCustom.has(l.toLowerCase()));
  const update = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = (type, label = '') => { onChange([...rows, { key: type.key, label: type.key === 'custom' ? label : type.label, values: [] }]); setMenu(false); };
  const customType = SPEC_TYPES.find((t) => t.key === 'custom');
  return <fieldset disabled={disabled} className="space-y-2">
    {rows.map((row, i) => {
      const type = specType(row.key);
      return <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-2.5 py-2">
        {type.kind === 'custom'
          ? <><input value={row.label} onChange={(e) => update(i, { label: e.target.value })} list={customLabels.length ? 'spec-custom-labels' : undefined} placeholder="스펙 이름" className={input + ' w-28 font-medium'} />
            {!String(row.label || '').trim() && savedCustom.length > 0 && <Recent list={savedCustom} onPick={(v) => update(i, { label: v })} />}</>
          : <span className="w-24 shrink-0 text-[12.5px] font-semibold text-[#5C6672]">{type.label}</span>}
        <div className="min-w-0 flex-1">
          {type.kind === 'choice' && <div className="flex flex-wrap gap-1.5">{type.options.map((o) => <button key={o} type="button" aria-pressed={row.values[0] === o} className={chip(row.values[0] === o) + ' min-w-[44px] font-semibold'} onClick={() => update(i, { values: row.values[0] === o ? [] : [o] })}>{o}</button>)}</div>}
          {type.kind === 'multi' && <MultiInput type={type} values={row.values} onChange={(values) => update(i, { values })} history={history[row.key] || []} />}
          {(type.kind === 'text' || type.kind === 'custom') && (() => {
            const hist = (type.kind === 'custom' ? history['custom:' + String(row.label || '').trim().toLowerCase()] : history[row.key]) || [];
            const listId = 'spec-hist-' + i + '-' + row.key;
            return <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5"><input value={row.values[0] || ''} onChange={(e) => update(i, { values: [e.target.value] })} list={hist.length ? listId : undefined} placeholder={type.placeholder} className={input + ' w-48'} />{type.unit && <span className="text-[12px] text-[#8A93A0]">{type.unit}</span>}</span>
              {hist.length > 0 && <datalist id={listId}>{hist.map((v) => <option key={v} value={v} />)}</datalist>}
              {!row.values[0] && <Recent list={hist} onPick={(v) => update(i, { values: [v] })} />}
            </div>;
          })()}
        </div>
        <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={(row.label || '스펙') + ' 빼기'} className="rounded p-1 text-[#98A1AC] hover:bg-[#FDF2F2] hover:text-[#B23B2E]"><X className="h-3.5 w-3.5" /></button>
      </div>;
    })}
    <div className="relative">
      <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#13406E] px-3 py-1.5 text-[12.5px] font-medium text-[#13406E] hover:bg-[#EEF3F9]"><Plus className="h-3.5 w-3.5" />스펙 추가</button>
      {menu && <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-lg border border-[#E6E8EC] bg-white p-2 shadow-sm">
        {SPEC_TYPES.filter((t) => t.key !== 'emission').filter((t) => t.key === 'custom' || !used.has(t.key)).map((t) => <button key={t.key} type="button" onClick={() => add(t)} className="rounded-full border border-[#DDE1E7] px-2.5 py-1 text-[12.5px] hover:border-[#13406E] hover:text-[#13406E]">{t.key === 'custom' ? '+ 직접 이름 정하기' : t.label}</button>)}
        {savedCustom.length > 0 && <div className="flex w-full flex-wrap items-center gap-1.5 border-t border-[#EEF0F3] pt-2">
          <span className="text-[11px] text-[#98A1AC]">직접 만든 스펙</span>
          {savedCustom.map((l) => <button key={l} type="button" onClick={() => add(customType, l)} className="rounded-full border border-dashed border-[#B9C7D8] px-2.5 py-1 text-[12.5px] text-[#13406E] hover:border-[#13406E] hover:bg-[#EEF3F9]">{l}</button>)}
        </div>}
      </div>}
      {customLabels.length > 0 && <datalist id="spec-custom-labels">{customLabels.map((l) => <option key={l} value={l} />)}</datalist>}
    </div>
  </fieldset>;
}

/** 스펙 보기(상세 팝업) */
export function SpecsView({ specs: raw = [] }) {
  const specs = displaySpecs(raw);
  if (!specs.length) return <p className="text-[12.5px] text-[#8A93A0]">등록된 스펙이 없습니다.</p>;
  return <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
    {specs.map((s, i) => { const type = specType(s.key); if (!(s.values || []).length) return <div key={i} className="flex text-[13px]"><dt className="rounded-md bg-[#EEF3F9] px-2 py-0.5 font-medium text-[#13406E]">{s.label}</dt></div>; return <div key={i} className="flex gap-2 text-[13px]"><dt className="w-24 shrink-0 text-[#8A93A0]">{s.label}</dt><dd className="min-w-0 font-medium text-[#16202A]">{type.kind === 'choice' && s.key === 'direction' ? <span className="rounded bg-[#13406E] px-1.5 py-0.5 text-[12px] text-white">{s.values[0]}</span> : s.values.join(', ') + ((s.unit || type.unit) ? ' ' + (s.unit || type.unit) : '')}</dd></div>; })}
  </dl>;
}
