import { Link, useLocation } from 'react-router-dom';

export default function PageNotFound() {
  const location = useLocation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="max-w-md text-center">
        <h1 className="text-6xl font-light text-slate-300">404</h1>
        <p className="mt-4 text-slate-600">"{location.pathname}" 화면을 찾지 못했습니다.</p>
        <Link to="/history" className="mt-6 inline-block rounded-xl bg-[#13406E] px-5 py-2.5 text-sm text-white">매입 내역으로</Link>
      </div>
    </div>
  );
}
