import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AnnouncementBar from './components/AnnouncementBar.jsx';
import Header from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import CartDrawer from './components/CartDrawer.jsx';
import SearchDrawer from './components/SearchDrawer.jsx';
import Home from './pages/Home.jsx';
import Collection from './pages/Collection.jsx';
import ProductPage from './pages/ProductPage.jsx';
import Cart from './pages/Cart.jsx';
import Search from './pages/Search.jsx';
import Checkout from './pages/Checkout.jsx';
import OrderConfirmation from './pages/OrderConfirmation.jsx';
import About from './pages/About.jsx';
import Contact from './pages/Contact.jsx';
import Lookbook from './pages/Lookbook.jsx';
import SizeGuide from './pages/SizeGuide.jsx';
import Returns from './pages/Returns.jsx';
import TrackOrder from './pages/TrackOrder.jsx';
import Policy from './pages/Policy.jsx';
import NotFound from './pages/NotFound.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <AnnouncementBar />
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/collections/:handle" element={<Collection />} />
          <Route path="/collections/:handle/products/:slug" element={<ProductPage />} />
          <Route path="/products/:slug" element={<ProductPage />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/search" element={<Search />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order/:orderNumber" element={<OrderConfirmation />} />
          <Route path="/pages/about-us" element={<About />} />
          <Route path="/pages/contact-us" element={<Contact />} />
          <Route path="/pages/lookbook" element={<Lookbook />} />
          <Route path="/pages/size-guide" element={<SizeGuide />} />
          <Route path="/pages/returns" element={<Returns />} />
          <Route path="/pages/track-order" element={<TrackOrder />} />
          <Route path="/policies/:handle" element={<Policy />} />
          <Route path="/collections" element={<Navigate to="/collections/all" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <CartDrawer />
      <SearchDrawer />
    </>
  );
}
