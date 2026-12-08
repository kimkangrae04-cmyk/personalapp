import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NotebookPen, PanelRightOpen, Settings } from 'lucide-react';
import { local } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { reloadApp } from '@/components/AppRefresh';
import { useVat } from '@/hooks/use-vat';
import { cn } from '@/lib/utils';
import { RefreshButton } from '@/components/AppRefresh';
import NameConflictHost from '@/components/NameConflictHost';
import { useCart } from '@/lib/cart';
import { UpdateBanner, UpdateButton } from '@/components/AppUpdate';
import { openWidget, useWidgetState } from '@/components/WidgetSettings';

const NAV = [
  { label: '매입 내역', path: '/' },
  { label: '새 매입일', path: '/new' },
  { label: '새 반품일', path: '/returns/new' },
  { label: '반품 내역', path: '/returns' },
  { label: '거래처', path: '/vendors' },
  { label: '제조사', path: '/manufacturers' },
  { label: '부품 목록', path: '/parts' },
  { label: '카트', path: '/cart', cart: true },
  { label: '매뉴얼', path: '/manuals' },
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
    const offDb = local?.onDbChanged?.((info) => { queryClientInstance.invalidateQueries(); if (info?.entity !== 'QuickNote') setOutside(true); });
    // 위젯의 '거래 관리자에서 보기': 그 화면으로 옮긴다(이미 그 화면이면 다시 불러와 새 기록을 보인다)
    const offNav = local?.onNavigate?.((route) => { if (!route) return; setOutside(false); if (window.location.hash === '#' + route) reloadApp(); else navigate(route); });
    return () => { offDb?.(); offNav?.(); };
  }, [navigate]);

  const isActive = (path) =>
    path === '/' ? pathname === '/' || pathname.startsWith('/history') : path === '/returns' ? pathname === '/returns' : pathname.startsWith(path);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#16202A]">
      <header className="sticky top-0 z-30 border-b border-[#E6E8EC] bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-[64px] max-w-5xl items-center gap-4 px-5">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[#13406E] text-white shadow-[0_2px_8px_rgba(19,64,110,0.28)]">
              <NotebookPen className="h-[17px] w-[17px]" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.01em]">매입 장부</span>
          </Link>
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
            {NAV.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  'whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors duration-200',
                  isActive(item.path)
                    ? 'bg-[#EEF3F9] text-[#13406E]'
                    : 'text-[#69737F] hover:bg-[#F3F4F6] hover:text-[#16202A]'
                )}
              >
                {item.label}
                {item.cart && cart.length > 0 && <span className="ml-1 rounded-full bg-[#13406E] px-1.5 text-[11px] text-white">{cart.length}</span>}
              </Link>
            ))}
          </nav>
          {local?.widget && <button type="button" onClick={openWidget} title={widget?.shortcut ? `빠른 매입 위젯 열기 (${widget.shortcut})` : '빠른 매입 위젯 열기'} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#13406E] px-3 py-1.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(19,64,110,0.25)] transition hover:bg-[#0F3358]"><PanelRightOpen className="h-4 w-4" />위젯 열기</button>}
          <RefreshButton className="shrink-0 rounded-xl p-2 text-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-60" />
          <UpdateButton />
          <Link to="/settings" aria-label="설정" title="설정" className="shrink-0 rounded-xl p-2 text-[#13406E] hover:bg-[#EEF3F9]"><Settings className="h-5 w-5" /></Link>
        </div>
      </header>
      <UpdateBanner />
      {outside && <div role="status" className="border-b border-[#DCE4EE] bg-[#EEF3F9]"><div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-2 text-[13px] text-[#13406E]"><span>빠른 매입에서 기록이 바뀌었습니다.</span><button type="button" onClick={reloadApp} className="rounded-lg bg-[#13406E] px-3 py-1 text-[12.5px] font-medium text-white">새로고침</button><button type="button" onClick={() => setOutside(false)} className="ml-auto text-[12px] text-[#6B7684]">닫기</button></div></div>}
      <main className="mx-auto max-w-5xl px-5 py-7 pb-20">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[#6B7684]"><Link to="/settings" className="rounded-full border bg-white px-3 py-1">{vat.label}</Link><span>단가는 부가세 별도 · 금액과 합계는 표시된 VAT 설정 적용</span></div>
        <Outlet />
      </main>
      <NameConflictHost />
    </div>
  );
}