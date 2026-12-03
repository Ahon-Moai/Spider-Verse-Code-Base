import { CartItem, FragranceProduct } from '../types';

export type DeliveryZone = 'outside_dhaka' | 'inside_dhaka';

export function matchesCartItem(
  item: Pick<CartItem, 'product' | 'selectedSize' | 'selectedColor' | 'chosenSize'>,
  productId: string,
  size: string,
  selectedColor?: string,
  chosenSize?: string
): boolean {
  return (
    item.product.id === productId &&
    item.selectedSize === size &&
    (item.selectedColor || '') === (selectedColor || '') &&
    (item.chosenSize || '') === (chosenSize || '')
  );
}

export function getItemMaxStock(
  product: FragranceProduct,
  selectedSize: string
): number | null {
  const matchedVariant = product.sizes?.find((s) => s.size === selectedSize);
  if (matchedVariant && typeof matchedVariant.stock_qty === 'number' && matchedVariant.stock_qty > 0) {
    return matchedVariant.stock_qty;
  }
  if (typeof product.inventoryQty === 'number' && product.inventoryQty > 0) {
    return product.inventoryQty;
  }
  return null;
}

export function getShippingConfig(storeSettings?: any) {
  const parseNum = (val: any, fallback: number) => {
    const str = val === null || val === undefined ? '' : String(val).trim();
    if (str === '') return fallback;
    const n = Number(str);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  let freeThreshold = 3000;
  if (
    storeSettings &&
    Object.prototype.hasOwnProperty.call(storeSettings, 'free_shipping_threshold')
  ) {
    const raw = storeSettings.free_shipping_threshold;
    const str = raw === null || raw === undefined ? '' : String(raw).trim();
    if (str === '') {
      freeThreshold = 0;
    } else {
      const parsed = Number(str);
      freeThreshold = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
  }

  return {
    feeInside: parseNum(storeSettings?.shipping_fee_dhaka, 70),
    feeOutside: parseNum(storeSettings?.shipping_fee_outside_dhaka, 130),
    freeThreshold,
    currencySymbol: storeSettings?.currency_symbol || '৳',
  };
}

export function formatZoneLabel(zone?: string): string {
  const normalized = (zone || '').toLowerCase().trim();
  if (normalized === 'inside_dhaka' || normalized === 'inside_chittagong') {
    return 'Inside Chittagong';
  }
  return 'Outside Chittagong';
}

export function formatPaymentLabel(
  method?: string,
  advanceAmount?: number,
  currencySymbol: string = '৳'
): string {
  const normalized = (method || '').toLowerCase().trim();
  if (normalized === 'cod' || (advanceAmount !== undefined && advanceAmount <= 0)) {
    return 'Cash on Delivery';
  }
  const advLabel =
    advanceAmount !== undefined && advanceAmount > 0
      ? `${currencySymbol}${advanceAmount.toLocaleString()} Delivery Advance`
      : 'Delivery Advance';
  if (normalized === 'bkash') return `bKash (${advLabel} + Remaining COD)`;
  if (normalized === 'nagad') return `Nagad (${advLabel} + Remaining COD)`;
  if (normalized === 'bank_transfer' || normalized === 'bank') {
    return `City Bank Transfer (${advLabel} + Remaining COD)`;
  }
  return `${advLabel} + Cash on Delivery`;
}

export function decodeDisplayText(value?: string | null): string {
  if (!value) return '';
  let text = String(value);
  if (text.startsWith('data:')) return text;

  for (let i = 0; i < 4; i += 1) {
    const next = text
      .replace(/%26amp;/gi, '&')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = Number(dec);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
      });
    if (next === text) break;
    text = next;
  }
  return text.replace(/\u00a0/g, ' ').trim();
}

export function decodeDeepStrings<T>(input: T): T {
  if (typeof input === 'string') {
    if (input.startsWith('data:')) return input;
    return decodeDisplayText(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => decodeDeepStrings(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      out[k] = decodeDeepStrings(v);
    }
    return out as T;
  }
  return input;
}

