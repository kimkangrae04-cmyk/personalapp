import { useEffect, useState } from 'react';
import { Check, Loader2, UserRound } from 'lucide-react';
import { NICK_COLORS, getMyProfile, saveMyProfile } from '@/lib/user-profile';

// 이 PC 사용자의 닉네임과 색
export default function MyProfileSettings() {
  const [nickname, setNickname] = useState('');
  const [color, setColor] = useState(NICK_COLORS[0]);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { getMyProfile().then((p) => { if (!p) return; setSaved(p); setNickname(p.nickname || ''); setColor(p.color || NICK_COLORS[0]); }); }, []);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMessage(''); setError('');
    try { const p = await saveMyProfile({ nickname, color }); setSaved(p); setMessage('저장했습니다. 이제 이 PC에서 적는 매입·반품에 이 닉네임이 붙습니다.'); }
    catch (err) { setError(String(err?.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')); }
    finally { setBusy(false); }
  };
  const changed = nickname.trim() !== (saved?.nickname || '') || color !== (saved?.color || NICK_COLORS[0]);
  return <form onSubmit={save} className="space-y-4 rounded-2xl border bg-white p-6">
    <div>
      <h2 className="flex items-center gap-2 font-semibold"><UserRound className="h-4 w-4 text-[#13406E]" />내 닉네임</h2>
      <p className="mt-1 text-sm text-[#6B7684]">이 PC에서 매입·반품을 적으면 기록 옆에 닉네임이 색깔 이름표로 붙습니다. 사업장 공유 중이면 다른 PC에서도 같은 이름표로 보여서 누가 매입했는지 구분됩니다. 닉네임을 바꾸면 예전 기록의 이름표도 함께 바뀝니다.</p>
    </div>
    <div className="flex flex-wrap items-end gap-4">
      <label className="block text-sm font-medium">닉네임
        <input value={nickname} onChange={(e) => setNickname(e.target.value.slice(0, 12))} required placeholder="예: 사장님, 민수" className="mt-1.5 h-11 w-48 rounded-lg border px-3 text-[15px]" />
      </label>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">색</legend>
        <div className="flex flex-wrap gap-2">{NICK_COLORS.map((c) => <button key={c} type="button" aria-label={`색 ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
          className={`h-9 w-9 rounded-full border-2 transition ${color === c ? 'border-[#16202A] ring-2 ring-offset-2 ring-[#16202A]/30' : 'border-white shadow-[0_0_0_1px_#DDE1E7]'}`} style={{ backgroundColor: c }} />)}</div>
      </fieldset>
      {nickname.trim() && <div className="pb-1.5"><p className="mb-1.5 text-[12px] text-[#6B7684]">미리 보기</p><span className="inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ backgroundColor: color }}>{nickname.trim()}</span></div>}
    </div>
    {message && <p role="status" className="text-[13px] text-[#1F6B40]">{message}</p>}
    {error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>}
    <button type="submit" disabled={busy || !nickname.trim() || !changed} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}닉네임 저장</button>
  </form>;
}
