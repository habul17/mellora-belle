import { lazy, Suspense } from "react"
import { Routes, Route, useLocation } from "react-router-dom"
import Home from "./pages/Home"
import ProductList from "./pages/ProductList"
import ProductDetail from "./pages/ProductDetail"
import Login from "./pages/Login"
import ForgotPassword from "./pages/ForgotPassword"
import ResetPassword from "./pages/ResetPassword"
import Cart from "./pages/Cart"
import Checkout from "./pages/Checkout"
import Orders from "./pages/Orders"
import OrderDetail from "./pages/OrderDetail"
import Contact from "./pages/policies/Contact"
import Shipping from "./pages/policies/Shipping"
import Refunds from "./pages/policies/Refunds"
import Pricing from "./pages/policies/Pricing"
import Terms from "./pages/policies/Terms"
import Privacy from "./pages/policies/Privacy"
import NotFound from "./pages/NotFound"
import Header from "./components/Header"
import Footer from "./components/Footer"
import ScrollToTop from "./components/ScrollToTop"
import PageViewTracker from "./components/PageViewTracker"
import { ErrorBoundary } from "./components/ErrorBoundary"
import { CouponCard } from "./components/Coupons"
import { PageLoading } from "./components/ui"

// Only the owner opens these, so shoppers' phones don't download them.
const AdminStock = lazy(() => import("./pages/AdminStock"))
const AdminProducts = lazy(() => import("./pages/AdminProducts"))
const AdminReels = lazy(() => import("./pages/AdminReels"))
const AdminLogin = lazy(() => import("./pages/AdminLogin"))
const AdminOrders = lazy(() => import("./pages/AdminOrders"))
const AdminSecurity = lazy(() => import("./pages/AdminSecurity"))
const AdminOffers = lazy(() => import("./pages/AdminOffers"))

function App() {
  const { pathname } = useLocation()
  const onAdminPage = pathname.startsWith("/admin")

  return (
    <div className="flex min-h-svh flex-col">
      <a href="#content" className="sr-only z-50 rounded-box bg-ink px-4 py-3 text-ivory focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to the page</a>
      <ScrollToTop />
      <Header />
      {/* Every page's content. A page that crashes keeps the header and
          footer, and following any link starts afresh (the key). */}
      <main id="content" tabIndex={-1} className="flex-1 outline-none">
        <ErrorBoundary key={pathname}>
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<ProductList />} />
          <Route path="/products/:slug" element={<ProductDetail />} />
          <Route path="/admin" element={<AdminStock />} />
          <Route path="/admin/products" element={<AdminProducts />} />
          <Route path="/admin/offers" element={<AdminOffers />} />
          <Route path="/admin/reels" element={<AdminReels />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/:id" element={<OrderDetail />} />
          <Route path="/admin/orders" element={<AdminOrders />} />
          <Route path="/admin/security" element={<AdminSecurity />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/shipping" element={<Shipping />} />
          <Route path="/refunds" element={<Refunds />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>
      <ErrorBoundary quiet><CouponCard /></ErrorBoundary>
      {!onAdminPage && <Footer />}
      <PageViewTracker />
    </div>
  )
}

export default App
