/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { NewArrivals } from './components/NewArrivals';
import { CustomProductSections } from './components/CustomProductSections';
import { ReviewsSection } from './components/ReviewsSection';
import { Footer } from './components/Footer';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CollectionPage } from './components/CollectionPage';
import { ShoppingBagPage } from './components/ShoppingBagPage';
import { CheckoutPage } from './components/CheckoutPage';
import { OrderConfirmationPage } from './components/OrderConfirmationPage';
import { SearchModal } from './components/SearchModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { AdminLogin } from './admin/AdminLogin';
import { AdminLayout } from './admin/AdminLayout';
import {
  FragranceProduct,
  CartItem,
  CompletedOrderData,
} from './types';
import {
  fetchPublicProducts,
  fetchHomepageData,
  fetchStoreSettings,
  getErrorMessage,
} from './services/api';
import {
  decodeDeepStrings,
  decodeDisplayText,
  getItemMaxStock,
  matchesCartItem,
} from './utils/checkout';
import {
  trackAddToCart,
  trackPageView,
  trackPurchase,
} from './utils/metaPixel';

const CART_STORAGE_KEY = 'spiderverse_cart_v1';
const COUPON_STORAGE_KEY = 'spiderverse_coupon_v1';

type AppRoute = {
  path:
    | 'home'
    | 'product'
    | 'collection'
    | 'cart'
    | 'checkout'
    | 'order-confirmation'
    | 'admin';
  productSlugOrId?: string;
  collectionSlug?: string;
  orderNumber?: string;
};

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          item.product &&
          typeof item.product.id === 'string' &&
          typeof item.selectedSize === 'string' &&
          typeof item.price === 'number' &&
          typeof item.quantity === 'number' &&
          item.quantity > 0
      )
      .map((item) => decodeDeepStrings(item));
  } catch {
    return [];
  }
}

function loadInitialCoupon(): string {
  try {
    return localStorage.getItem(COUPON_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export default function App() {
  const [products, setProducts] = useState<FragranceProduct[]>([]);
  const [cart, setCart] = useState<CartItem[]>(loadInitialCart);
  const [appliedCoupon, setAppliedCoupon] = useState<string>(loadInitialCoupon);
  const [completedOrder, setCompletedOrder] = useState<CompletedOrderData | null>(null);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [route, setRoute] = useState<AppRoute>({ path: 'home' });

  const [viewMode, setViewMode] = useState<'storefront' | 'admin'>('storefront');
  const [adminUser, setAdminUser] = useState<any | null>(null);
  const [csrfToken, setCsrfToken] = useState<string>('');

  const [storeSettings, setStoreSettings] = useState<any>(null);
  const [homepageData, setHomepageData] = useState<any>(null);

  const isInitialLoad = React.useRef(true);
  const cartRef = React.useRef<CartItem[]>(cart);
  cartRef.current = cart;

  // Persist cart and applied coupon across refreshes (never persist delivery location)
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (appliedCoupon) {
        localStorage.setItem(COUPON_STORAGE_KEY, appliedCoupon);
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [appliedCoupon]);

  useEffect(() => {
    const syncRouteWithUrl = () => {
      const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
      const hash = window.location.hash;
      const searchParams = new URLSearchParams(window.location.search);

      if (hash === '#admin' || pathname.startsWith('/admin')) {
        setViewMode('admin');
        setRoute({ path: 'admin' });
        isInitialLoad.current = false;
        return;
      } else {
        setViewMode('storefront');
      }

      let nextRoute: AppRoute = { path: 'home' };

      const queryProd = searchParams.get('product');
      if (queryProd) {
        nextRoute = { path: 'product', productSlugOrId: queryProd };
      } else if (pathname === '/cart' || pathname === '/bag') {
        nextRoute = { path: 'cart' };
      } else if (pathname === '/checkout') {
        if (cartRef.current.length === 0) {
          window.history.replaceState({}, '', '/cart');
          nextRoute = { path: 'cart' };
        } else {
          nextRoute = { path: 'checkout' };
        }
      } else if (pathname.startsWith('/order-confirmation')) {
        const orderParam =
          searchParams.get('order') ||
          pathname.replace(/^\/order-confirmation\/?/, '').split('/')[0] ||
          undefined;
        nextRoute = { path: 'order-confirmation', orderNumber: orderParam };
      } else if (pathname.startsWith('/products/') || pathname.startsWith('/product/')) {
        const slugOrId = pathname.replace(/^\/(products|product)\//, '').split('/')[0];
        if (slugOrId) {
          nextRoute = { path: 'product', productSlugOrId: slugOrId };
        }
      } else if (pathname.startsWith('/collections/') || pathname.startsWith('/collection/')) {
        const colSlug = pathname.replace(/^\/(collections|collection)\//, '').split('/')[0];
        if (colSlug) {
          nextRoute = { path: 'collection', collectionSlug: colSlug };
        }
      }

      isInitialLoad.current = false;
      setRoute(nextRoute);
    };

    syncRouteWithUrl();
    window.addEventListener('popstate', syncRouteWithUrl);
    window.addEventListener('hashchange', syncRouteWithUrl);
    return () => {
      window.removeEventListener('popstate', syncRouteWithUrl);
      window.removeEventListener('hashchange', syncRouteWithUrl);
    };
  }, []);

  const prevViewModeRef = React.useRef<'storefront' | 'admin' | null>(null);

  useEffect(() => {
    const prevMode = prevViewModeRef.current;
    prevViewModeRef.current = viewMode;
    // Fetch on initial mount or when returning from admin to storefront
    if (prevMode === viewMode) return;
    if (viewMode === 'admin' && prevMode === 'storefront') return;

    const loadApiData = async () => {
      const [liveProducts, settings, hpData] = await Promise.all([
        fetchPublicProducts(),
        fetchStoreSettings(),
        fetchHomepageData(),
      ]);

      if (liveProducts && liveProducts.length > 0) {
        setProducts(liveProducts);
        // Sync persisted cart items with fresh product metadata (prices & stock)
        setCart((prevCart) =>
          prevCart.map((cartItem) => {
            const freshProduct = liveProducts.find((p) => p.id === cartItem.product.id);
            if (!freshProduct) return cartItem;
            const freshVariant = freshProduct.sizes?.find(
              (s) => s.size === cartItem.selectedSize
            );
            const updatedPrice = freshVariant ? freshVariant.price : cartItem.price;
            const maxStock = getItemMaxStock(freshProduct, cartItem.selectedSize);
            const clampedQty =
              maxStock !== null && cartItem.quantity > maxStock
                ? maxStock
                : cartItem.quantity;
            return {
              ...cartItem,
              product: freshProduct,
              price: updatedPrice,
              quantity: Math.max(1, clampedQty),
            };
          })
        );
      }
      if (settings) {
        setStoreSettings(settings);
      }
      if (hpData) {
        setHomepageData(hpData);
      }
    };
    loadApiData();
  }, [viewMode]);

  useEffect(() => {
    if (route.path === 'cart' || route.path === 'checkout') {
      fetchStoreSettings().then((settings) => {
        if (settings) {
          setStoreSettings(settings);
        }
      });
    }
  }, [route.path]);

  useEffect(() => {
    if (viewMode === 'admin' || route.path === 'admin') return;
    if (route.path === 'home') {
      document.title = 'SPIDER VERSE';
    }
    const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
    const routeKey = `${pathname}${window.location.search}`;
    trackPageView(routeKey);
  }, [route, viewMode]);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await fetch('/api/auth.php?action=me');
        const data = await res.json();
        if (data.success && data.data) {
          setAdminUser(data.data.user);
          setCsrfToken(data.data.csrf_token);
        }
      } catch {
        // Unauthenticated
      }
    };
    checkSession();
  }, []);

  const navigateToProduct = useCallback((productOrSlug: FragranceProduct | string) => {
    const slugOrId =
      typeof productOrSlug === 'string'
        ? productOrSlug
        : productOrSlug.slug || productOrSlug.id;
    const targetUrl = `/products/${slugOrId}`;
    if (window.location.pathname !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setRoute({ path: 'product', productSlugOrId: slugOrId });
    window.scrollTo(0, 0);
  }, []);

  const navigateToCollection = useCallback((slug: string) => {
    const targetUrl = `/collections/${slug}`;
    if (window.location.pathname !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setRoute({ path: 'collection', collectionSlug: slug });
    window.scrollTo(0, 0);
  }, []);

  const navigateToHome = useCallback(() => {
    if (window.location.pathname !== '/' || window.location.hash === '#admin') {
      window.history.pushState({}, '', '/');
    }
    setViewMode('storefront');
    setRoute({ path: 'home' });
    window.scrollTo(0, 0);
  }, []);

  const navigateToCart = useCallback(() => {
    if (window.location.pathname !== '/cart') {
      window.history.pushState({}, '', '/cart');
    }
    setRoute({ path: 'cart' });
    window.scrollTo(0, 0);
  }, []);

  const navigateToCheckout = useCallback(() => {
    if (cartRef.current.length === 0) {
      if (window.location.pathname !== '/cart') {
        window.history.replaceState({}, '', '/cart');
      }
      setRoute({ path: 'cart' });
      window.scrollTo(0, 0);
      return;
    }
    if (window.location.pathname !== '/checkout') {
      window.history.pushState({}, '', '/checkout');
    }
    setRoute({ path: 'checkout' });
    window.scrollTo(0, 0);
  }, []);

  const navigateToOrderConfirmation = useCallback((order: CompletedOrderData) => {
    setCompletedOrder(order);
    const targetUrl = `/order-confirmation?order=${encodeURIComponent(order.order_number)}`;
    window.history.pushState({}, '', targetUrl);
    setRoute({ path: 'order-confirmation', orderNumber: order.order_number });
    window.scrollTo(0, 0);
  }, []);

  const showToast = (msg: any) => {
    const raw = typeof msg === 'string' ? msg : getErrorMessage(msg, 'Notification');
    setToastMessage(decodeDisplayText(raw));
    setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  const handleAddToCart = (
    product: FragranceProduct,
    size: string,
    price: number,
    qty = 1,
    options?: { selectedColor?: string; chosenSize?: string }
  ) => {
    const selectedColor =
      options?.selectedColor ??
      (product.colorOptions || product.color_options || [])[0]?.name;
    const chosenSize =
      options?.chosenSize ??
      (product.sizeOptions || product.size_options || [])[0];

    const maxStock = getItemMaxStock(product, size);
    const existingBefore = cartRef.current.find((item) =>
      matchesCartItem(item, product.id, size, selectedColor, chosenSize)
    );
    const currentQtyBefore = existingBefore ? existingBefore.quantity : 0;
    const allowedTotal =
      maxStock !== null ? Math.min(maxStock, currentQtyBefore + qty) : currentQtyBefore + qty;
    const actualAddedQty = Math.max(0, allowedTotal - currentQtyBefore);

    let reachedCap = false;

    setCart((prev) => {
      const existingIdx = prev.findIndex((item) =>
        matchesCartItem(item, product.id, size, selectedColor, chosenSize)
      );
      if (existingIdx > -1) {
        const next = [...prev];
        const currentQty = next[existingIdx].quantity;
        const desiredQty = currentQty + qty;
        if (maxStock !== null && desiredQty > maxStock) {
          reachedCap = true;
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: maxStock,
          };
        } else {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: desiredQty,
          };
        }
        return next;
      }

      const initialQty =
        maxStock !== null && qty > maxStock
          ? ((reachedCap = true), maxStock)
          : qty;

      return [
        ...prev,
        {
          product,
          selectedSize: size,
          ...(selectedColor ? { selectedColor } : {}),
          ...(chosenSize ? { chosenSize } : {}),
          price,
          quantity: Math.max(1, initialQty),
        },
      ];
    });

    if (actualAddedQty > 0) {
      trackAddToCart(product, price, actualAddedQty);
    }

    if (reachedCap && maxStock !== null) {
      showToast(`Maximum available stock (${maxStock}) reached for ${decodeDisplayText(product.name)}`);
    } else {
      const showSizeLabel =
        size && (size.toLowerCase() !== 'standard' || (!selectedColor && !chosenSize));
      const detailParts = [
        showSizeLabel ? decodeDisplayText(size) : '',
        selectedColor ? decodeDisplayText(selectedColor) : '',
        chosenSize ? `Size ${decodeDisplayText(chosenSize)}` : '',
      ].filter(Boolean);
      showToast(
        `Added ${detailParts.length > 0 ? `${detailParts.join(' · ')} ` : ''}${decodeDisplayText(product.brand)} — ${decodeDisplayText(product.name)} to bag`
      );
    }
  };

  const handleBuyNow = (
    product: FragranceProduct,
    size: string,
    price: number,
    qty = 1,
    options?: { selectedColor?: string; chosenSize?: string }
  ) => {
    const selectedColor =
      options?.selectedColor ??
      (product.colorOptions || product.color_options || [])[0]?.name;
    const chosenSize =
      options?.chosenSize ??
      (product.sizeOptions || product.size_options || [])[0];

    const maxStock = getItemMaxStock(product, size);
    const nextQty = maxStock !== null ? Math.min(maxStock, qty) : qty;

    const existingIdx = cartRef.current.findIndex((item) =>
      matchesCartItem(item, product.id, size, selectedColor, chosenSize)
    );
    const currentQtyBefore =
      existingIdx > -1 ? cartRef.current[existingIdx].quantity : 0;
    const targetTotalQty =
      maxStock !== null
        ? Math.min(maxStock, currentQtyBefore + nextQty)
        : currentQtyBefore + nextQty;
    const actualAddedQty = Math.max(0, targetTotalQty - currentQtyBefore);

    let updatedCart: CartItem[];
    if (existingIdx > -1) {
      updatedCart = [...cartRef.current];
      updatedCart[existingIdx] = {
        ...updatedCart[existingIdx],
        quantity: targetTotalQty,
      };
    } else {
      updatedCart = [
        ...cartRef.current,
        {
          product,
          selectedSize: size,
          ...(selectedColor ? { selectedColor } : {}),
          ...(chosenSize ? { chosenSize } : {}),
          price,
          quantity: Math.max(1, nextQty),
        },
      ];
    }

    if (actualAddedQty > 0) {
      trackAddToCart(product, price, actualAddedQty);
    }

    cartRef.current = updatedCart;
    setCart(updatedCart);
    navigateToCheckout();
  };

  const handleUpdateQty = (
    productId: string,
    size: string,
    delta: number,
    selectedColor?: string,
    chosenSize?: string
  ) => {
    let hitCap: number | null = null;
    setCart((prev) =>
      prev
        .map((item) => {
          if (matchesCartItem(item, productId, size, selectedColor, chosenSize)) {
            const maxStock = getItemMaxStock(item.product, size);
            let nextQty = item.quantity + delta;
            if (delta > 0 && maxStock !== null && nextQty > maxStock) {
              nextQty = maxStock;
              hitCap = maxStock;
            }
            return nextQty > 0 ? { ...item, quantity: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
    if (hitCap !== null) {
      showToast(`Maximum available stock (${hitCap}) reached`);
    }
  };

  const handleRemoveFromCart = (
    productId: string,
    size: string,
    selectedColor?: string,
    chosenSize?: string
  ) => {
    setCart((prev) =>
      prev.filter((item) => !matchesCartItem(item, productId, size, selectedColor, chosenSize))
    );
    showToast('Item removed from bag');
  };

  const handleOrderSuccess = (order: CompletedOrderData) => {
    // Only clear cart, track Purchase, and navigate AFTER backend confirms order creation
    trackPurchase(order);
    setCart([]);
    cartRef.current = [];
    setAppliedCoupon('');
    navigateToOrderConfirmation(order);
  };

  const handleExploreClick = () => {
    if (route.path !== 'home') {
      navigateToHome();
      setTimeout(() => {
        document.getElementById('new-arrivals')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      document.getElementById('new-arrivals')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleAdminLogout = async () => {
    try {
      await fetch('/api/auth.php?action=logout');
    } catch {
      // ignore
    }
    setAdminUser(null);
    setCsrfToken('');
    setViewMode('storefront');
    navigateToHome();
    showToast('Logged out from Admin CMS');
  };

  const totalCartCount = cart.reduce((total, item) => total + item.quantity, 0);

  const currentProduct =
    route.path === 'product' && route.productSlugOrId
      ? products.find(
          (p) => p.slug === route.productSlugOrId || p.id === route.productSlugOrId
        ) || null
      : null;

  if (viewMode === 'admin') {
    if (!adminUser) {
      return (
        <AdminLogin
          onLoginSuccess={(user, token) => {
            setAdminUser(user);
            setCsrfToken(token);
          }}
        />
      );
    }
    return (
      <AdminLayout
        user={adminUser}
        csrfToken={csrfToken}
        onLogout={handleAdminLogout}
        onSwitchToStorefront={() => {
          setViewMode('storefront');
          navigateToHome();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F4F2EE] font-sans flex flex-col selection:bg-[#E10600] selection:text-white relative">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-32 md:bottom-24 right-4 md:right-6 z-50 bg-[#08090B] text-white border border-[#E10600] px-4 py-3 shadow-2xl text-xs font-mono tracking-wide flex items-center gap-2.5 animate-fade-in">
          <span className="w-2 h-[2px] bg-[#E10600] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <Header
        cartCount={totalCartCount}
        onOpenCart={navigateToCart}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenWishlist={() => showToast('Wishlist updated')}
        onNavigateHome={navigateToHome}
        onNavigateToCollection={navigateToCollection}
        storeSettings={storeSettings}
      />

      <main className="flex-1">
        {route.path === 'cart' ? (
          <ShoppingBagPage
            items={cart}
            appliedCoupon={appliedCoupon}
            onChangeCoupon={setAppliedCoupon}
            storeSettings={storeSettings}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveFromCart}
            onNavigateHome={navigateToHome}
            onNavigateShop={() => navigateToCollection('all')}
            onNavigateToProduct={navigateToProduct}
            onProceedToCheckout={navigateToCheckout}
          />
        ) : route.path === 'checkout' ? (
          <CheckoutPage
            items={cart}
            appliedCoupon={appliedCoupon}
            onChangeCoupon={setAppliedCoupon}
            storeSettings={storeSettings}
            onNavigateHome={navigateToHome}
            onNavigateToBag={navigateToCart}
            onOrderSuccess={handleOrderSuccess}
          />
        ) : route.path === 'order-confirmation' ? (
          <OrderConfirmationPage
            orderNumber={route.orderNumber}
            initialOrder={completedOrder}
            storeSettings={storeSettings}
            onNavigateHome={navigateToHome}
            onNavigateShop={() => navigateToCollection('all')}
          />
        ) : route.path === 'collection' && route.collectionSlug ? (
          <CollectionPage
            collectionSlug={route.collectionSlug}
            allProducts={products}
            onNavigateHome={navigateToHome}
            onNavigateToCollection={navigateToCollection}
            onNavigateToProduct={navigateToProduct}
            onAddToCart={(p, size, price, qty) => handleAddToCart(p, size, price, qty)}
            showToast={showToast}
          />
        ) : route.path === 'product' ? (
          <ProductDetailPage
            product={currentProduct}
            allProducts={products}
            storeSettings={storeSettings}
            onNavigateHome={navigateToHome}
            onNavigateToProduct={navigateToProduct}
            onAddToCart={handleAddToCart}
            onBuyNow={handleBuyNow}
            showToast={showToast}
          />
        ) : (
          <>
            <Hero
              products={products}
              onSelectProduct={(p) => navigateToProduct(p)}
              onExploreClick={handleExploreClick}
              onOrderProduct={() => {
                if (products.length > 0) navigateToProduct(products[0]);
              }}
              onNavigateToCollection={navigateToCollection}
              heroData={homepageData?.sections?.hero?.content}
              seasonsData={homepageData?.sections?.seasons_gallery?.content}
            />

            <NewArrivals
              products={products}
              homepageData={homepageData}
              onSelectProduct={(p) => navigateToProduct(p)}
              onAddToCart={(p, size, price) => handleAddToCart(p, size, price, 1)}
              onNavigateToCollection={navigateToCollection}
            />

            <CustomProductSections
              homepageData={homepageData}
              allProducts={products}
              onSelectProduct={(p) => navigateToProduct(p)}
              onAddToCart={(p, size, price) => handleAddToCart(p, size, price, 1)}
              onNavigateToCollection={navigateToCollection}
            />

            <ReviewsSection reviews={homepageData?.reviews} />
          </>
        )}
      </main>

      <Footer storeSettings={storeSettings} />

      <WhatsAppFloat storeSettings={storeSettings} hidden={isSearchOpen} />

      <MobileBottomNav
        activeTab={
          isSearchOpen
            ? 'search'
            : route.path === 'cart' ||
              route.path === 'checkout' ||
              route.path === 'order-confirmation'
            ? 'bag'
            : route.path === 'collection'
            ? 'shop'
            : 'home'
        }
        cartCount={totalCartCount}
        onNavigateHome={navigateToHome}
        onNavigateShop={() => navigateToCollection('all')}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenCart={navigateToCart}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        products={products}
        onSelectProduct={(p) => navigateToProduct(p)}
      />
    </div>
  );
}
