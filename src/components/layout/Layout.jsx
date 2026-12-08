import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar.jsx';
import Footer from './Footer.jsx';
import BottomNav from './BottomNav.jsx';
import CouponBanner from './CouponBanner.jsx';
import SupportFab from './SupportFab.jsx';
import { track } from '../../lib/api.js';

export default function Layout() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  useEffect(() => {
    track();
  }, []);

  return (
    <div className="relative flex min-h-screen flex-col pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:pb-0">
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-md bg-brand-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Pular para o conteúdo
      </a>
      <Navbar />
      <CouponBanner />
      <main id="conteudo" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <BottomNav />
      <SupportFab />
    </div>
  );
}
