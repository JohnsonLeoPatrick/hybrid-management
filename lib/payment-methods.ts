import { toCents } from './money';

export const splitPaymentMethod = 'Cash + Online';
export const paymentEntryMethods = ['Cash', 'QR', 'Online Transfer', 'Credit/Debit Card', splitPaymentMethod];

export function splitPaymentDetails(
 method: string, status: string, total: number | string, reference: string, cash: string, online: string,
) {
 if (method !== splitPaymentMethod) return { reference };
 if (!reference.trim()) throw new Error('Enter a reference for the online portion of the split payment.');
 if (status !== 'Paid' && status !== 'Partial') throw new Error('Choose Paid or Partial for a split payment.');
 if (!cash || !online) throw new Error('Enter both the cash and online amounts.');
 const cashCents = toCents(cash);
 const onlineCents = toCents(online);
 if (cashCents <= 0 || onlineCents <= 0 || cashCents + onlineCents !== toCents(total)) {
  throw new Error('The cash and online amounts must be positive and add up to the amount collected.');
 }
 return { reference: reference.trim(), cashAmount: cashCents / 100, onlineAmount: onlineCents / 100 };
}
