import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Loader2, Plus, Search } from 'lucide-react';
import { DEFAULT_KINDS, KIND_HINTS, NECESSITY, WORK_KIND, manualTitle, optionNames, useManualOptions, useManuals } from '@/lib/manuals';
import { matchesQuery } from '@/lib/search';
import { num } from '@/lib/format';

/** 매뉴얼 목록: 종류별로 모아 보고, 검색하고, 새 매뉴얼을 추가한다. */
export default function Manuals() {
  const navigate = useNavigate();
  const { data: manuals = [], isLoading, error } = useManuals();
  const options = useManualOptions();
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const kinds = useMemo(() => optionNames('kind', options, manuals, DEFAULT_KINDS), [options, manuals]);
  const filtered = useMemo(() => manuals.filter((m) => (!kind || m.kind === kind) && matchesQuery([m.kind, m.title, m.work_type, m.summary, m.body, ...(m.parts || []).flatMap((p) => [p.part_no, p.product_name, p.manufacturer, p.reason])], query)), [manuals, kind, query]);
  const groups = useMemo(() => kinds.map((k) => ({ kind: k, list: filtered.filter((m) => m.kind === k).sort((a, b) => manualTitle(a).localeCompare(manualTitle(b), 'ko')) })).filter((g) => g.list.length), [kinds, filtered]);
  const count = (k) => manuals.filter((m) => m.kind === k).length;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-[26px] font-semibold"><BookOpen className="h-6 w-6 text-[#13406E]" />매뉴얼</h1>
        <p className="mt-2 max-w-3xl text-sm text-[#6B7684]">어떤 작업에 어떤 부품이 <b className="text-[#3F4954]">왜</b> 필요한지, 발주는 어떤 규칙으로 하는지 정리합니다. 담당자가 아니어도 읽고 이해할 수 있게 써 주세요.</p>
      </div>
      <button type="button" onClick={() => navigate('/manuals/new')} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0F3358]"><Plus className="h-4 w-4" />매뉴얼 추가</button>
    </div>

    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setKind('')} className={'rounded-full border px-3.5 py-1.5 text-[13px] ' + (!kind ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E]')}>전체 {num(manuals.length)}</button>
      {kinds.map((k) => <button key={k} type="button" onClick={() => setKind(k)} className={'rounded-full border px-3.5 py-1.5 text-[13px] ' + (kind === k ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E]')}>{k} {num(count(k))}</button>)}
    </div>
    <label className="flex items-center gap-2 rounded-xl border bg-white px-4 py-3"><Search className="h-4 w-4 text-[#8A93A0]" /><input aria-label="매뉴얼 검색" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="작업 이름, 제목, 내용, 부품(품번·품명), 이유로 검색" className="w-full bg-transparent text-sm outline-none" /></label>

    {error ? <p role="alert" className="text-sm text-red-700">매뉴얼을 불러오지 못했습니다.</p>
      : isLoading ? <p className="flex items-center gap-2 text-sm text-[#6B7684]"><Loader2 className="h-4 w-4 animate-spin" />불러오는 중입니다</p>
      : !manuals.length ? <div className="rounded-2xl border border-dashed bg-white p-10 text-center text-sm text-[#6B7684]">아직 매뉴얼이 없습니다. "매뉴얼 추가"를 눌러 첫 매뉴얼을 만들어 보세요.<br /><span className="text-[12.5px] text-[#8A93A0]">예: 작업 종류 → 보링 / 발주 규칙(大) → 거래처 고르는 기준</span></div>
      : !groups.length ? <p className="rounded-xl border bg-white p-8 text-center text-sm text-[#6B7684]">검색 결과가 없습니다.</p>
      : groups.map((g) => <section key={g.kind} className="space-y-2">
        <div className="flex flex-wrap items-baseline gap-2"><h2 className="text-[17px] font-semibold text-[#16202A]">{g.kind}</h2>{KIND_HINTS[g.kind] && <span className="text-[12.5px] text-[#8A93A0]">{KIND_HINTS[g.kind]}</span>}</div>
        <div className="grid gap-3 md:grid-cols-2">
          {g.list.map((m) => <Link key={m.id} to={'/manuals/' + m.id} className="block rounded-2xl border border-[#E6E8EC] bg-white p-4 transition hover:border-[#13406E] hover:shadow-[0_6px_20px_rgba(16,32,54,0.08)]">
            <p className="text-[15px] font-semibold text-[#13406E]">{manualTitle(m)}</p>
            {m.summary && <p className="mt-1 line-clamp-2 text-[13px] text-[#3F4954]">{m.summary}</p>}
            {m.kind === WORK_KIND && <div className="mt-2 flex flex-wrap gap-1.5">
              {(m.parts || []).length ? NECESSITY.map((n) => { const c = (m.parts || []).filter((p) => p.necessity === n.id).length; return c ? <span key={n.id} className={'rounded-md px-2 py-0.5 text-[11.5px] font-medium ' + n.className}>{n.label} {c}</span> : null; }) : <span className="text-[12px] text-[#8A93A0]">부품 없음</span>}
            </div>}
            <p className="mt-2 text-[11.5px] text-[#98A1AC]">마지막 수정 {String(m.updated_at || m.updated_date || '').slice(0, 10)}</p>
          </Link>)}
        </div>
      </section>)}
  </div>;
}
