import { useEffect, useState } from 'react';
import { Database, Download, FolderOpen, Loader2, Upload } from 'lucide-react';
import { local } from '@/api/base44Client';
import { confirmDialog } from '@/lib/confirm-dialog';

// 데이터 관리: 가져오기(예전 거래 관리자 내보내기 파일 · 백업 파일), 백업 저장, 저장 폴더 열기
// 이 PC(프로그램)에 저장되는 화면 설정: 카트·프리셋·VAT·엑셀 인쇄·보기 방식
const SETTING_PREFIXES = ['tm-', 'purchase-ledger-', 'parts-view'];
const isSetting = (k) => SETTING_PREFIXES.some((p) => String(k).startsWith(p));

function browserSettings() {
  const out = {};
  for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); if (k && isSetting(k)) out[k] = localStorage.getItem(k); }
  return out;
}

/** 가져오기 실행(첫 실행 화면에서도 쓴다). 반환: 결과 문구 */
export async function runImport({ onProgress } = {}) {
  const off = local.onImportProgress((t) => onProgress?.(t));
  try {
    const r = await local.importData();
    if (r?.canceled) return null;
    for (const [k, v] of Object.entries(r.settings || {})) if (isSetting(k) && typeof v === 'string') localStorage.setItem(k, v);
    const total = Object.values(r.counts || {}).reduce((s, n) => s + n, 0);
    const img = r.images || {};
    return `기록 ${total.toLocaleString()}건 · 사진 ${(img.saved || 0) + (img.downloaded || 0)}장을 가져왔습니다.` + (r.templates ? ` 엑셀 양식 ${r.templates}개도 넣었습니다.` : '') + (img.failed ? ` (사진 ${img.failed}장은 가져오지 못했습니다)` : '');
  } finally { off(); }
}

export default function DataManager() {
  const [info, setInfo] = useState(null);
  const [counts, setCounts] = useState(null);
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    local.info().then(setInfo).catch(() => {});
    local.dbCount().then(setCounts).catch(() => {});
  }, []);
  const total = counts ? Object.values(counts).reduce((s, n) => s + n, 0) : 0;

  const doImport = async () => {
    if (total && !(await confirmDialog({ tone: 'warning', title: '데이터를 가져올까요?', description: '지금 들어 있는 기록은 가져오는 파일의 내용으로 모두 바뀝니다. 바꾸기 전에 지금 데이터는 백업 폴더에 자동으로 한 부 저장합니다.', confirmLabel: '가져오기' }))) return;
    setBusy('import'); setError(''); setStatus('');
    try {
      const msg = await runImport({ onProgress: setStatus });
      if (!msg) { setStatus(''); return; }
      setStatus(msg + ' 화면을 새로 고칩니다…');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) { setError(err?.message || '가져오지 못했습니다.'); setStatus(''); }
    finally { setBusy(''); }
  };

  const doBackup = async () => {
    setBusy('backup'); setError(''); setStatus('');
    try {
      const r = await local.backup({ settings: browserSettings() });
      if (!r?.canceled) setStatus('백업 파일을 저장했습니다: ' + r.path);
    } catch (err) { setError(err?.message || '백업하지 못했습니다.'); }
    finally { setBusy(''); }
  };

  return <section className="space-y-4 rounded-2xl border border-[#CFE0F1] bg-[#F7FAFD] p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 font-semibold"><Database className="h-4 w-4 text-[#13406E]" />데이터 관리</h2>
        <p className="mt-1 text-sm text-[#6B7684]">모든 기록과 사진은 이 PC 안에 저장됩니다. 프로그램을 끌 때 하루 한 번 자동 백업하고(최근 30개), 아래 버튼으로 사진과 엑셀 양식까지 담은 백업 파일을 따로 저장할 수 있습니다.</p>
        {counts && <p className="mt-1 text-[13px] text-[#3F4954]">지금 기록 {total.toLocaleString()}건 · 매입 {(counts.PurchaseItem || 0).toLocaleString()}건</p>}
        {info && <p className="mt-1 break-all text-[12px] text-[#8A93A0]">저장 위치: {info.dataDir}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={doBackup} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy === 'backup' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}백업 파일 저장</button>
        <button type="button" disabled={!!busy} onClick={doImport} className="inline-flex items-center gap-1.5 rounded-xl border border-[#13406E] bg-white px-4 py-2 text-sm font-medium text-[#13406E] disabled:opacity-50">{busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}데이터 가져오기</button>
        <button type="button" onClick={() => local.openFolder('backups')} className="inline-flex items-center gap-1.5 rounded-xl border bg-white px-4 py-2 text-sm text-[#3F4954]"><FolderOpen className="h-4 w-4" />자동 백업 폴더</button>
      </div>
    </div>
    {status && <p role="status" className="text-[13px] text-[#13406E]">{status}</p>}
    {error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>}
  </section>;
}
