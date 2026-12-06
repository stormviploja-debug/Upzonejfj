import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/layout/Layout.jsx';
import Splash from './components/ui/Splash.jsx';
import { useContent } from './context/ContentContext.jsx';
import Home from './pages/Home.jsx';
import MapPage from './pages/MapPage.jsx';
import Store from './pages/Store.jsx';
import News from './pages/News.jsx';
import NewsDetail from './pages/NewsDetail.jsx';
import Team from './pages/Team.jsx';
import Discord from './pages/Discord.jsx';
import NotFound from './pages/NotFound.jsx';
import CustomerAuth from './pages/CustomerAuth.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import Account from './pages/Account.jsx';
import Checkout from './pages/Checkout.jsx';
import Tickets from './pages/Tickets.jsx';
import Legal from './pages/Legal.jsx';
import ResetPassword from './pages/ResetPassword.jsx';

// O painel é carregado sob demanda para não pesar no site público.
const AdminRoot = lazy(() => import('./pages/admin/AdminRoot.jsx'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const ProductsAdmin = lazy(() => import('./pages/admin/ProductsAdmin.jsx'));
const NewsAdmin = lazy(() => import('./pages/admin/NewsAdmin.jsx'));
const TeamAdmin = lazy(() => import('./pages/admin/TeamAdmin.jsx'));
const ImagesAdmin = lazy(() => import('./pages/admin/ImagesAdmin.jsx'));
const SiteAdmin = lazy(() => import('./pages/admin/SiteAdmin.jsx'));
const LinksAdmin = lazy(() => import('./pages/admin/LinksAdmin.jsx'));
const PlatformAdmin = lazy(() => import('./pages/admin/PlatformAdmin.jsx'));

export default function App() {
  const { loaded } = useContent();
  if (!loaded) return <Splash />;

  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="mapa" element={<MapPage />} />
          <Route path="loja" element={<Store />} />
          <Route path="noticias" element={<News />} />
          <Route path="noticias/:id" element={<NewsDetail />} />
          <Route path="equipe" element={<Team />} />
          <Route path="discord" element={<Discord />} />
          <Route path="entrar" element={<CustomerAuth mode="login" />} />
          <Route path="cadastro" element={<CustomerAuth mode="register" />} />
          <Route path="recuperar-senha" element={<CustomerAuth mode="forgot" />} />
          <Route path="redefinir-senha" element={<ResetPassword />} />
          <Route path="verificar-email" element={<VerifyEmail />} />
          <Route path="conta" element={<Account />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="tickets" element={<Tickets />} />
          <Route path="tickets/:id" element={<Tickets />} />
          <Route path="informacoes/:kind" element={<Legal />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="admin" element={<AdminRoot />}>
          <Route index element={<Dashboard />} />
          <Route path="produtos" element={<ProductsAdmin />} />
          <Route path="noticias" element={<NewsAdmin />} />
          <Route path="equipe" element={<TeamAdmin />} />
          <Route path="imagens" element={<ImagesAdmin />} />
          <Route path="site" element={<SiteAdmin />} />
          <Route path="links" element={<LinksAdmin />} />
          <Route path="gestao" element={<PlatformAdmin />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
