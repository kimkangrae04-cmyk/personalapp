import { confirmDialog } from '@/lib/confirm-dialog';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Pencil, Plus, Search, Store, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { formatDayKo } from '@/lib/format';
import { listVendors } from '@/lib/purchases';

export default function Vendors() {
  const { toast } = useToast();
  const [vendors, setVendors] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [memo, setMemo] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [list, agg] = await Promise.all([
      listVendors(),
      base44.entities.PurchaseItem.aggregate({ groupBy: 'vendor_name', max: ['purchase_date'] }),
    ]);
    setVendors(list);
    const map = {};
    (agg?.rows || []).forEach((row) => {
      map[row.vendor_name] = { count: row.count || 0, last: row.max_purchase_date || '' };
    });
    setStats(map);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) => v.name.toLowerCase().includes(q) || String(v.memo || '').toLowerCase().includes(q));
  }, [vendors, query]);

  const handleAdd = async () => {
    const trimmed = name.trim();
    setError('');
    if (!trimmed) {
      setError('거래처명을 입력해 주세요.');
      return;
    }
    if (vendors.some((v) => v.name === trimmed)) {
      setError('이미 저장된 거래처입니다.');
      return;
    }
    setSaving(true);
    try {
      await base44.entities.Vendor.create({ name: trimmed, memo: memo.trim() });
      setName('');
      setMemo('');
      await load();
      toast({ title: '거래처를 저장했습니다', description: trimmed });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    const trimmed = String(editing.name || '').trim();
    if (!trimmed) return;
    await base44.entities.Vendor.update(editing.id, { name: trimmed, memo: String(editing.memo || '').trim() });
    setEditing(null);
    await load();
    toast({ title: '수정했습니다' });
  };

  const handleDelete = async (vendor) => {
    if (!(await confirmDialog({ title: `${vendor.name} 거래처를 목록에서 삭제할까요?`, description: '이미 등록한 매입 내역은 그대로 남습니다.', confirmLabel: '삭제' }))) return;
    await base44.entities.Vendor.delete(vendor.id);
    await load();
    toast({ title: '삭제했습니다' });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">거래처</h1>
        <p className="mt-1.5 text-[13.5px] text-[#6B7684]">
          한 번 저장해두면 매입 등록할 때 목록에서 바로 선택할 수 있습니다.
        </p>
      </div>

      <div className="rounded-2xl border border-[#E6E8EC] bg-white p-5">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="거래처명"
            className="h-11 flex-1 rounded-xl border border-[#DDE1E7] px-3.5 text-[14px] outline-none transition focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10"
          />
          <input
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="메모 (선택)"
            className="h-11 flex-1 rounded-xl border border-[#DDE1E7] px-3.5 text-[14px] outline-none transition focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={saving}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#13406E] px-5 text-[13.5px] font-medium text-white transition hover:bg-[#0F3358] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} 거래처 추가
          </button>
        </div>
        {error && <p className="mt-2.5 text-[12.5px] text-[#B23B2E]">{error}</p>}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A6AEB9]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="거래처 검색"
          className="h-11 w-full rounded-xl border border-[#E3E6EB] bg-white pl-10 pr-4 text-[13.5px] outline-none transition focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#E6E8EC] bg-white py-20 text-[13.5px] text-[#8A93A0]">
          <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중입니다
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DDE1E6] bg-white px-6 py-14 text-center text-[13.5px] text-[#8A93A0]">
          {vendors.length === 0 ? '아직 저장된 거래처가 없습니다.' : '검색 결과가 없습니다.'}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E6E8EC] bg-white">
          <div className="divide-y divide-[#F1F3F6]">
            {filtered.map((vendor) => {
              const stat = stats[vendor.name];
              const isEditing = editing?.id === vendor.id;
              return (
                <div key={vendor.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F1F4F8] text-[#13406E]">
                    <Store className="h-4 w-4" />
                  </span>

                  {isEditing ? (
                    <div className="flex min-w-[240px] flex-1 flex-col gap-2 sm:flex-row">
                      <input
                        value={editing.name}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        className="h-10 flex-1 rounded-lg border border-[#DDE1E7] px-3 text-[13.5px] outline-none focus:border-[#13406E]"
                      />
                      <input
                        value={editing.memo}
                        onChange={(e) => setEditing({ ...editing, memo: e.target.value })}
                        placeholder="메모"
                        className="h-10 flex-1 rounded-lg border border-[#DDE1E7] px-3 text-[13.5px] outline-none focus:border-[#13406E]"
                      />
                    </div>
                  ) : (
                    <div className="min-w-[180px] flex-1">
                      <Link to={'/vendors/history?name='+encodeURIComponent(vendor.name)} className="text-[14px] font-medium text-[#13406E] underline">{vendor.name}</Link>
                      <div className="mt-0.5 text-[12px] text-[#8A93A0]">
                        {stat ? `${stat.count}건 등록 · 최근 ${formatDayKo(stat.last)}` : '등록 내역 없음'}
                        {vendor.memo ? ` · ${vendor.memo}` : ''}
                      </div>
                    </div>
                  )}

                  <Link to={'/vendors/history?name='+encodeURIComponent(vendor.name)} className="rounded-lg border px-3 py-2 text-sm text-[#13406E]">거래 히스토리</Link>
                  <div className="flex items-center gap-1">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={handleUpdate}
                          className="rounded-lg p-2 text-[#13406E] transition hover:bg-[#EEF3F9]"
                          aria-label="저장"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="rounded-lg p-2 text-[#98A1AC] transition hover:bg-[#F3F4F6]"
                          aria-label="취소"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditing({ id: vendor.id, name: vendor.name, memo: vendor.memo || '' })}
                          className="rounded-lg p-2 text-[#98A1AC] transition hover:bg-[#F3F4F6] hover:text-[#13406E]"
                          aria-label="수정"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(vendor)}
                          className="rounded-lg p-2 text-[#98A1AC] transition hover:bg-[#FDF3F2] hover:text-[#C0392B]"
                          aria-label="삭제"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}