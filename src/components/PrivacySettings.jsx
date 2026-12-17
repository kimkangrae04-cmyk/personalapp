import { useState } from 'react';
import { EyeOff } from 'lucide-react';
import { PRIVACY_SECONDS, readPrivacy, savePrivacy } from '@/lib/privacy-blur';

const label = (s) => (s < 60 ? `${s}초` : `${s / 60}분`);

// 자리 비움 가리기 설정: 켜기/끄기, 몇 초 뒤에 가릴지
export default function PrivacySettings() {
  const [v, setV] = useState(readPrivacy());
  const update = (patch) => setV(savePrivacy(patch));
  return <section className="space-y-4 rounded-2xl border bg-white p-6">
    <div className="flex items-center justify-between gap-5">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><EyeOff className="h-4 w-4 text-[#13406E]" />자리 비움 가리기</h2>
        <p className="mt-1 text-sm text-[#6B7684]">정한 시간 동안 마우스·키보드를 쓰지 않으면 단가(금액)와 거래처를 흐리게 가립니다. 마우스를 움직여도 그대로이고, 창 아무 곳이나 <b>클릭</b>해야 다시 보입니다. 그 클릭은 버튼을 누르지 않고 가리기만 풉니다.</p>
      </div>
      <button type="button" role="switch" aria-label="자리 비움 가리기" aria-checked={v.enabled} onClick={() => update({ enabled: !v.enabled })} className={`relative h-7 w-12 shrink-0 rounded-full transition ${v.enabled ? 'bg-[#13406E]' : 'bg-gray-300'}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${v.enabled ? 'left-6' : 'left-1'}`} /></button>
    </div>
    <fieldset disabled={!v.enabled} className="flex flex-wrap items-center gap-2 disabled:opacity-50">
      <legend className="mb-2 text-sm font-medium">가리기까지 시간</legend>
      {PRIVACY_SECONDS.map((s) => <button key={s} type="button" aria-pressed={v.seconds === s} onClick={() => update({ seconds: s })} className={`h-9 rounded-full border px-4 text-sm transition ${v.seconds === s ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E]'}`}>{label(s)}</button>)}
    </fieldset>
    <p className="text-xs text-[#8A93A0]">본 창과 빠른 매입 위젯 창이 각자 따로 셉니다. 설정은 이 PC에 저장됩니다.</p>
  </section>;
}
