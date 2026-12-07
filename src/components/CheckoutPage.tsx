import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Loader2,
  ShieldCheck,
  ShoppingBag,
  Tag,
  X,
} from 'lucide-react';
import {
  CartItem,
  CompletedOrderData,
  OrderPaymentType,
  OrderQuoteResponse,
} from '../types';
import {
  fetchOrderQuote,
  getErrorMessage,
  submitOrder,
} from '../services/api';
import {
  decodeDisplayText,
  DeliveryZone,
  formatZoneLabel,
  getShippingConfig,
} from '../utils/checkout';
import {
  BOOKING_ADVANCE_PERCENTAGE,
  computeAdvanceSplit,
  computeBookingAdvanceSplit,
  computeFullPaymentSplit,
  generateIdempotencyKey,
  isProductBookable,
  isValidBangladeshMobile,
} from '../utils/advancePayment';
import {
  AdvancePaymentModal,
  AdvancePaymentSubmissionPayload,
} from './AdvancePaymentModal';
import {
  PixelLineItem,
  trackAddPaymentInfo,
  trackInitiateCheckout,
} from '../utils/metaPixel';

interface CheckoutPageProps {
  items: CartItem[];
  appliedCoupon: string;
  onChangeCoupon: (code: string) => void;
  storeSettings?: any;
  onNavigateHome: () => void;
  onNavigateToBag: () => void;
  onOrderSuccess: (order: CompletedOrderData) => void;
}

interface FieldErrors {
  customerName?: string;
  customerPhone?: string;
  streetAddress?: string;
}

const DEFAULT_CHECKOUT_NOTE =
  'Please make sure your Phone / WhatsApp number is active so our team can contact you for order verification and delivery.';

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  items,
  appliedCoupon,
  onChangeCoupon,
  storeSettings,
  onNavigateHome,
  onNavigateToBag,
  onOrderSuccess,
}) => {
  const { feeInside, feeOutside, freeThreshold, currencySymbol } =
    getShippingConfig(storeSettings);

  // ALWAYS defaults to Outside Chittagong on every checkout visit (never persisted)
  const [cityZone, setCityZone] = useState<DeliveryZone>('outside_dhaka');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');

  const [couponInput, setCouponInput] = useState(appliedCoupon);
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  const [quote, setQuote] = useState<OrderQuoteResponse | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [checkingQuote, setCheckingQuote] = useState(false);

  // Payment options: COD (standard only), 30% Advance (pre-order only), 100% Full Payment (all products)
  const hasBookableItems = items.some((it) => isProductBookable(it.product));
  const [paymentMode, setPaymentMode] = useState<OrderPaymentType>(() =>
    hasBookableItems ? 'booking' : 'standard'
  );

  // Step 2: Advance payment modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentSubmitError, setPaymentSubmitError] = useState<string | null>(null);
  const submittingLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const hasTrackedCheckoutRef = useRef(false);

  useEffect(() => {
    setPaymentMode((prev) => {
      if (hasBookableItems && prev === 'standard') return 'booking';
      if (!hasBookableItems && prev === 'booking') return 'standard';
      return prev;
    });
  }, [hasBookableItems]);

  useEffect(() => {
    document.title = 'Checkout — SPIDER VERSE';
    // Guarantee default selection is Outside Chittagong on checkout mount
    setCityZone('outside_dhaka');
  }, []);

  // Redirect empty cart back to /cart
  useEffect(() => {
    if (items.length === 0) {
      onNavigateToBag();
    }
  }, [items.length, onNavigateToBag]);

  // Recalculate server-side totals whenever cart, delivery location, or coupon changes
  useEffect(() => {
    let active = true;
    if (items.length === 0) return;

    fetchOrderQuote({
      order_type: paymentMode,
      city_zone: cityZone,
      coupon_code: appliedCoupon || undefined,
      items: items.map((it) => ({
        product_id: it.product.id,
        selected_size: it.selectedSize,
        selected_color: it.selectedColor || undefined,
        chosen_size: it.chosenSize || undefined,
        quantity: it.quantity,
      })),
    }).then((res) => {
      if (!active || !res) return;
      setQuote(res);
      if (!hasTrackedCheckoutRef.current && Array.isArray(res.items) && res.items.length > 0) {
        hasTrackedCheckoutRef.current = true;
        trackInitiateCheckout(
          res.items.map((qi) => ({
            product_id: qi.product_id,
            product_name: qi.product_name,
            quantity: qi.quantity,
          })),
          Number(res.total_amount)
        );
      }
      if (appliedCoupon && res.coupon_error) {
        setCouponFeedback({ type: 'error', message: res.coupon_error });
      } else if (appliedCoupon && res.coupon_applied) {
        setCouponFeedback({
          type: 'success',
          message: `Coupon ${res.coupon_code} applied (-${currencySymbol} ${res.discount.toLocaleString()})`,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [items, paymentMode, cityZone, appliedCoupon, currencySymbol]);

  if (items.length === 0) {
    return null;
  }

  const localSubtotal = items.reduce(
    (sum, it) => sum + it.price * it.quantity,
    0
  );
  const subtotal = quote ? quote.subtotal : localSubtotal;
  const effectiveThreshold = quote?.free_shipping_threshold ?? freeThreshold;
  const effectiveFeeInside = quote?.shipping_fee_dhaka ?? feeInside;
  const effectiveFeeOutside = quote?.shipping_fee_outside_dhaka ?? feeOutside;

  // Immediate delivery charge calculation for instant feedback when switching locations
  const deliveryFee =
    effectiveThreshold > 0 && subtotal >= effectiveThreshold
      ? 0
      : cityZone === 'outside_dhaka'
      ? effectiveFeeOutside
      : effectiveFeeInside;

  const discount = quote ? quote.discount : 0;
  const totalPayable = Math.max(0, subtotal - discount) + deliveryFee;
  const bookingSplit = computeBookingAdvanceSplit(totalPayable, BOOKING_ADVANCE_PERCENTAGE);
  const fullPaymentSplit = computeFullPaymentSplit(totalPayable);
  const deliveryAdvanceSplit = computeAdvanceSplit(totalPayable, deliveryFee);
  const advanceAmount =
    paymentMode === 'full_payment'
      ? fullPaymentSplit.advanceAmount
      : paymentMode === 'booking'
      ? bookingSplit.advanceAmount
      : deliveryAdvanceSplit.advanceAmount;
  const remainingCodAmount =
    paymentMode === 'full_payment'
      ? fullPaymentSplit.remainingCodAmount
      : paymentMode === 'booking'
      ? bookingSplit.remainingCodAmount
      : deliveryAdvanceSplit.remainingCodAmount;
  const totalUnits = items.reduce((sum, it) => sum + it.quantity, 0);

  const handleApplyCoupon = async () => {
    const cleaned = couponInput.trim().toUpperCase();
    if (!cleaned) {
      setCouponFeedback({
        type: 'error',
        message: 'Please enter a coupon code.',
      });
      return;
    }

    setApplyingCoupon(true);
    setCouponFeedback(null);
    try {
      const res = await fetchOrderQuote({
        order_type: paymentMode,
        city_zone: cityZone,
        coupon_code: cleaned,
        items: items.map((it) => ({
          product_id: it.product.id,
          selected_size: it.selectedSize,
          selected_color: it.selectedColor || undefined,
          chosen_size: it.chosenSize || undefined,
          quantity: it.quantity,
        })),
      });

      if (!res) {
        setCouponFeedback({
          type: 'error',
          message: 'Could not verify coupon right now.',
        });
        return;
      }

      setQuote(res);
      if (res.coupon_applied && res.coupon_code) {
        onChangeCoupon(res.coupon_code);
        setCouponFeedback({
          type: 'success',
          message: `Coupon ${res.coupon_code} applied (-${currencySymbol} ${res.discount.toLocaleString()})`,
        });
      } else {
        onChangeCoupon('');
        setCouponFeedback({
          type: 'error',
          message: res.coupon_error || 'Coupon code is not valid for this order.',
        });
      }
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    onChangeCoupon('');
    setCouponInput('');
    setCouponFeedback(null);
  };

  const validateForm = (): FieldErrors => {
    const errors: FieldErrors = {};

    if (!customerName.trim() || customerName.trim().length < 2) {
      errors.customerName = 'Please enter your full name.';
    }

    if (!customerPhone.trim() || !isValidBangladeshMobile(customerPhone)) {
      errors.customerPhone = 'Please enter a valid 11-digit Bangladeshi phone / WhatsApp number (e.g. 01700000000).';
    }

    if (!streetAddress.trim() || streetAddress.trim().length < 5) {
      errors.streetAddress = 'Please enter your complete delivery address.';
    }

    return errors;
  };

  // Step 1 submit -> validate details, check live stock, and either open Advance Payment modal or submit COD when advance is 0
  const triggerPaymentFlow = async (modeOverride?: OrderPaymentType) => {
    if (checkingQuote || paymentSubmitting || submittingLockRef.current) return;

    const activeMode = modeOverride ?? paymentMode;
    setSubmitError(null);
    setPaymentSubmitError(null);
    const errors = validateForm();
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      const firstErrorField = Object.keys(errors)[0];
      document
        .getElementById(`field-${firstErrorField}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (cityZone !== 'outside_dhaka' && cityZone !== 'inside_dhaka') {
      setSubmitError('Please select a valid delivery location.');
      return;
    }

    setCheckingQuote(true);
    try {
      const cartPayloadItems = items.map((it) => ({
        product_id: it.product.id,
        selected_size: it.selectedSize,
        selected_color: it.selectedColor || undefined,
        chosen_size: it.chosenSize || undefined,
        quantity: it.quantity,
      }));

      const latestQuote = await fetchOrderQuote({
        order_type: activeMode,
        city_zone: cityZone,
        coupon_code: appliedCoupon || undefined,
        items: cartPayloadItems,
      });

      if (latestQuote) {
        setQuote(latestQuote);
        if (latestQuote.stock_issues && latestQuote.stock_issues.length > 0) {
          const issue = latestQuote.stock_issues[0];
          setSubmitError(
            `Only ${issue.available_stock} unit(s) available for ${issue.product_name} (${issue.selected_size}). Please update your bag quantity before proceeding.`
          );
          return;
        }
      }

      const fallbackAdvance =
        activeMode === 'full_payment'
          ? fullPaymentSplit.advanceAmount
          : activeMode === 'booking'
          ? bookingSplit.advanceAmount
          : deliveryAdvanceSplit.advanceAmount;

      const effectiveAdvance = latestQuote
        ? Math.max(0, Number(latestQuote.advance_amount ?? latestQuote.delivery_fee ?? 0))
        : fallbackAdvance;

      if (activeMode === 'booking' || activeMode === 'full_payment' || effectiveAdvance > 0) {
        setIsPaymentModalOpen(true);
        return;
      }

      // Zero advance required (e.g. standard order meeting free shipping threshold or zero delivery fee) -> direct COD
      submittingLockRef.current = true;
      setPaymentSubmitting(true);
      try {
        const formattedAddress = deliveryInstructions.trim()
          ? `${streetAddress.trim()} (Note: ${deliveryInstructions.trim()})`
          : streetAddress.trim();

        const pixelItems: PixelLineItem[] =
          latestQuote && Array.isArray(latestQuote.items) && latestQuote.items.length > 0
            ? latestQuote.items.map((qi) => ({
                product_id: qi.product_id,
                product_name: qi.product_name,
                quantity: qi.quantity,
              }))
            : items.map((it) => ({
                product_id: it.product.id,
                product_name: it.product.name,
                quantity: it.quantity,
              }));
        const codAuthoritativeTotal = latestQuote
          ? Number(latestQuote.total_amount)
          : totalPayable;
        trackAddPaymentInfo(pixelItems, codAuthoritativeTotal, idempotencyKeyRef.current);

        const result = await submitOrder({
          order_type: 'standard',
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          shipping_address: formattedAddress,
          city_zone: cityZone,
          payment_method: 'cod',
          idempotency_key: idempotencyKeyRef.current,
          coupon_code:
            latestQuote && appliedCoupon && !latestQuote.coupon_applied
              ? undefined
              : appliedCoupon || undefined,
          items: cartPayloadItems,
        });

        if (result.success && result.data) {
          onOrderSuccess(result.data as CompletedOrderData);
        } else {
          if (result?.status === 400 || result?.status === 409) {
            idempotencyKeyRef.current = generateIdempotencyKey();
          }
          setSubmitError(
            getErrorMessage(
              result?.error || result,
              'Could not submit order. Please try again.'
            )
          );
        }
      } finally {
        setPaymentSubmitting(false);
        submittingLockRef.current = false;
      }
    } catch {
      const catchFallbackAdvance =
        activeMode === 'full_payment'
          ? fullPaymentSplit.advanceAmount
          : activeMode === 'booking'
          ? bookingSplit.advanceAmount
          : deliveryAdvanceSplit.advanceAmount;

      if (activeMode === 'booking' || activeMode === 'full_payment' || catchFallbackAdvance > 0) {
        // Allow opening payment step even if quote endpoint is temporarily slow; final server submit validates all totals
        setIsPaymentModalOpen(true);
      } else {
        setSubmitError('Connection error while submitting order. Please try again.');
      }
    } finally {
      setCheckingQuote(false);
    }
  };

  const handleProceedToPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerPaymentFlow();
  };

  // Step 2 submit -> submit order with advance payment details (Pending Verification)
  const handleSubmitAdvancePayment = async (payload: AdvancePaymentSubmissionPayload) => {
    if (submittingLockRef.current || paymentSubmitting) return;

    submittingLockRef.current = true;
    setPaymentSubmitting(true);
    setPaymentSubmitError(null);

    try {
      const cartPayloadItems = items.map((it) => ({
        product_id: it.product.id,
        selected_size: it.selectedSize,
        selected_color: it.selectedColor || undefined,
        chosen_size: it.chosenSize || undefined,
        quantity: it.quantity,
      }));

      const latestQuote = await fetchOrderQuote({
        order_type: paymentMode,
        city_zone: cityZone,
        coupon_code: appliedCoupon || undefined,
        items: cartPayloadItems,
      });

      if (latestQuote) {
        setQuote(latestQuote);
        if (latestQuote.stock_issues && latestQuote.stock_issues.length > 0) {
          const issue = latestQuote.stock_issues[0];
          setPaymentSubmitError(
            `Only ${issue.available_stock} unit(s) available for ${issue.product_name} (${issue.selected_size}). Please go back and update your bag.`
          );
          return;
        }
      }

      const authoritativeTotal = latestQuote ? Number(latestQuote.total_amount) : totalPayable;
      const authoritativeAdvance = latestQuote
        ? Number(latestQuote.advance_amount)
        : advanceAmount;

      const pixelItems: PixelLineItem[] =
        latestQuote && Array.isArray(latestQuote.items) && latestQuote.items.length > 0
          ? latestQuote.items.map((qi) => ({
              product_id: qi.product_id,
              product_name: qi.product_name,
              quantity: qi.quantity,
            }))
          : items.map((it) => ({
              product_id: it.product.id,
              product_name: it.product.name,
              quantity: it.quantity,
            }));
      trackAddPaymentInfo(pixelItems, authoritativeTotal, idempotencyKeyRef.current);

      const formattedAddress = deliveryInstructions.trim()
        ? `${streetAddress.trim()} (Note: ${deliveryInstructions.trim()})`
        : streetAddress.trim();

      const result = await submitOrder({
        order_type: paymentMode,
        ...(paymentMode === 'booking'
          ? {
              advance_percentage: BOOKING_ADVANCE_PERCENTAGE,
              advance_amount: authoritativeAdvance,
              total_amount: authoritativeTotal,
            }
          : paymentMode === 'full_payment'
          ? {
              advance_percentage: 100,
              advance_amount: authoritativeAdvance,
              total_amount: authoritativeTotal,
            }
          : {}),
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        shipping_address: formattedAddress,
        city_zone: cityZone,
        payment_method: payload.paymentMethod,
        sender_number: payload.senderNumber || undefined,
        transaction_id: payload.transactionId,
        payment_note: payload.paymentNote || undefined,
        idempotency_key: idempotencyKeyRef.current,
        coupon_code:
          latestQuote && appliedCoupon && !latestQuote.coupon_applied
            ? undefined
            : appliedCoupon || undefined,
        items: cartPayloadItems,
      });

      if (result.success && result.data) {
        setIsPaymentModalOpen(false);
        idempotencyKeyRef.current = generateIdempotencyKey();
        onOrderSuccess(result.data as CompletedOrderData);
      } else {
        if (result?.status === 400 || result?.status === 409) {
          // Rotate idempotency key so customer can submit corrected TrxID
          idempotencyKeyRef.current = generateIdempotencyKey();
        }
        setPaymentSubmitError(
          getErrorMessage(
            result?.error || result,
            'Could not submit order. Please check your payment details and try again.'
          )
        );
      }
    } catch {
      setPaymentSubmitError(
        'Connection error while submitting order. Your details are saved — please try again.'
      );
    } finally {
      setPaymentSubmitting(false);
      submittingLockRef.current = false;
    }
  };

  const inputBaseCls =
    'w-full bg-[#F4F2EE] border px-3.5 py-2.5 text-sm text-[#08090B] placeholder:text-zinc-400 focus:outline-none transition-colors';

  const selectedLocationLabel = formatZoneLabel(cityZone);
  const hasCustomCheckoutNote =
    storeSettings &&
    Object.prototype.hasOwnProperty.call(storeSettings, 'checkout_note');
  const checkoutNoteText = (
    hasCustomCheckoutNote ? String(storeSettings.checkout_note ?? '') : DEFAULT_CHECKOUT_NOTE
  ).trim();

  return (
    <div className="bg-[#F4F2EE] text-[#08090B] min-h-screen selection:bg-[#E10600] selection:text-white">
      {/* Dark Breadcrumb Bar */}
      <div className="bg-[#08090B] text-[#C4C9D4] border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between text-[11px] font-mono">
          <div className="flex items-center gap-2 truncate">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hover:text-white transition-colors uppercase tracking-wider cursor-pointer"
            >
              Home
            </button>
            <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
            <button
              type="button"
              onClick={onNavigateToBag}
              className="hover:text-white transition-colors uppercase tracking-wider cursor-pointer shrink-0"
            >
              Shopping Bag
            </button>
            <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
            <span className="text-white font-semibold uppercase tracking-wider truncate">
              Checkout
            </span>
          </div>

          <button
            type="button"
            onClick={onNavigateToBag}
            className="flex items-center gap-1.5 text-[#C4C9D4] hover:text-[#E10600] transition-colors uppercase tracking-wider shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Bag</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b-2 border-[#08090B] pb-4 mb-8 gap-3">
          <div>
            <span className="font-mono text-[11px] tracking-[0.2em] text-[#E10600] uppercase font-semibold block">
              Order Placement
            </span>
            <h1 className="font-display font-black text-3xl sm:text-4xl lg:text-5xl tracking-tight text-[#08090B] uppercase leading-none mt-1">
              Checkout
            </h1>
          </div>

          <p className="font-mono text-xs uppercase tracking-wider text-zinc-600 tabular-nums">
            {totalUnits} {totalUnits === 1 ? 'Item' : 'Items'} · {currencySymbol}{' '}
            {totalPayable.toLocaleString()}
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="mb-6 bg-red-50 border border-[#E10600] px-4 py-3.5 text-xs sm:text-sm text-[#E10600] font-medium"
          >
            {submitError}
          </div>
        )}

        <form
          id="dedicated-checkout-form"
          onSubmit={handleProceedToPayment}
          noValidate
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start"
        >
          {/* Left Column: Customer Info, Delivery Location & Address, COD Payment */}
          <div className="lg:col-span-7 space-y-6">
            {/* Section 01 – Customer Information */}
            <section className="bg-white border border-zinc-300 p-6 sm:p-7 space-y-5">
              <div className="border-b border-zinc-200 pb-3 flex items-baseline justify-between">
                <h2 className="font-display font-bold text-2xl uppercase text-[#08090B]">
                  01. Customer Information
                </h2>
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Required Fields *
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5" id="field-customerName">
                  <label
                    htmlFor="checkout-name"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-700 font-semibold"
                  >
                    Full Name *
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (fieldErrors.customerName) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          customerName: undefined,
                        }));
                      }
                    }}
                    placeholder="Enter your full name"
                    className={`${inputBaseCls} ${
                      fieldErrors.customerName
                        ? 'border-[#E10600] focus:border-[#E10600]'
                        : 'border-zinc-300 focus:border-[#08090B]'
                    }`}
                  />
                  {fieldErrors.customerName && (
                    <p className="text-[11px] text-[#E10600] font-medium">
                      {fieldErrors.customerName}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-1.5" id="field-customerPhone">
                  <label
                    htmlFor="checkout-phone"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-700 font-semibold"
                  >
                    Phone Number / WhatsApp Number *
                  </label>
                  <div className="relative">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#25D366] fill-current"
                    >
                      <path d="M12.031 2C6.486 2 2 6.486 2 12.031c0 1.771.463 3.498 1.342 5.02L2.05 21.848l4.918-1.29a9.98 9.98 0 0 0 5.063 1.372h.004c5.544 0 10.03-4.486 10.03-10.031C22.065 6.486 17.579 2 12.031 2zm5.847 14.252c-.245.69-1.434 1.318-1.992 1.402-.507.077-1.15.109-1.855-.117-.428-.136-.978-.318-1.685-.622-2.966-1.281-4.904-4.267-5.052-4.464-.148-.197-1.208-1.607-1.208-3.066 0-1.458.764-2.176 1.036-2.472.271-.296.592-.37.789-.37.197 0 .394.002.567.01.182.009.426-.069.666.508.246.591.838 2.043.912 2.191.074.148.123.32.025.518-.099.197-.148.32-.296.493-.148.173-.312.386-.444.518-.148.148-.302.309-.13.605.173.296.767 1.266 1.648 2.051 1.132 1.01 2.087 1.323 2.383 1.471.296.148.468.123.64-.074.173-.197.74-.862.937-1.158.197-.296.394-.247.666-.148.271.099 1.726.814 2.022.962.296.148.493.222.567.345.074.123.074.714-.171 1.405z" />
                    </svg>
                    <input
                      id="checkout-phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => {
                        setCustomerPhone(e.target.value);
                        if (fieldErrors.customerPhone) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            customerPhone: undefined,
                          }));
                        }
                      }}
                      placeholder="Phone Number / WhatsApp Number (e.g. 01700000000)"
                      className={`${inputBaseCls} pl-10 font-mono placeholder:font-sans ${
                        fieldErrors.customerPhone
                          ? 'border-[#E10600] focus:border-[#E10600]'
                          : 'border-zinc-300 focus:border-[#08090B]'
                      }`}
                    />
                  </div>
                  {fieldErrors.customerPhone && (
                    <p className="text-[11px] text-[#E10600] font-medium">
                      {fieldErrors.customerPhone}
                    </p>
                  )}
                </div>

                {checkoutNoteText && (
                  <div className="sm:col-span-2 bg-red-50/90 border border-[#E10600]/35 border-l-4 border-l-[#E10600] px-4 py-3 flex items-start gap-2.5 text-xs text-[#991B1B]">
                    <AlertCircle className="w-4 h-4 text-[#E10600] shrink-0 mt-0.5" />
                    <p className="leading-relaxed whitespace-pre-line">{checkoutNoteText}</p>
                  </div>
                )}
              </div>
            </section>

            {/* Section 02 – Delivery Location & Address */}
            <section className="bg-white border border-zinc-300 p-6 sm:p-7 space-y-5">
              <div className="border-b border-zinc-200 pb-3 flex items-baseline justify-between">
                <h2 className="font-display font-bold text-2xl uppercase text-[#08090B]">
                  02. Delivery Location
                </h2>
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  {selectedLocationLabel}
                </span>
              </div>

              {/* Two Mutually Exclusive Delivery Location Cards */}
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                role="radiogroup"
                aria-label="Delivery Location"
              >
                {/* Option 1: Outside Chittagong (Always Default) */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={cityZone === 'outside_dhaka'}
                  onClick={() => setCityZone('outside_dhaka')}
                  className={`p-4 sm:p-5 border-2 text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                    cityZone === 'outside_dhaka'
                      ? 'border-[#E10600] bg-[#FAF9F6]'
                      : 'border-zinc-200 bg-white hover:border-[#08090B]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 w-5 h-5 border flex items-center justify-center shrink-0 transition-colors ${
                        cityZone === 'outside_dhaka'
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-400 bg-white'
                      }`}
                    >
                      {cityZone === 'outside_dhaka' && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-[#08090B] block">
                        Outside Chittagong
                      </span>
                      <span className="text-xs text-zinc-600 block mt-0.5">
                        Nationwide courier delivery
                      </span>
                    </div>
                  </div>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#08090B] tabular-nums shrink-0">
                    {effectiveThreshold > 0 && subtotal >= effectiveThreshold
                      ? 'FREE'
                      : effectiveFeeOutside === 0
                      ? 'FREE'
                      : `${currencySymbol} ${effectiveFeeOutside}`}
                  </span>
                </button>

                {/* Option 2: Inside Chittagong */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={cityZone === 'inside_dhaka'}
                  onClick={() => setCityZone('inside_dhaka')}
                  className={`p-4 sm:p-5 border-2 text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                    cityZone === 'inside_dhaka'
                      ? 'border-[#E10600] bg-[#FAF9F6]'
                      : 'border-zinc-200 bg-white hover:border-[#08090B]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 w-5 h-5 border flex items-center justify-center shrink-0 transition-colors ${
                        cityZone === 'inside_dhaka'
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-400 bg-white'
                      }`}
                    >
                      {cityZone === 'inside_dhaka' && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-[#08090B] block">
                        Inside Chittagong
                      </span>
                      <span className="text-xs text-zinc-600 block mt-0.5">
                        City area delivery
                      </span>
                    </div>
                  </div>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#08090B] tabular-nums shrink-0">
                    {effectiveThreshold > 0 && subtotal >= effectiveThreshold
                      ? 'FREE'
                      : effectiveFeeInside === 0
                      ? 'FREE'
                      : `${currencySymbol} ${effectiveFeeInside}`}
                  </span>
                </button>
              </div>

              <div className="space-y-1.5 pt-1" id="field-streetAddress">
                <label
                  htmlFor="checkout-address"
                  className="block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-700 font-semibold"
                >
                  Complete Delivery Address *
                </label>
                <textarea
                  id="checkout-address"
                  rows={3}
                  required
                  autoComplete="street-address"
                  value={streetAddress}
                  onChange={(e) => {
                    setStreetAddress(e.target.value);
                    if (fieldErrors.streetAddress) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        streetAddress: undefined,
                      }));
                    }
                  }}
                  placeholder="House #, Road #, Area / Thana, District"
                  className={`${inputBaseCls} resize-y ${
                    fieldErrors.streetAddress
                      ? 'border-[#E10600] focus:border-[#E10600]'
                      : 'border-zinc-300 focus:border-[#08090B]'
                  }`}
                />
                {fieldErrors.streetAddress && (
                  <p className="text-[11px] text-[#E10600] font-medium">
                    {fieldErrors.streetAddress}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="checkout-instructions"
                  className="block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-700 font-semibold"
                >
                  Notes if any (Optional)
                </label>
                <input
                  id="checkout-instructions"
                  type="text"
                  value={deliveryInstructions}
                  onChange={(e) => setDeliveryInstructions(e.target.value)}
                  placeholder="Notes if any (optional)"
                  className={`${inputBaseCls} border-zinc-300 focus:border-[#08090B]`}
                />
              </div>
            </section>

            {/* Section 03 – Payment Options */}
            <section className="bg-white border border-zinc-300 p-6 sm:p-7 space-y-4">
              <div className="border-b border-zinc-200 pb-3 flex items-baseline justify-between gap-2">
                <h2 className="font-display font-bold text-2xl uppercase text-[#08090B]">
                  03. Payment Options
                </h2>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#E10600] font-semibold">
                  {paymentMode === 'full_payment'
                    ? '100% Full Payment'
                    : paymentMode === 'booking'
                    ? `${BOOKING_ADVANCE_PERCENTAGE}% Pre-Order Advance`
                    : advanceAmount > 0
                    ? 'Step 2 Next'
                    : 'Cash on Delivery'}
                </span>
              </div>

              <div className="space-y-3" role="radiogroup" aria-label="Payment Method Selection">
                {/* Option 1: COD with Advance Delivery Charge (Standard products only, NOT Pre-Order) */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentMode === 'standard'}
                  disabled={hasBookableItems}
                  onClick={() => {
                    if (!hasBookableItems) setPaymentMode('standard');
                  }}
                  className={`w-full p-4 sm:p-5 border-2 text-left transition-colors flex items-start gap-3.5 ${
                    hasBookableItems
                      ? 'border-zinc-200 bg-zinc-50/70 opacity-55 cursor-not-allowed'
                      : paymentMode === 'standard'
                      ? 'border-[#08090B] bg-[#FAF9F6] cursor-pointer'
                      : 'border-zinc-200 bg-white hover:border-[#08090B] cursor-pointer'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-5 h-5 border flex items-center justify-center shrink-0 transition-colors ${
                      paymentMode === 'standard'
                        ? 'border-[#08090B] bg-[#08090B] text-white'
                        : 'border-zinc-400 bg-white'
                    }`}
                  >
                    {paymentMode === 'standard' && <Check className="w-3.5 h-3.5" />}
                  </span>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#08090B]">
                        {deliveryAdvanceSplit.advanceAmount > 0
                          ? `COD with ${currencySymbol}${deliveryAdvanceSplit.advanceAmount.toLocaleString()} Delivery Charge Advance (${selectedLocationLabel})`
                          : `Cash on Delivery (${currencySymbol}0 Advance Required)`}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border border-zinc-300 bg-white text-zinc-600">
                        {hasBookableItems ? 'Not Available for Pre-Orders' : 'COD + Delivery Advance'}
                      </span>
                    </div>

                    {hasBookableItems ? (
                      <p className="text-xs text-zinc-500 leading-relaxed">
                        Disabled because your bag includes a Pre-Order product. Please choose {BOOKING_ADVANCE_PERCENTAGE}% Advance or 100% Full Payment below.
                      </p>
                    ) : deliveryAdvanceSplit.advanceAmount > 0 ? (
                      <p className="text-xs text-zinc-600 leading-relaxed">
                        Pay{' '}
                        <strong className="font-mono text-[#08090B] tabular-nums">
                          {currencySymbol}
                          {deliveryAdvanceSplit.advanceAmount.toLocaleString()}
                        </strong>{' '}
                        delivery charge in advance ({selectedLocationLabel}) via bKash, Nagad, or City Bank transfer, and pay the remaining{' '}
                        <strong className="font-mono text-[#08090B] tabular-nums">
                          {currencySymbol} {deliveryAdvanceSplit.remainingCodAmount.toLocaleString()}
                        </strong>{' '}
                        upon delivery.
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-600 leading-relaxed">
                        Delivery is free for this order, so pay the full{' '}
                        <strong className="font-mono text-[#08090B] tabular-nums">
                          {currencySymbol} {totalPayable.toLocaleString()}
                        </strong>{' '}
                        upon delivery.
                      </p>
                    )}
                  </div>
                </button>

                {/* Option 2: 30% Advance Payment (ONLY clickable if cart contains a Pre-Order product) */}
                <div
                  role="radio"
                  aria-checked={paymentMode === 'booking'}
                  aria-disabled={!hasBookableItems}
                  tabIndex={hasBookableItems ? 0 : -1}
                  onClick={() => {
                    if (hasBookableItems) setPaymentMode('booking');
                  }}
                  onKeyDown={(e) => {
                    if (hasBookableItems && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setPaymentMode('booking');
                    }
                  }}
                  className={`w-full p-4 sm:p-5 border-2 text-left transition-colors ${
                    !hasBookableItems
                      ? 'border-zinc-200 bg-zinc-50/70 opacity-55 cursor-not-allowed'
                      : paymentMode === 'booking'
                      ? 'border-[#E10600] bg-[#FAF9F6] cursor-pointer'
                      : 'border-zinc-200 bg-white hover:border-[#08090B] cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 w-5 h-5 border flex items-center justify-center shrink-0 transition-colors ${
                        paymentMode === 'booking'
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-400 bg-white'
                      }`}
                    >
                      {paymentMode === 'booking' && <Check className="w-3.5 h-3.5" />}
                    </span>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#08090B] flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-[#E10600] shrink-0" />
                          <span>{BOOKING_ADVANCE_PERCENTAGE}% Advance Payment (Pre-Order)</span>
                        </span>
                        <span
                          className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 font-bold ${
                            hasBookableItems
                              ? 'bg-[#E10600] text-white'
                              : 'border border-zinc-300 bg-white text-zinc-500'
                          }`}
                        >
                          {hasBookableItems ? 'Pre-Order Active' : 'Pre-Order Products Only'}
                        </span>
                      </div>

                      {hasBookableItems ? (
                        <>
                          <p className="text-xs text-zinc-600 leading-relaxed">
                            Pay{' '}
                            <strong className="font-mono text-[#E10600] tabular-nums">
                              {currencySymbol} {bookingSplit.advanceAmount.toLocaleString()} ({BOOKING_ADVANCE_PERCENTAGE}%)
                            </strong>{' '}
                            in advance now to confirm your pre-order booking. Remaining balance of{' '}
                            <strong className="font-mono text-[#08090B] tabular-nums">
                              {currencySymbol} {bookingSplit.remainingCodAmount.toLocaleString()}
                            </strong>{' '}
                            is payable upon delivery.
                          </p>

                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPaymentMode('booking');
                                triggerPaymentFlow('booking');
                              }}
                              disabled={checkingQuote || paymentSubmitting}
                              className="btn-f1 inline-flex items-center justify-center bg-[#E10600] hover:bg-[#ff1e18] text-white px-5 py-2.5 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer disabled:opacity-60"
                            >
                              <span className="btn-f1-inner">
                                <span>
                                  Pay {BOOKING_ADVANCE_PERCENTAGE}% Advance · {currencySymbol}
                                  {bookingSplit.advanceAmount.toLocaleString()}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-zinc-500 leading-relaxed">
                          This option is only clickable when your bag contains a product marked as Pre-Order / Available for Booking.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Option 3: 100% Full Payment (Available for ALL products) */}
                <div
                  role="radio"
                  aria-checked={paymentMode === 'full_payment'}
                  tabIndex={0}
                  onClick={() => setPaymentMode('full_payment')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPaymentMode('full_payment');
                    }
                  }}
                  className={`w-full p-4 sm:p-5 border-2 text-left transition-colors cursor-pointer ${
                    paymentMode === 'full_payment'
                      ? 'border-[#08090B] bg-[#FAF9F6]'
                      : 'border-zinc-200 bg-white hover:border-[#08090B]'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 w-5 h-5 border flex items-center justify-center shrink-0 transition-colors ${
                        paymentMode === 'full_payment'
                          ? 'border-[#08090B] bg-[#08090B] text-white'
                          : 'border-zinc-400 bg-white'
                      }`}
                    >
                      {paymentMode === 'full_payment' && <Check className="w-3.5 h-3.5" />}
                    </span>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#08090B] flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>100% Full Payment</span>
                        </span>
                        <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 font-bold bg-[#08090B] text-white">
                          All Products
                        </span>
                      </div>

                      <p className="text-xs text-zinc-600 leading-relaxed">
                        Pay the full order total of{' '}
                        <strong className="font-mono text-[#08090B] tabular-nums">
                          {currencySymbol} {fullPaymentSplit.advanceAmount.toLocaleString()} (100%)
                        </strong>{' '}
                        in advance via bKash, Nagad, or City Bank transfer with{' '}
                        <strong className="font-mono text-emerald-700 tabular-nums">
                          {currencySymbol}0
                        </strong>{' '}
                        due upon delivery.
                      </p>

                      {paymentMode === 'full_payment' && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPaymentMode('full_payment');
                              triggerPaymentFlow('full_payment');
                            }}
                            disabled={checkingQuote || paymentSubmitting}
                            className="btn-f1 inline-flex items-center justify-center bg-[#08090B] hover:bg-[#1a1d24] text-white px-5 py-2.5 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <span className="btn-f1-inner">
                              <span>
                                Pay 100% Full Amount · {currencySymbol}
                                {fullPaymentSplit.advanceAmount.toLocaleString()}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Sticky Order Summary + Place Order CTA */}
          <aside className="lg:col-span-5 lg:sticky lg:top-20">
            <div className="bg-white border border-zinc-300 p-6 space-y-5">
              <div className="border-b border-zinc-200 pb-3 flex items-center justify-between">
                <h2 className="font-display font-bold text-2xl uppercase text-[#08090B]">
                  Order Summary
                </h2>
                <button
                  type="button"
                  onClick={onNavigateToBag}
                  className="text-[11px] font-mono uppercase tracking-wider text-zinc-600 hover:text-[#E10600] underline cursor-pointer"
                >
                  Edit Bag
                </button>
              </div>

              {/* Ordered Items */}
              <div className="divide-y divide-zinc-200 max-h-[320px] overflow-y-auto pr-1">
                {items.map((item) => {
                  const quoteItem = quote?.items?.find(
                    (qi) =>
                      qi.product_id === item.product.id &&
                      qi.selected_size === item.selectedSize &&
                      (qi.selected_color || '') === (item.selectedColor || '') &&
                      (qi.chosen_size || '') === (item.chosenSize || '')
                  );
                  const unitPrice = quoteItem ? quoteItem.unit_price : item.price;
                  const lineTotal = unitPrice * item.quantity;

                  const variantImage = item.product.sizes
                    ?.find((s) => s.size === item.selectedSize)
                    ?.image?.trim();
                  const displayItemImage = variantImage || item.product.image;

                  return (
                    <div
                      key={`${item.product.id}-${item.selectedSize}-${item.selectedColor || ''}-${item.chosenSize || ''}`}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-center gap-3.5"
                    >
                      <div className="w-16 h-16 bg-[#FAF9F6] border border-zinc-200 p-1.5 shrink-0 flex items-center justify-center">
                        {displayItemImage ? (
                          <img
                            src={displayItemImage}
                            alt={decodeDisplayText(item.product.name)}
                            className="max-h-full max-w-full object-contain"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <ShoppingBag className="w-5 h-5 text-zinc-400" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-display text-base font-bold uppercase text-[#08090B] truncate">
                            {decodeDisplayText(item.product.name)}
                          </p>
                          {isProductBookable(item.product) && (
                            <span className="bg-[#E10600] text-white font-mono text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 shrink-0">
                              Pre-Order
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                          {[
                            item.selectedSize &&
                            (item.selectedSize.toLowerCase() !== 'standard' ||
                              (!item.selectedColor && !item.chosenSize))
                              ? decodeDisplayText(item.selectedSize)
                              : '',
                            item.selectedColor
                              ? `Color: ${decodeDisplayText(item.selectedColor)}`
                              : '',
                            item.chosenSize
                              ? `Size: ${decodeDisplayText(item.chosenSize)}`
                              : '',
                            `Qty ${item.quantity} × ${currencySymbol} ${unitPrice.toLocaleString()}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>

                      <span className="font-mono text-xs sm:text-sm font-bold text-[#08090B] tabular-nums shrink-0">
                        {currencySymbol} {lineTotal.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Coupon Input */}
              <div className="pt-4 border-t border-zinc-200 space-y-2">
                {appliedCoupon && quote?.coupon_applied ? (
                  <div className="flex items-center justify-between gap-2 bg-[#FAF9F6] border border-emerald-700/40 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Tag className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span className="font-mono font-bold text-emerald-800 truncate">
                        {appliedCoupon}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-zinc-500 hover:text-[#E10600] p-1 cursor-pointer"
                      aria-label="Remove coupon"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-stretch gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyCoupon();
                        }
                      }}
                      placeholder="Coupon code (optional)"
                      aria-label="Coupon code"
                      className="flex-1 min-w-0 bg-[#F4F2EE] border border-zinc-300 px-3 py-2 text-xs font-mono uppercase text-[#08090B] placeholder:normal-case placeholder:text-zinc-400 focus:outline-none focus:border-[#08090B]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      disabled={applyingCoupon}
                      className="px-4 py-2 bg-[#08090B] hover:bg-zinc-800 text-white font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {applyingCoupon ? '...' : 'Apply'}
                    </button>
                  </div>
                )}

                {couponFeedback && (
                  <p
                    className={`text-[11px] font-medium ${
                      couponFeedback.type === 'success'
                        ? 'text-emerald-700'
                        : 'text-[#E10600]'
                    }`}
                  >
                    {couponFeedback.message}
                  </p>
                )}
              </div>

              {/* Totals with Location-Based Delivery Advance Deduction */}
              <div className="space-y-2.5 pt-4 border-t border-zinc-200 text-xs">
                <div className="flex items-center justify-between text-zinc-600">
                  <span>Products Subtotal</span>
                  <span className="font-mono font-semibold text-[#08090B] tabular-nums">
                    {currencySymbol} {subtotal.toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center justify-between text-zinc-600">
                  <span>Delivery Location</span>
                  <span className="font-semibold text-[#08090B]">
                    {selectedLocationLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between text-zinc-600">
                  <span>Delivery Charge</span>
                  <span className="font-mono font-semibold text-[#08090B] tabular-nums">
                    {deliveryFee === 0
                      ? 'FREE'
                      : `${currencySymbol} ${deliveryFee.toLocaleString()}`}
                  </span>
                </div>

                {discount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{currencySymbol} {discount.toLocaleString()}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2.5 border-t border-zinc-200 text-[#08090B] font-semibold">
                  <span>Total Order Amount</span>
                  <span className="font-mono font-bold tabular-nums">
                    {currencySymbol} {totalPayable.toLocaleString()}
                  </span>
                </div>

                {advanceAmount > 0 && (
                  <div className="flex items-center justify-between text-[#E10600] font-semibold">
                    <span>
                      {paymentMode === 'full_payment'
                        ? 'Full Advance Payment (100%)'
                        : paymentMode === 'booking'
                        ? `Booking Advance (${BOOKING_ADVANCE_PERCENTAGE}%)`
                        : `Delivery Advance (${selectedLocationLabel})`}
                    </span>
                    <span className="font-mono tabular-nums">
                      -{currencySymbol} {advanceAmount.toLocaleString()}
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-between pt-3 border-t border-zinc-300">
                  <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#08090B]">
                    {paymentMode === 'full_payment'
                      ? 'Due on Delivery'
                      : paymentMode === 'booking'
                      ? 'Remaining Balance'
                      : advanceAmount > 0
                      ? 'Remaining COD on Delivery'
                      : 'Payable on Delivery'}
                  </span>
                  <span className="font-mono text-2xl font-bold text-[#08090B] tabular-nums">
                    {currencySymbol} {remainingCodAmount.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Proceed to Advance Payment / Place Order Button */}
              <button
                type="submit"
                disabled={checkingQuote || paymentSubmitting}
                className="btn-f1 w-full bg-[#E10600] hover:bg-[#ff1e18] text-white py-4 px-6 font-display text-base font-bold tracking-[0.08em] uppercase flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="btn-f1-inner">
                  {checkingQuote || paymentSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{advanceAmount > 0 ? 'Preparing Payment...' : 'Placing Order...'}</span>
                    </>
                  ) : paymentMode === 'full_payment' ? (
                    <>
                      <span>
                        Pay 100% Full Payment · {currencySymbol}
                        {advanceAmount.toLocaleString()}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : paymentMode === 'booking' ? (
                    <>
                      <span>
                        Pay {BOOKING_ADVANCE_PERCENTAGE}% Advance · {currencySymbol}
                        {advanceAmount.toLocaleString()}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : advanceAmount > 0 ? (
                    <>
                      <span>
                        Proceed to Advance Payment · {currencySymbol}
                        {advanceAmount.toLocaleString()}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>
                        Place Order · {currencySymbol}
                        {totalPayable.toLocaleString()}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </span>
              </button>
            </div>
          </aside>
        </form>
      </div>

      {/* Step 2: Advance Payment Verification Modal (Reused for Delivery Advance, 30% Pre-Order Booking, and 100% Full Payment) */}
      <AdvancePaymentModal
        isOpen={isPaymentModalOpen}
        mode={
          paymentMode === 'full_payment'
            ? 'full_payment'
            : paymentMode === 'booking'
            ? 'booking'
            : 'checkout'
        }
        advancePercentage={paymentMode === 'full_payment' ? 100 : BOOKING_ADVANCE_PERCENTAGE}
        hideCustomerFields={true}
        bookingContext={
          (paymentMode === 'booking' || paymentMode === 'full_payment') && items.length === 1
            ? {
                productName: decodeDisplayText(items[0].product.name),
                brand: decodeDisplayText(items[0].product.brand),
                variantSize: [
                  items[0].selectedSize &&
                  (items[0].selectedSize.toLowerCase() !== 'standard' ||
                    (!items[0].selectedColor && !items[0].chosenSize))
                    ? decodeDisplayText(items[0].selectedSize)
                    : '',
                  items[0].selectedColor ? decodeDisplayText(items[0].selectedColor) : '',
                  items[0].chosenSize ? `Size ${decodeDisplayText(items[0].chosenSize)}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || decodeDisplayText(items[0].selectedSize),
                unitPrice: quote?.items?.[0]?.unit_price ?? items[0].price,
                quantity: items[0].quantity,
              }
            : undefined
        }
        currencySymbol={currencySymbol}
        cityZoneLabel={selectedLocationLabel}
        subtotal={subtotal}
        deliveryFee={deliveryFee}
        discount={discount}
        totalAmount={totalPayable}
        advanceAmount={advanceAmount}
        remainingCodAmount={remainingCodAmount}
        submitting={paymentSubmitting}
        submitError={paymentSubmitError}
        onClose={() => {
          if (!paymentSubmitting) {
            setIsPaymentModalOpen(false);
            setPaymentSubmitError(null);
          }
        }}
        onSubmitPayment={handleSubmitAdvancePayment}
      />
    </div>
  );
};
