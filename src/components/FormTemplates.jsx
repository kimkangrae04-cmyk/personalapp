import { useEffect, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { local } from '@/api/base44Client';

// 회사 엑셀 양식(정비서 · 정기 재고 점검). 프로그램 코드에는 없고 이 PC에만 저장된다.
export default function FormTemplates() {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => { local?.templates?.info().then(setInfo).catch(() => {}); }, []);

  const choose = async (key) => {
    setBusy(key); setError(''); setStatus('');
    try {
      const r = await local.templates.set(key);
      if (!r?.canceled) { setInfo(r); setStatus(`${r[key].label}을(를) 저장했습니다.`); }
    } catch (err) {
      setError(String(err?.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, ''));
    } finally { setBusy(''); }
  };

  const items = info ? Object.entries(info) : [];
  const missing = items.filter(([, t]) => !t.exists).length;

  return <section className="space-y-4 rounded-2xl border bg-white p-6">
    <div>
      <h2 className="flex items-center gap-2 font-semibold"><FileSpreadsheet className="h-4 w-4 text-[#13406E]" />엑셀 양식</h2>
      <p className="mt-1 text-sm text-[#6B7684]">카트에서 만드는 정비서 · 재고 조사 · 정기 재고 점검 엑셀은 회사 양식 파일에 칸을 채워 만듭니다. 양식 파일은 이 PC에만 저장되고, 백업 파일에도 같이 담깁니다.</p>
      {missing > 0 && <p className="mt-2 rounded-lg bg-[#FFF6E5] px-3 py-2 text-[13px] text-[#8A5A00]">양식 {missing}개가 아직 없습니다. 받은 양식 파일(.xlsx)을 넣어 주세요.</p>}
    </div>
    <ul className="divide-y divide-[#EDEFF3] rounded-xl border">
      {items.map(([key, t]) => <li key={key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">{t.exists && <CheckCircle2 className="h-4 w-4 text-[#1F8A5B]" />}{t.label}</p>
          <p className="text-[12.5px] text-[#8A93A0]">{t.use}에 사용 · {t.exists ? `넣은 날 ${new Date(t.updated).toLocaleDateString('ko-KR')}` : '없음'}</p>
        </div>
        <button type="button" disabled={!!busy} onClick={() => choose(key)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#13406E] bg-white px-3.5 py-1.5 text-sm text-[#13406E] disabled:opacity-50">
          {busy === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{t.exists ? '바꾸기' : '파일 넣기'}
        </button>
      </li>)}
    </ul>
    {status && <p role="status" className="text-[13px] text-[#13406E]">{status}</p>}
    {error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>}
  </section>;
}
