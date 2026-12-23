import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, BookOpen, Building2, CalendarPlus, Factory, ListChecks, NotebookPen, Package, PanelRightOpen, Settings, ShoppingCart, Undo2, Rows3 } from 'lucide-react';
import { local } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { reloadApp } from '@/components/AppRefresh';
import { useVat } from '@/hooks/use-vat';
import { cn } from '@/lib/utils';
import { RefreshButton } from '@/components/AppRefresh';
import NameConflictHost from '@/components/NameConflictHost';
import { useCart } from '@/lib/cart';
import { UpdateBanner, UpdateButton } from '@/components/AppUpdate';
import ShareBanner from '@/components/ShareBanner';
import { ensureMyProfileRecord, useMyProfile } from '@/lib/user-profile';
import { openWidget, useWidgetState } from '@/components/WidgetSettings';

// 메뉴는 성격별로 묶어 둘째 줄에 둔다(묶음 사이에 가는 구분선)
const NAV_GROUPS = [
  [{ label: '매입 통계', path: '/', icon: BarChart3 }, { label: '매입 내역', path: '/history', icon: ListChecks }, { label: '새 매입일', path: '/new', icon: CalendarPlus }],
  [{ label: '반품 내역', path: '/returns', icon: Rows3 }, { label: '새 반품일', path: '/returns/new', icon: Undo2 }],
  [{ label: '거래처', path: '/vendors', icon: Building2 }, { label: '제조사', path: '/manufacturers', icon: Factory }, { label: '부품 목록', path: '/parts', icon: Package }, { label: '매뉴얼', path: '/manuals', icon: BookOpen }],
  [{ label: '카트', path: '/cart', icon: ShoppingCart, cart: true }],
];

export default function AppLayout() {
  const { pathname } = useLocation();
  const vat = useVat();
  const cart = useCart();
  const navigate = useNavigate();
  const widget = useWidgetState();
  // 빠른 매입 위젯에서 기록이 바뀌면 알려 준다(입력 중인 화면을 갑자기 다시 불러오지 않도록 새로고침은 사용자가 누른다)
  const [outside, setOutside] = useState(false);
  useEffect(() => {
    const offDb = local?.onDbChanged?.((info) => { queryClientInstance.invalidateQueries(); if (info?.entity !== 'QuickNote' && info?.entity !== 'PartImage') setOutside(info?.remote ? 'remote' : 'widget'); });
    // 위젯의 '거래 관리자에서 보기': 그 화면으로 옮긴다(이미 그 화면이면 다시 불러와 새 기록을 보인다)
    const offNav = local?.onNavigate?.((route) => { if (!route) return; setOutside(false); if (window.location.hash === '#' + route) reloadApp(); else navigate(route); });
    return () => { offDb?.(); offNav?.(); };
  }, [navigate]);

  // 닉네임: 아직 없으면 정하자고 알리고, 있으면 함께 쓰는 표에 올려 둔다
  const { data: me } = useMyProfile();
  const [nickLater, setNickLater] = useState(() => { try { return localStorage.getItem('tm-nick-later') === '1'; } catch { return false; } });
  useEffect(() => { ensureMyProfileRecord().catch(() => {}); }, [me?.nickname, me?.color]);

  const isActive = (path) =>
    path === '/' ? pathname === '/' : path === '/returns' ? pathname === '/returns' : pathname.startsWith(path);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#16202A]">
      <header className="sticky top-0 z-30 border-b border-[#E6E8EC] bg-white/90 backdrop-blur-md">
        {/* 첫째 줄: 이름 · 빠른 동작 */}
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-5">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#13406E] text-white shadow-[0_2px_8px_rgba(19,64,110,0.28)]">
              <NotebookPen className="h-4 w-4" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.01em]">매입 장부</span>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            {local?.widget && <button type="button" onClick={openWidget} title={widget?.shortcut ? `빠른 매입 위젯 열기 (${widget.shortcut})` : '빠른 매입 위젯 열기'}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#13406E] pl-3 pr-3.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(19,64,110,0.25)] transition hover:bg-[#0F3358]">
              <PanelRightOpen className="h-4 w-4" />위젯 열기
              {widget?.shortcut && <kbd className="ml-0.5 hidden rounded bg-white/15 px-1.5 py-px font-sans text-[10.5px] font-normal text-white/85 md:inline">{widget.shortcut}</kbd>}
            </button>}
            <div className="flex h-9 items-center rounded-full border border-[#E3E8EF] bg-[#F7F9FB] p-0.5">
              <RefreshButton className="flex h-8 w-8 items-center justify-center rounded-full text-[#4A5562] transition hover:bg-white hover:text-[#13406E] hover:shadow-sm disabled:opacity-60" iconClassName="h-[17px] w-[17px]" />
              <UpdateButton compact className="[&>button]:h-8 [&>button]:min-w-8 [&>button]:justify-center [&>button]:rounded-full" />
              <Link to="/settings" aria-label="설정" title="설정"
                className={cn('flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white hover:shadow-sm', pathname.startsWith('/settings') ? 'bg-white text-[#13406E] shadow-sm' : 'text-[#4A5562] hover:text-[#13406E]')}>
                <Settings className="h-[17px] w-[17px]" />
              </Link>
            </div>
          </div>
        </div>
        {/* 둘째 줄: 메뉴(묶음별), 지금 화면은 밑줄 */}
        <nav aria-label="메뉴" className="mx-auto flex h-11 max-w-5xl items-stretch overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {NAV_GROUPS.map((group, gi) => (
            <div key={gi} className="flex items-stretch">
              {gi > 0 && <span aria-hidden className="mx-1.5 my-3 w-px bg-[#E3E7EC]" />}
              {group.map((item) => {
                const on = isActive(item.path);
                const Icon = item.icon;
                return (
                  <Link key={item.path} to={item.path} aria-current={on ? 'page' : undefined}
                    className={cn('group relative flex items-center gap-1.5 whitespace-nowrap px-2.5 text-[13px] font-medium transition-colors',
                      on ? 'text-[#13406E]' : 'text-[#69737F] hover:text-[#16202A]')}>
                    <Icon className={cn('h-[15px] w-[15px] shrink-0 transition-colors', on ? 'text-[#13406E]' : 'text-[#A0A8B3] group-hover:text-[#5C6672]')} />
                    {item.label}
                    {item.cart && cart.length > 0 && <span className="rounded-full bg-[#13406E] px-1.5 text-[10.5px] font-semibold leading-4 text-white">{cart.length}</span>}
                    <span aria-hidden className={cn('absolute inset-x-2 bottom-0 h-[2px] rounded-full transition-all', on ? 'bg-[#13406E]' : 'bg-transparent group-hover:bg-[#D5DCE5]')} />
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </header>
      <ShareBanner />
      {me && !me.nickname && !nickLater && pathname !== '/settings' && <div role="status" className="border-b border-[#DCE4EE] bg-[#F3F8FD]"><div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-5 py-2 text-[13px] text-[#13406E]"><span>닉네임을 정하면 매입 기록에 누가 입력했는지 색깔 이름표로 표시됩니다.</span><Link to="/settings" className="rounded-lg bg-[#13406E] px-3 py-1 text-[12.5px] font-medium text-white">닉네임 정하기</Link><button type="button" onClick={() => { setNickLater(true); try { localStorage.setItem('tm-nick-later', '1'); } catch { /* 무시 */ } }} className="ml-auto text-[12px] text-[#6B7684]">나중에</button></div></div>}
      <UpdateBanner />
      {outside && <div role="status" className="border-b border-[#DCE4EE] bg-[#EEF3F9]"><div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-2 text-[13px] text-[#13406E]"><span>{outside === 'remote' ? '다른 PC에서 기록이 바뀌었습니다.' : '빠른 매입에서 기록이 바뀌었습니다.'}</span><button type="button" onClick={reloadApp} className="rounded-lg bg-[#13406E] px-3 py-1 text-[12.5px] font-medium text-white">새로고침</button><button type="button" onClick={() => setOutside(false)} className="ml-auto text-[12px] text-[#6B7684]">닫기</button></div></div>}
      <main className="mx-auto max-w-5xl px-5 py-7 pb-20">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[#6B7684]"><Link to="/settings" className="rounded-full border bg-white px-3 py-1">{vat.label}</Link><span>단가는 부가세 별도 · 금액과 합계는 표시된 VAT 설정 적용</span></div>
        <Outlet />
      </main>
      <NameConflictHost />
    </div>
  );
}