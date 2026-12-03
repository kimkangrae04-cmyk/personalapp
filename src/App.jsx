import { Toaster } from "@/components/ui/toaster"
import ConfirmHost from "@/components/ConfirmHost"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
// 로컬 프로그램(파일로 열림)이라 주소 대신 # 뒤의 경로로 화면을 바꾼다
import { HashRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import ScrollToTop from './components/ScrollToTop';
import AppLayout from '@/components/AppLayout';
import FirstRunGate from '@/components/FirstRunGate';
import PurchaseHistory from '@/pages/PurchaseHistory';
import NewPurchase from '@/pages/NewPurchase';
import PurchaseDateDetail from '@/pages/PurchaseDateDetail';
import Vendors from '@/pages/Vendors';
import Parts from '@/pages/Parts';
import TradeHistory from '@/pages/TradeHistory';
import Settings from '@/pages/Settings';
import Manufacturers from '@/pages/Manufacturers';
import NewReturn from '@/pages/NewReturn';
import Returns from '@/pages/Returns';
import Cart from '@/pages/Cart';
import Manuals from '@/pages/Manuals';
import ManualDetail from '@/pages/ManualDetail';

function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<PurchaseHistory />} />
        <Route path="/new" element={<NewPurchase />} />
        <Route path="/history/:date" element={<PurchaseDateDetail />} />
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/parts" element={<Parts />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/manuals" element={<Manuals />} />
        <Route path="/manuals/:id" element={<ManualDetail />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/manufacturers" element={<Manufacturers />} />
        <Route path="/manufacturers/history" element={<TradeHistory mode="manufacturer" />} />
        <Route path="/returns/new" element={<NewReturn />} />
        <Route path="/returns" element={<Returns />} />
        <Route path="/parts/history" element={<TradeHistory mode="part" />} />
        <Route path="/vendors/history" element={<TradeHistory mode="vendor" />} />
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClientInstance}>
      <Router>
        <ScrollToTop />
        <FirstRunGate>
          <AppRoutes />
        </FirstRunGate>
      </Router>
      <Toaster />
      <ConfirmHost />
    </QueryClientProvider>
  )
}

export default App
