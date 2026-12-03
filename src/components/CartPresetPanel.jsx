import { useState } from 'react';
import { Bookmark, BookmarkPlus, Check, ChevronDown, ChevronUp, Download, Loader2, Pencil, Save, Trash2, X } from 'lucide-react';
import { confirmDialog } from '@/lib/confirm-dialog';
import { deleteCartPreset, presetToCart, renameCartPreset, saveCartPreset, setActivePreset, useActivePreset, useCartPresets } from '@/lib/cart-presets';
import { replaceCart } from '@/lib/cart';
import { friendlyError, num } from '@/lib/format';

const input = 'h-9 rounded-lg border border-[#E3E6EB] bg-white px-2.5 text-[13px] text-[#16202A] outline-none focus:border-[#13406E]';
const btn = 'inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[13px] disabled:opacity-40';

/**
 * 카트 프리셋: 지금 카트(담은 순서 그대로)를 이름 붙여 저장하고, 저장한 프리셋을 카트로 불러온다.
 * 불러온 프리셋 이름은 양식 출력 파일 이름에 따라 붙는다.
 */
export default function CartPresetPanel({ cart, parts, onLoaded, selected = new Set() }) {
  // 프리셋에는 카트에서 체크한 부품만(카트 순서대로) 저장한다
  const picked = cart.filter((it) => selected.has(it.id));
  const { presets, isLoading } = useCartPresets();
  const active = useActivePreset();
  const activePreset = active ? presets.find((p) => p.id === active.id) : null;
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ tone: '', text: '' });

  const run = async (key, fn) => {
    setBusy(key); setMsg({ tone: '', text: '' });
    try { await fn(); } catch (err) { setMsg({ tone: 'error', text: friendlyError(err) || '저장하지 못했습니다.' }); } finally { setBusy(''); }
  };

  const saveNew = () => run('new', async () => {
    const n = name.trim();
    if (!n) throw new Error('프리셋 이름을 입력해 주세요.');
    if (!picked.length) throw new Error('프리셋으로 저장할 부품을 카트에서 체크해 주세요.');
    const same = presets.find((p) => p.name === n);
    if (same && !(await confirmDialog({ title: `'${n}' 프리셋이 이미 있습니다. 지금 카트로 덮어쓸까요?`, confirmLabel: '덮어쓰기', tone: 'warning' }))) return;
    const saved = await saveCartPreset({ id: same?.id, name: n, cart: picked });
    setActivePreset(saved);
    setNaming(false); setName('');
    setMsg({ tone: 'ok', text: `'${saved.name}' 프리셋으로 체크한 ${num(picked.length)}개를 저장했습니다.` });
  });

  const overwrite = () => run('save', async () => {
    if (!activePreset) return;
    if (!picked.length) throw new Error('프리셋으로 저장할 부품을 카트에서 체크해 주세요.');
    if (!(await confirmDialog({ title: `'${activePreset.name}' 프리셋을 지금 카트로 바꿀까요?`, description: `저장된 ${num(activePreset.items.length)}개 → 체크한 ${num(picked.length)}개 (순서 · 수량 · 비고 포함)`, confirmLabel: '저장', tone: 'warning' }))) return;
    const saved = await saveCartPreset({ id: activePreset.id, name: activePreset.name, cart: picked });
    setActivePreset(saved);
    setMsg({ tone: 'ok', text: `'${saved.name}' 프리셋을 저장했습니다.` });
  });

  const load = (preset) => run('load-' + preset.id, async () => {
    if (cart.length && !(await confirmDialog({ title: `'${preset.name}' 프리셋을 불러올까요?`, description: `지금 카트의 ${num(cart.length)}개는 비우고, 프리셋의 ${num(preset.items.length)}개를 담은 순서대로 담습니다.`, confirmLabel: '불러오기', tone: 'warning' }))) return;
    replaceCart(presetToCart(preset, parts));
    setActivePreset(preset);
    onLoaded?.();
    setOpen(false);
    setMsg({ tone: 'ok', text: `'${preset.name}' 프리셋 ${num(preset.items.length)}개를 카트에 담았습니다.` });
  });

  const rename = () => run('rename', async () => {
    const n = await renameCartPreset(editing.id, editing.name);
    if (active?.id === editing.id) setActivePreset({ id: editing.id, name: n });
    setEditing(null);
  });

  const remove = (preset) => run('del-' + preset.id, async () => {
    if (!(await confirmDialog({ title: `'${preset.name}' 프리셋을 삭제할까요?`, description: '카트에 담긴 부품은 그대로 둡니다.', confirmLabel: '삭제' }))) return;
    await deleteCartPreset(preset.id);
    if (active?.id === preset.id) setActivePreset(null);
  });

  return <div className="border-b bg-[#FAFBFC] px-4 py-3">
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#3F4954]"><Bookmark className="h-4 w-4 text-[#13406E]" />프리셋</span>
      {active ? <span className="inline-flex items-center gap-1 rounded-full border border-[#13406E]/30 bg-[#EEF3F9] py-0.5 pl-2.5 pr-1 text-[12.5px] font-medium text-[#13406E]">
        {active.name}
        <button type="button" onClick={() => setActivePreset(null)} className="rounded-full p-0.5 hover:bg-[#DCE6F2]" aria-label="프리셋 연결 해제" title="프리셋 연결 해제(카트는 그대로)"><X className="h-3.5 w-3.5" /></button>
      </span> : <span className="text-[12.5px] text-[#8A93A0]">불러온 프리셋 없음</span>}
      <div className="ml-auto flex flex-wrap gap-2">
        {activePreset && <button type="button" disabled={!picked.length || !!busy} onClick={overwrite} title={picked.length ? '' : '저장할 부품을 카트에서 체크하세요'} className={btn + ' border-[#13406E] text-[#13406E] hover:bg-[#EEF3F9]'}>{busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}프리셋에 저장</button>}
        <button type="button" disabled={!picked.length || !!busy} onClick={() => { setNaming((v) => !v); setName(''); }} title={picked.length ? '' : '저장할 부품을 카트에서 체크하세요'} className={btn + ' hover:bg-white'}><BookmarkPlus className="h-4 w-4" />새 프리셋으로 저장</button>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={btn + ' hover:bg-white'}>{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}프리셋 불러오기{presets.length ? ` (${num(presets.length)})` : ''}</button>
      </div>
    </div>

    {cart.length > 0 && !picked.length && <p className="mt-1.5 text-[12px] text-[#8A93A0]">프리셋으로 저장할 부품을 아래 카트에서 체크하세요. 체크한 부품만 저장됩니다.</p>}
    {naming && <form onSubmit={(e) => { e.preventDefault(); saveNew(); }} className="mt-2 flex flex-wrap items-center gap-2">
      <input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="프리셋 이름 (예: 월간 필수 부품)" aria-label="프리셋 이름" className={input + ' min-w-[220px] flex-1'} />
      <button type="submit" disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-[#0F3358] disabled:opacity-50">{busy === 'new' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}체크한 {num(picked.length)}개 저장</button>
      <button type="button" onClick={() => setNaming(false)} className={btn + ' hover:bg-white'}>취소</button>
    </form>}

    {open && <div className="mt-2 rounded-xl border bg-white">
      {isLoading ? <p className="flex items-center gap-2 p-3 text-[13px] text-[#6B7684]"><Loader2 className="h-4 w-4 animate-spin" />프리셋을 불러오는 중입니다</p>
        : !presets.length ? <p className="p-4 text-center text-[13px] text-[#8A93A0]">저장한 프리셋이 없습니다. 카트에 부품을 담고 "새 프리셋으로 저장"을 누르세요.</p>
        : <ul className="divide-y">{presets.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
          {editing?.id === p.id ? <form onSubmit={(e) => { e.preventDefault(); rename(); }} className="flex min-w-0 flex-1 items-center gap-2">
            <input autoFocus value={editing.name} maxLength={40} onChange={(e) => setEditing({ ...editing, name: e.target.value })} aria-label="새 프리셋 이름" className={input + ' min-w-0 flex-1'} />
            <button type="submit" disabled={!!busy} className="rounded-lg p-1.5 text-[#2E7D4F] hover:bg-[#F1FAF4]" aria-label="이름 저장">{busy === 'rename' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}</button>
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg p-1.5 text-[#8A93A0] hover:bg-[#F5F7FA]" aria-label="취소"><X className="h-4 w-4" /></button>
          </form> : <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium text-[#16202A]">{p.name}{active?.id === p.id && <span className="ml-1.5 rounded bg-[#EEF3F9] px-1.5 py-0.5 text-[11px] text-[#13406E]">카트에 불러옴</span>}</p>
            <p className="truncate text-[12px] text-[#8A93A0]">{num(p.items.length)}개 · {p.items.slice(0, 3).map((it) => it.part_no || it.product_name).filter(Boolean).join(', ')}{p.items.length > 3 ? ' …' : ''}</p>
          </div>}
          {editing?.id !== p.id && <div className="flex items-center gap-1">
            <button type="button" disabled={!!busy} onClick={() => load(p)} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#0F3358] disabled:opacity-50">{busy === 'load-' + p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}불러오기</button>
            <button type="button" onClick={() => setEditing({ id: p.id, name: p.name })} className="rounded-lg p-1.5 text-[#8A93A0] hover:bg-[#F5F7FA] hover:text-[#13406E]" aria-label="이름 바꾸기" title="이름 바꾸기"><Pencil className="h-4 w-4" /></button>
            <button type="button" disabled={!!busy} onClick={() => remove(p)} className="rounded-lg p-1.5 text-[#B6BDC7] hover:bg-[#FDF3F2] hover:text-[#C0392B]" aria-label="삭제" title="삭제">{busy === 'del-' + p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}</button>
          </div>}
        </li>)}</ul>}
    </div>}

    {msg.text && <p role={msg.tone === 'error' ? 'alert' : 'status'} className={'mt-2 text-[12.5px] ' + (msg.tone === 'error' ? 'text-[#B23B2E]' : 'text-[#2E7D4F]')}>{msg.text}</p>}
  </div>;
}
