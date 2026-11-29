import { CompletedOrderData, FragranceProduct } from '../types';
import { decodeDisplayText } from './checkout';

export const META_PIXEL_ID = '2887555714960216';
const TRACKED_PURCHASES_STORAGE_KEY = 'spiderverse_meta_tracked_purchases_v1';

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    _fbq?: (...args: any[]) => void;
  }
}

export interface PixelLineItem {
  product_id: string;
  product_name: string;
  quantity: number;
}

const getInitialRouteKey = (): string => {
  if (typeof window === 'undefined') return '/';
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  return `${pathname}${window.location.search}`;
};

// Base script in index.html fires the initial PageView on load, so seed with the initial URL to prevent double-firing.
let lastTrackedPageKey: string = getInitialRouteKey();
const trackedPurchaseOrdersMemory = new Set<string>();
const trackedPaymentInfoKeysMemory = new Set<string>();

function loadTrackedPurchases(): Set<string> {
  const result = new Set<string>(trackedPurchaseOrdersMemory);
  if (typeof window === 'undefined') return result;
  try {
    const raw = sessionStorage.getItem(TRACKED_PURCHASES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((orderNo) => {
          if (typeof orderNo === 'string' && orderNo) {
            result.add(orderNo);
          }
        });
      }
    }
  } catch {
    // Ignore storage read errors in private/restricted browsers
  }
  return result;
}

function markPurchaseTracked(orderNumber: string): void {
  trackedPurchaseOrdersMemory.add(orderNumber);
  if (typeof window === 'undefined') return;
  try {
    const existing = loadTrackedPurchases();
    existing.add(orderNumber);
    sessionStorage.setItem(
      TRACKED_PURCHASES_STORAGE_KEY,
      JSON.stringify(Array.from(existing).slice(-50))
    );
  } catch {
    // Ignore storage write errors
  }
}

function sendFbqTrack(
  eventName: string,
  params?: Record<string, any>,
  eventId?: string
): void {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') {
    return;
  }
  try {
    if (params && eventId) {
      window.fbq('track', eventName, params, { eventID: eventId });
    } else if (params) {
      window.fbq('track', eventName, params);
    } else if (eventId) {
      window.fbq('track', eventName, {}, { eventID: eventId });
    } else {
      window.fbq('track', eventName);
    }
  } catch {
    // Never let pixel failures disrupt ecommerce UI flows
  }
}

function buildContentSummary(items: PixelLineItem[]) {
  const uniqueIds: string[] = [];
  const uniqueNames: string[] = [];
  let numItems = 0;

  items.forEach((item) => {
    const id = String(item.product_id || '').trim();
    const name = decodeDisplayText(item.product_name);
    const qty = Math.max(1, Number(item.quantity || 1));
    if (id && !uniqueIds.includes(id)) {
      uniqueIds.push(id);
    }
    if (name && !uniqueNames.includes(name)) {
      uniqueNames.push(name);
    }
    numItems += qty;
  });

  return {
    content_ids: uniqueIds,
    content_type: 'product' as const,
    content_name: uniqueNames.join(', '),
    num_items: numItems,
  };
}

export function trackPageView(routeKey: string): void {
  const normalizedKey = routeKey || '/';
  if (normalizedKey === lastTrackedPageKey) {
    return;
  }
  lastTrackedPageKey = normalizedKey;
  sendFbqTrack('PageView');
}

export function trackViewContent(product: FragranceProduct): void {
  if (!product?.id) return;
  const authoritativePrice = Number(
    product.sizes?.[0]?.price ?? product.startingPrice ?? 0
  );

  sendFbqTrack('ViewContent', {
    content_ids: [String(product.id)],
    content_type: 'product',
    content_name: decodeDisplayText(product.name),
    value: Number.isFinite(authoritativePrice) ? authoritativePrice : 0,
    currency: 'BDT',
    num_items: 1,
  });
}

export function trackAddToCart(
  product: FragranceProduct,
  unitPrice: number,
  quantity: number
): void {
  if (!product?.id || quantity <= 0) return;
  const qty = Math.max(1, Number(quantity));
  const value = Number((Number(unitPrice || 0) * qty).toFixed(2));

  sendFbqTrack('AddToCart', {
    content_ids: [String(product.id)],
    content_type: 'product',
    content_name: decodeDisplayText(product.name),
    value: Number.isFinite(value) ? value : 0,
    currency: 'BDT',
    num_items: qty,
  });
}

export function trackInitiateCheckout(
  items: PixelLineItem[],
  authoritativeTotal: number
): void {
  if (!items || items.length === 0) return;
  const summary = buildContentSummary(items);
  const value = Number(Number(authoritativeTotal || 0).toFixed(2));

  sendFbqTrack('InitiateCheckout', {
    ...summary,
    value: Number.isFinite(value) ? value : 0,
    currency: 'BDT',
  });
}

export function trackAddPaymentInfo(
  items: PixelLineItem[],
  authoritativeTotal: number,
  submissionKey?: string
): void {
  if (!items || items.length === 0) return;
  if (submissionKey) {
    if (trackedPaymentInfoKeysMemory.has(submissionKey)) {
      return;
    }
    trackedPaymentInfoKeysMemory.add(submissionKey);
  }

  const summary = buildContentSummary(items);
  const value = Number(Number(authoritativeTotal || 0).toFixed(2));

  sendFbqTrack('AddPaymentInfo', {
    ...summary,
    value: Number.isFinite(value) ? value : 0,
    currency: 'BDT',
  });
}

export function trackPurchase(order: CompletedOrderData): void {
  const orderNumber = String(order?.order_number || '').trim();
  if (!orderNumber) return;

  const alreadyTracked = loadTrackedPurchases();
  if (alreadyTracked.has(orderNumber)) {
    return;
  }

  const orderItems: PixelLineItem[] = Array.isArray(order.items)
    ? order.items.map((item) => ({
        product_id: String(item.product_id || ''),
        product_name: item.product_name || '',
        quantity: Number(item.quantity || 1),
      }))
    : [];

  const summary = buildContentSummary(orderItems);
  const authoritativeTotal = Number(Number(order.total_amount || 0).toFixed(2));

  markPurchaseTracked(orderNumber);

  sendFbqTrack(
    'Purchase',
    {
      ...summary,
      value: Number.isFinite(authoritativeTotal) ? authoritativeTotal : 0,
      currency: 'BDT',
    },
    `purchase_${orderNumber}`
  );
}
