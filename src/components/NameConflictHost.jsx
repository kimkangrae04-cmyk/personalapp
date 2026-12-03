import { useEffect, useRef, useState } from 'react';
import WorkspaceModal from '@/components/WorkspaceModal';
import { registerNameConflictHost } from '@/lib/name-conflicts';

/** 같은 부품(품번·제조사)에 전과 다른 부품명을 넣었을 때 묻는 창. 화면 어디서나 쓰도록 레이아웃에 한 번 둔다. */
export default function NameConflictHost() {
  const [list, setList] = useState(null);
  const [choice, setChoice] = useState({});
  const resolver = useRef(null);
  useEffect(() => registerNameConflictHost((conflicts) => new Promise((resolve) => {
    resolver.current = resolve; setChoice({}); setList(conflicts);
  })), []);
  const finish = (value) => { resolver.current?.(value); resolver.current = null; setList(null); };
  if (!list) return null;
  const ready = list.every((c) => choice[c.key]);
  const btn = (on) => 'rounded-lg border px-3 py-2 text-left text-[13px] leading-5 transition ' + (on ? 'border-[#13406E] bg-[#EEF3F9] text-[#13406E]' : 'hover:border-[#13406E]');
  return <WorkspaceModal open onClose={() => finish(null)} title="부품명이 이전 등록 이름과 다릅니다" description="품번과 제조사가 같으면 같은 부품입니다(거래처는 상관없음). 부품마다 어떻게 할지 골라 주세요.">
    <div className="space-y-3">
      {list.map((c) => <div key={c.key} className="rounded-xl border border-[#E6E8EC] p-3">
        <p className="text-[13px] text-[#6B7684]">품번 <b className="text-[#16202A]">{c.part_no}</b> · 제조사 {c.manufacturer || '-'}</p>
        <p className="mt-1 text-sm">이전 등록 이름 <b>{c.oldName}</b> → 이번 입력 <b className="text-[#13406E]">{c.newName}</b></p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <button type="button" className={btn(choice[c.key] === 'rename')} onClick={() => setChoice((s) => ({ ...s, [c.key]: 'rename' }))}><b>부품 이름을 "{c.newName}"(으)로 바꾸기</b><br /><span className="text-[12px] text-[#6B7684]">과거 매입·반품 기록의 이름도 모두 바뀝니다.</span></button>
          <button type="button" className={btn(choice[c.key] === 'keep')} onClick={() => setChoice((s) => ({ ...s, [c.key]: 'keep' }))}><b>기존 이름 "{c.oldName}" 그대로</b><br /><span className="text-[12px] text-[#6B7684]">이번 매입도 기존 이름으로 저장합니다.</span></button>
        </div>
      </div>)}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => finish(null)} className="rounded-xl border px-4 py-2.5 text-sm">저장 취소</button>
        <button type="button" disabled={!ready} onClick={() => finish(choice)} className="rounded-xl bg-[#13406E] px-5 py-2.5 text-sm text-white disabled:opacity-40">선택대로 저장</button>
      </div>
    </div>
  </WorkspaceModal>;
}
