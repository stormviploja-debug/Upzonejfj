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
import Termos from './pages/Termos.jsx';
import NotFound from './pages/NotFound.jsx';
import Catalog from './pages/shop/Catalog.jsx';
import ProductPage from './pages/shop/ProductPage.jsx';
import Cart from './pages/shop/Cart.jsx';
import Vip from './pages/shop/Vip.jsx';
import Entrar from './pages/account/Entrar.jsx';
import Redefinir from './pages/account/Redefinir.jsx';
import AccountLayout from './pages/account/AccountLayout.jsx';
import Perfil from './pages/account/Perfil.jsx';
import { PedidosLista, PedidoDetalhe } from './pages/account/Pedidos.jsx';
import Entregas from './pages/account/Entregas.jsx';
import VipHistorico from './pages/account/VipHistorico.jsx';
import Notificacoes from './pages/account/Notificacoes.jsx';
import { TicketsLista, TicketDetalhe } from './pages/account/Tickets.jsx';

// O painel é carregado sob demanda para não pesar no site público.
const AdminRoot = lazy(() => import('./pages/admin/AdminRoot.jsx'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const ProductsAdmin = lazy(() => import('./pages/admin/ProductsAdmin.jsx'));
const NewsAdmin = lazy(() => import('./pages/admin/NewsAdmin.jsx'));
const TeamAdmin = lazy(() => import('./pages/admin/TeamAdmin.jsx'));
const ImagesAdmin = lazy(() => import('./pages/admin/ImagesAdmin.jsx'));
const SiteAdmin = lazy(() => import('./pages/admin/SiteAdmin.jsx'));
const LinksAdmin = lazy(() => import('./pages/admin/LinksAdmin.jsx'));
const PedidosAdmin = lazy(() => import('./pages/admin/PedidosAdmin.jsx'));
const LojaAdmin = lazy(() => import('./pages/admin/LojaAdmin.jsx'));
const ClientesAdmin = lazy(() => import('./pages/admin/ClientesAdmin.jsx'));
const CuponsAdmin = lazy(() => import('./pages/admin/CuponsAdmin.jsx'));
const VipAdmin = lazy(() => import('./pages/admin/VipAdmin.jsx'));
const AvisosAdmin = lazy(() => import('./pages/admin/AvisosAdmin.jsx'));
const TicketsAdmin = lazy(() => import('./pages/admin/TicketsAdmin.jsx'));
const FinanceiroAdmin = lazy(() => import('./pages/admin/FinanceiroAdmin.jsx'));
const LogsAdmin = lazy(() => import('./pages/admin/LogsAdmin.jsx'));
const AdminsAdmin = lazy(() => import('./pages/admin/AdminsAdmin.jsx'));
const ConfigAdmin = lazy(() => import('./pages/admin/ConfigAdmin.jsx'));
const TermosAdmin = lazy(() => import('./pages/admin/TermosAdmin.jsx'));
const PixAdmin = lazy(() => import('./pages/admin/PixAdmin.jsx'));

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
          <Route path="termos" element={<Termos />} />
          <Route path="loja/catalogo" element={<Catalog />} />
          <Route path="loja/produto/:slug" element={<ProductPage />} />
          <Route path="carrinho" element={<Cart />} />
          <Route path="vip" element={<Vip />} />
          <Route path="conta" element={<AccountLayout />}>
            <Route index element={<Perfil />} />
            <Route path="resumo" element={<Navigate to="/conta" replace />} />
            <Route path="pedidos" element={<PedidosLista />} />
            <Route path="pedidos/:code" element={<PedidoDetalhe />} />
            <Route path="entregas" element={<Entregas />} />
            <Route path="vip/historico" element={<VipHistorico />} />
            <Route path="notificacoes" element={<Notificacoes />} />
            <Route path="tickets" element={<TicketsLista />} />
            <Route path="tickets/:code" element={<TicketDetalhe />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="conta/entrar" element={<Entrar />} />
        <Route path="conta/redefinir" element={<Redefinir mode="reset" />} />
        <Route path="conta/verificar" element={<Redefinir mode="verify" />} />

        <Route path="admin" element={<AdminRoot />}>
          <Route index element={<Dashboard />} />
          <Route path="produtos" element={<ProductsAdmin />} />
          <Route path="noticias" element={<NewsAdmin />} />
          <Route path="equipe" element={<TeamAdmin />} />
          <Route path="imagens" element={<ImagesAdmin />} />
          <Route path="site" element={<SiteAdmin />} />
          <Route path="links" element={<LinksAdmin />} />
          <Route path="pedidos" element={<PedidosAdmin />} />
          <Route path="loja" element={<LojaAdmin />} />
          <Route path="clientes" element={<ClientesAdmin />} />
          <Route path="cupons" element={<CuponsAdmin />} />
          <Route path="vip" element={<VipAdmin />} />
          <Route path="avisos" element={<AvisosAdmin />} />
          <Route path="tickets" element={<TicketsAdmin />} />
          <Route path="financeiro" element={<FinanceiroAdmin />} />
          <Route path="logs" element={<LogsAdmin />} />
          <Route path="administradores" element={<AdminsAdmin />} />
          <Route path="configuracoes" element={<ConfigAdmin />} />
          <Route path="termos" element={<TermosAdmin />} />
          <Route path="pix" element={<PixAdmin />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
