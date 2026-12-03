import { AdvancePaymentMethod, PaymentVerificationStatus } from '../types';

export interface MobileFinancialServiceConfig {
  id: 'bkash' | 'nagad';
  label: string;
  paymentType: string;
  recipientNumber: string;
  accentColor: string;
  badgeBg: string;
}

export const MFS_METHODS: Record<'bkash' | 'nagad', MobileFinancialServiceConfig> = {
  bkash: {
    id: 'bkash',
    label: 'bKash',
    paymentType: 'Send Money',
    recipientNumber: '01891638720',
    accentColor: '#E2136E',
    badgeBg: 'bg-[#E2136E]',
  },
  nagad: {
    id: 'nagad',
    label: 'Nagad',
    paymentType: 'Send Money',
    recipientNumber: '01333247811',
    accentColor: '#F7941D',
    badgeBg: 'bg-[#F7941D]',
  },
};

export function getMfsInstructions(
  label: string,
  advanceAmount: number,
  currencySymbol: string = '৳'
): string[] {
  const formattedAmount = `${currencySymbol}${advanceAmount.toLocaleString()}`;
  return [
    `Open your ${label} app.`,
    'Select Send Money.',
    'Enter the recipient number shown above.',
    `Send exactly ${formattedAmount}.`,
    `Complete the transaction using your ${label} account.`,
    'Return to this website.',
    'Enter the Sender Number and Transaction ID below.',
  ];
}

export const BANK_TRANSFER_CONFIG = {
  id: 'bank_transfer' as const,
  label: 'Bank Transfer',
  bankName: 'City Bank',
  accountHolder: 'MISKATUR RAHAMAN',
  accountNumber: '2304967765001',
  branch: 'O.R. Nizam Road',
  routingNumber: '22155806',
};

export function getBankTransferInstructions(
  advanceAmount: number,
  currencySymbol: string = '৳'
): string[] {
  const formattedAmount = `${currencySymbol}${advanceAmount.toLocaleString()}`;
  return [
    `Transfer exactly ${formattedAmount} to the displayed bank account.`,
    'Complete your bank transfer.',
    'Enter the transfer reference or transaction details in the form below.',
  ];
}

export function isValidBangladeshMobile(phone: string): boolean {
  const normalized = phone.replace(/[\s\-()]/g, '').trim();
  return /^(?:\+?88)?01[3-9][0-9]{8}$/.test(normalized);
}

export function formatAdvancePaymentMethod(method?: string): string {
  const m = (method || '').toLowerCase().trim();
  if (m === 'bkash') return 'bKash (Send Money)';
  if (m === 'nagad') return 'Nagad (Send Money)';
  if (m === 'bank_transfer' || m === 'bank') return 'City Bank Transfer';
  if (m === 'cod') return 'Cash on Delivery';
  return method || 'Manual Advance';
}

export function formatVerificationStatus(status?: PaymentVerificationStatus | string): {
  label: string;
  tone: 'pending' | 'verified' | 'rejected';
} {
  const s = (status || 'pending_verification').toLowerCase().trim();
  if (s === 'verified') {
    return { label: 'Verified', tone: 'verified' };
  }
  if (s === 'rejected') {
    return { label: 'Rejected', tone: 'rejected' };
  }
  return { label: 'Pending Verification', tone: 'pending' };
}

export const BOOKING_ADVANCE_PERCENTAGE = 30;

export function isProductBookable(product?: { isBookable?: boolean; is_bookable?: boolean | number } | null): boolean {
  if (!product) return false;
  return Boolean(product.isBookable || Number(product.is_bookable) === 1);
}

export function computeAdvanceSplit(totalOrderAmount: number, deliveryAdvanceAmount: number = 0) {
  const total = Math.max(0, Math.round(totalOrderAmount * 100) / 100);
  const rawAdvance = Math.max(0, Math.round(deliveryAdvanceAmount * 100) / 100);
  const advanceAmount = Math.min(total, rawAdvance);
  const remainingCodAmount = Math.max(0, Math.round((total - advanceAmount) * 100) / 100);
  return { total, advanceAmount, remainingCodAmount };
}

export function computeBookingAdvanceSplit(
  totalOrderAmount: number,
  percentage: number = BOOKING_ADVANCE_PERCENTAGE
) {
  const total = Math.max(0, Math.round(totalOrderAmount * 100) / 100);
  const pct = Math.min(100, Math.max(0, percentage));
  const advanceAmount = Math.round(total * (pct / 100) * 100) / 100;
  const remainingCodAmount = Math.max(0, Math.round((total - advanceAmount) * 100) / 100);
  return { total, advancePercentage: pct, advanceAmount, remainingCodAmount };
}

export function computeFullPaymentSplit(totalOrderAmount: number) {
  const total = Math.max(0, Math.round(totalOrderAmount * 100) / 100);
  return {
    total,
    advancePercentage: 100,
    advanceAmount: total,
    remainingCodAmount: 0,
  };
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export type { AdvancePaymentMethod };
