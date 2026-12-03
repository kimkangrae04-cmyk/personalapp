import { Link, Outlet, useLocation } from 'react-router-dom';
import { NotebookPen, Settings } from 'lucide-react';
import { useVat } from '@/hooks/use-vat';
import { cn } from '@/lib/utils';
import { RefreshButton } from '@/components/AppRefresh';
import NameConflictHost from '@/components/NameConflictHost';
import { useCart } from '@/lib/cart';
import { UpdateBanner } from '@/components/AppUpdate';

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
          <RefreshButton className="shrink-0 rounded-xl p-2 text-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-60" />
          <Link to="/settings" aria-label="설정" title="설정" className="shrink-0 rounded-xl p-2 text-[#13406E] hover:bg-[#EEF3F9]"><Settings className="h-5 w-5" /></Link>
        </div>
      </header>
      <UpdateBanner />
      <main className="mx-auto max-w-5xl px-5 py-7 pb-20">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[#6B7684]"><Link to="/settings" className="rounded-full border bg-white px-3 py-1">{vat.label}</Link><span>단가는 부가세 별도 · 금액과 합계는 표시된 VAT 설정 적용</span></div>
        <Outlet />
      </main>
      <NameConflictHost />
    </div>
  );
}