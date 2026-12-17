import { useEffect, useState } from 'react';
import { Check, Copy, Laptop, Loader2, Network, RefreshCw, Server, ShieldAlert, ShieldCheck, Unplug, X } from 'lucide-react';
import { local } from '@/api/base44Client';
import { confirmDialog } from '@/lib/confirm-dialog';

// 사업장 공유: 이 PC를 본점으로 열거나, 본점 PC에 지점으로 연결한다.
const card = 'space-y-4 rounded-2xl border bg-white p-6';
const btn = 'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50';
const errText = (err) => String(err?.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');

export function useShareState() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const s = local?.share;
    if (!s) return undefined;
    s.state().then(setState).catch(() => {});
    const off = s.onStatus(setState);
    // 지점 PC 목록의 '연결됨' 표시를 가끔 새로 고친다
    const t = setInterval(() => s.state().then(setState).catch(() => {}), 10000);
    return () => { off?.(); clearInterval(t); };
  }, []);
  return [state, setState];
}

const left = (at) => {
  const m = Math.max(0, Math.ceil((at - Date.now()) / 60000));
  return m ? `${m}분 뒤 만료` : '곧 만료';
};

const when = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 90) return '방금';
  if (diff < 3600) return `${Math.round(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.round(diff / 3600)}시간 전`;
  return d.toLocaleDateString('ko-KR');
};

/** 본점 PC에 연결하는 칸(설정 화면, 첫 화면에서 같이 쓴다): 초대키 하나, 또는 주소와 코드를 따로 */
export function ShareConnectForm({ onDone }) {
  const [invite, setInvite] = useState('');
  const [manual, setManual] = useState(false);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [pairing, setPairing] = useState(null);
  useEffect(() => local?.share?.onPairing?.((info) => setPairing(info)), []);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setStatus(''); setPairing(null);
    try {
      const r = await local.share.connect(manual ? { address, code: code.replace(/\D/g, '') } : { invite });
      setStatus(`본점(${r.hostName})에 연결했습니다. 프로그램을 다시 켭니다…`);
      onDone?.();
    } catch (err) { setError(errText(err)); }
    finally { setBusy(false); setPairing(null); }
  };
  const ready = manual ? code.length === 6 && address.trim() : invite.replace(/[^0-9a-z]/gi, '').length >= 15;
  return <form onSubmit={submit} className="space-y-3">
    {!manual ? <label className="block text-sm font-medium">초대키
      <input value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())} required placeholder="TM-XXXX-XXXX-XXXXX" autoComplete="off" spellCheck={false} className="mt-1.5 h-12 w-full rounded-lg border px-3 font-mono text-[18px] tracking-[0.12em]" />
    </label> : <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
      <label className="block text-sm font-medium">본점 PC 주소
        <input value={address} onChange={(e) => setAddress(e.target.value)} required placeholder="예: 192.168.0.10" inputMode="decimal" autoComplete="off" className="mt-1.5 h-11 w-full rounded-lg border px-3 font-mono text-[15px]" />
      </label>
      <label className="block text-sm font-medium">연결 코드
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required minLength={6} placeholder="6자리" inputMode="numeric" autoComplete="off" className="mt-1.5 h-11 w-full rounded-lg border px-3 font-mono text-[18px] tracking-[0.3em]" />
      </label>
    </div>}
    <p className="text-[12.5px] leading-5 text-[#6B7684]">본점 PC의 <b>설정 → 사업장 공유</b>에 초대키가 나와 있습니다. 넣으면 본점 화면에 허용 창이 뜹니다. 연결하면 이 PC는 본점의 데이터를 보고 저장하며, 이 PC에 있던 원래 데이터는 백업만 해 두고 그대로 둡니다.</p>
    {busy && pairing && <div role="status" className="rounded-xl border border-[#CFE0F1] bg-[#F3F8FD] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#13406E]"><Loader2 className="h-4 w-4 animate-spin" />본점 PC({pairing.hostName})에서 <b>허용</b>을 눌러 주세요</p>
      <p className="mt-2 text-[12.5px] text-[#5C6672]">확인 번호</p>
      <p className="font-mono text-[26px] font-bold tracking-[0.12em] text-[#16202A]">{pairing.digits}</p>
      <p className="mt-1 text-[12.5px] text-[#5C6672]">본점 화면에 뜬 확인 번호와 같은지 확인하세요. 다르면 본점에서 거부를 누르세요. 2분 안에 허용하지 않으면 취소됩니다.</p>
    </div>}
    {error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>}
    {status && <p role="status" className="text-[13px] text-[#1F6B40]">{status}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={busy || !ready} className={`${btn} bg-[#13406E] text-white`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Network className="h-4 w-4" />}본점에 연결</button>
      <button type="button" onClick={() => { setManual((v) => !v); setError(''); }} className="text-[12.5px] text-[#5C6672] underline">{manual ? '초대키로 연결' : '주소와 코드로 직접 연결'}</button>
    </div>
  </form>;
}

function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* 복사 못 함 */ } }}
    className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0F1] bg-white px-2.5 py-1.5 text-[12.5px] text-[#13406E]">{done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{done ? '복사됨' : '복사'}</button>;
}

export default function ShareSettings() {
  const [state, setState] = useShareState();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);
  if (!local?.share || !state) return null;

  const run = (key, fn) => async () => {
    setBusy(key); setError('');
    try { const r = await fn(); if (r?.mode) setState(r); } catch (err) { setError(errText(err)); } finally { setBusy(''); }
  };

  const head = <div>
    <h2 className="flex items-center gap-2 font-semibold"><Network className="h-4 w-4 text-[#13406E]" />사업장 공유</h2>
    <p className="mt-1 text-sm text-[#6B7684]">가게의 다른 PC와 같은 데이터를 함께 씁니다. 한 PC(본점)가 데이터를 맡고, 다른 PC는 가게 네트워크로 본점에 붙습니다. 데이터는 가게 밖으로 나가지 않습니다.</p>
  </div>;
  const errorBox = error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>;

  if (state.mode === 'host' && state.host) {
    const h = state.host;
    return <section className={card}>
      {head}
      <div className="rounded-xl border border-[#CFE0F1] bg-[#F3F8FD] p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-[#13406E]"><Server className="h-4 w-4" />{h.running ? '이 PC가 본점입니다' : '본점을 열지 못했습니다'}</p>
        {h.error && <p className="mt-1 text-[13px] text-[#B23B2E]">{h.error}</p>}
        {h.alert && <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-[#FFF4E5] px-3 py-2 text-[12.5px] text-[#8A4B00]"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />{h.alert}</p>}
        {h.running && !h.alive && <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-[13px] text-[#5C6672]">{h.lockedUntil ? `틀린 연결 시도가 많아 ${new Date(h.lockedUntil).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지 새 연결을 막았습니다.` : '초대키가 만료되었거나 이미 쓰였습니다.'}</p>
          {!h.lockedUntil && <button type="button" onClick={run('code', () => local.share.newCode())} disabled={!!busy} className={`${btn} bg-[#13406E] text-white`}><RefreshCw className="h-4 w-4" />새 초대키 만들기</button>}
        </div>}
        {h.running && h.alive && (h.invites?.length ? <div className="mt-3 space-y-2">
          <p className="text-[12px] text-[#5C6672]">초대키</p>
          {h.invites.map((v) => <div key={v.address} className="flex flex-wrap items-center gap-2">
            <span className="select-all rounded-lg bg-white px-3 py-1.5 font-mono text-[22px] font-bold tracking-[0.08em] text-[#16202A]">{v.invite}</span>
            <CopyButton text={v.invite} />
            <button type="button" onClick={run('code', () => local.share.newCode())} disabled={!!busy} title="새 초대키 만들기 (예전 키로는 새로 연결할 수 없게 됩니다)" aria-label="초대키 새로 만들기" className="rounded-lg p-1.5 text-[#5C6672] hover:bg-white"><RefreshCw className="h-4 w-4" /></button>
          </div>)}
          <p className="text-[12px] text-[#8A93A0]">{left(h.expiresAt)} · 한 번 연결에 쓰이면 바로 새 키로 바뀝니다 · 직접 넣을 때: 주소 {h.invites.map((v) => v.address).join(', ')}, 연결 코드 {h.code}</p>
        </div> : <p className="mt-2 text-[13px] text-[#8A5B12]">가게 네트워크에 연결되어 있지 않아 초대키를 만들 수 없습니다.</p>)}
        <p className="mt-3 flex items-start gap-1.5 text-[12.5px] leading-5 text-[#5C6672]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1F6B40]" /><span>주고받는 내용은 모두 암호화됩니다. 초대키가 맞아도 이 PC에서 <b>허용</b>을 눌러야 연결되고, 그때 두 PC에 같은 확인 번호{h.digits ? ` (${h.digits})` : ''}가 나옵니다.</span></p>
        <p className="mt-2 text-[12.5px] leading-5 text-[#5C6672]">다른 PC의 설정 → 사업장 공유 → <b>본점에 연결</b>에 초대키를 붙여 넣으면 됩니다. 이미 연결된 PC는 본점 PC 주소가 바뀌어도 가게 네트워크에서 스스로 다시 찾습니다. 처음 열 때 윈도우가 방화벽 허용을 물으면 <b>개인 네트워크 허용</b>을 눌러 주세요. 본점 PC가 켜져 있어야 다른 PC가 쓸 수 있습니다.</p>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">연결된 PC {h.clients.length ? `${h.clients.length}대` : ''}</p>
        {h.clients.length ? <ul className="divide-y divide-[#EDEFF3] rounded-xl border">{h.clients.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium"><Laptop className="h-4 w-4 text-[#5C6672]" />{c.name}
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${c.online ? 'bg-[#E7F5EC] text-[#1F6B40]' : 'bg-[#F1F3F5] text-[#6B7684]'}`}>{c.online ? '연결됨' : '꺼짐'}</span></p>
            <p className="text-[12px] text-[#8A93A0]">{c.address || '-'} · 마지막 접속 {when(c.lastSeen)}</p>
          </div>
          <button type="button" disabled={!!busy} onClick={async () => { if (await confirmDialog({ title: `${c.name}의 연결을 끊을까요?`, description: '그 PC는 다시 연결 코드를 넣어야 본점 데이터를 쓸 수 있습니다.', confirmLabel: '연결 끊기' })) run('rm' + c.id, () => local.share.removeClient(c.id))(); }} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] text-[#B23B2E] hover:bg-[#FDF1F0]"><X className="h-4 w-4" />내보내기</button>
        </li>)}</ul> : <p className="text-[13px] text-[#8A93A0]">아직 연결된 PC가 없습니다.</p>}
      </div>
      {errorBox}
      <button type="button" disabled={!!busy} onClick={async () => { if (await confirmDialog({ title: '본점 공유를 끌까요?', description: '연결된 PC들은 본점 데이터를 쓸 수 없게 됩니다. 이 PC의 데이터는 그대로입니다.', confirmLabel: '공유 끄기' })) run('off', () => local.share.off())(); }} className={`${btn} border border-[#DDE1E7] bg-white text-[#3F4954]`}><Unplug className="h-4 w-4" />본점 공유 끄기</button>
    </section>;
  }

  if (state.mode === 'client' && state.client) {
    const c = state.client;
    const mismatch = c.hostVersion && c.hostVersion !== state.version;
    return <section className={card}>
      {head}
      <div className={`rounded-xl border p-4 ${c.connected ? 'border-[#CFE6D8] bg-[#F1FAF4]' : 'border-[#F2C9C4] bg-[#FDF3F2]'}`}>
        <p className={`flex items-center gap-2 text-sm font-semibold ${c.connected ? 'text-[#1F6B40]' : 'text-[#B23B2E]'}`}><Laptop className="h-4 w-4" />{c.connected ? `본점(${c.hostName})에 연결되어 있습니다` : '본점 PC에 연결할 수 없습니다'}</p>
        <p className="mt-1 font-mono text-[13px] text-[#3F4954]">{c.address.replace(/^http:\/\//, '')}</p>
        {!c.connected && <p className="mt-1 text-[12.5px] text-[#5C6672]">{c.error || '본점 PC와 거래 관리자가 켜져 있는지 확인해 주세요.'}</p>}
        {mismatch && <p className="mt-2 text-[12.5px] text-[#8A5B12]">본점은 {c.hostVersion}, 이 PC는 {state.version}입니다. 두 PC 모두 최신 버전으로 업데이트해 주세요.</p>}
      </div>
      <p className="text-[12.5px] leading-5 text-[#6B7684]">이 PC는 본점의 데이터를 보고 저장합니다. 백업과 데이터 가져오기, 매입 받기 함(PhotoDrop)은 본점 PC에서 합니다. 연결을 끊으면 이 PC에 원래 있던 데이터로 돌아갑니다.</p>
      {c.unpaired && <ShareConnectForm />}
      {errorBox}
      <button type="button" disabled={!!busy} onClick={async () => { if (await confirmDialog({ title: '본점과 연결을 끊을까요?', description: '프로그램을 다시 켜고 이 PC의 원래 데이터로 돌아갑니다. 본점 데이터는 그대로입니다.', confirmLabel: '연결 끊기' })) run('off', () => local.share.off())(); }} className={`${btn} border border-[#DDE1E7] bg-white text-[#3F4954]`}><Unplug className="h-4 w-4" />연결 끊기</button>
    </section>;
  }

  return <section className={card}>
    {head}
    <div className="grid gap-3 sm:grid-cols-2">
      <button type="button" disabled={!!busy} onClick={run('host', () => local.share.host())} className="flex flex-col items-start gap-1 rounded-xl border border-[#DDE1E7] p-4 text-left transition hover:border-[#13406E] disabled:opacity-50">
        <span className="flex items-center gap-2 text-sm font-semibold text-[#13406E]">{busy === 'host' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Server className="h-4 w-4" />}이 PC를 본점으로</span>
        <span className="text-[12.5px] text-[#6B7684]">이 PC의 데이터를 다른 PC와 함께 씁니다. 보통 켜 두는 PC가 좋습니다.</span>
      </button>
      <button type="button" disabled={!!busy} onClick={() => setConnecting((v) => !v)} aria-expanded={connecting} className="flex flex-col items-start gap-1 rounded-xl border border-[#DDE1E7] p-4 text-left transition hover:border-[#13406E] disabled:opacity-50">
        <span className="flex items-center gap-2 text-sm font-semibold text-[#13406E]"><Laptop className="h-4 w-4" />본점에 연결</span>
        <span className="text-[12.5px] text-[#6B7684]">다른 PC(본점)의 데이터를 이 PC에서 보고 입력합니다.</span>
      </button>
    </div>
    {connecting && <div className="rounded-xl border border-[#E6E8EC] p-4"><ShareConnectForm /></div>}
    {errorBox}
  </section>;
}
