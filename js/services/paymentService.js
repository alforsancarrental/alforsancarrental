import { supabase, isSupabaseReady } from '../config/supabaseClient.js';

export const PAYMENT_GATEWAYS = [
  { id: 'stripe', label: 'Stripe (Cards / Apple Pay / Google Pay)', supportsOnline: true },
  { id: 'telr', label: 'Telr (UAE & MENA Gateway)', supportsOnline: true },
  { id: 'paytabs', label: 'PayTabs (GCC & International)', supportsOnline: true },
  { id: 'network_international', label: 'Network International (N-Genius)', supportsOnline: true },
  { id: 'amazon_payment_services', label: 'Amazon Payment Services (APS)', supportsOnline: true },
  { id: 'apple_pay', label: 'Apple Pay Express', supportsOnline: true },
  { id: 'google_pay', label: 'Google Pay Express', supportsOnline: true },
  { id: 'payment_link', label: 'Secure Payment Link', supportsOnline: true },
  { id: 'bank_transfer', label: 'Bank Transfer (IBAN)', supportsOnline: false },
  { id: 'card_terminal_pickup', label: 'Card Terminal at Pickup (Visa / Mastercard)', supportsOnline: false },
  { id: 'cash_pickup', label: 'Cash at Pickup', supportsOnline: false }
];

export const PAYMENT_ARRANGEMENTS = [
  { id: 'full_online', label: 'Full Online Payment', advanceRatio: 1.0 },
  { id: 'advance_payment', label: 'Advance Payment (30%) + Balance at Pickup', advanceRatio: 0.3 },
  { id: 'remaining_at_pickup', label: 'Booking Fee (15%) + Remaining at Pickup', advanceRatio: 0.15 },
  { id: 'pay_at_pickup', label: 'Pay at Pickup (Counter / Delivery)', advanceRatio: 0.0 },
  { id: 'bank_transfer', label: 'Bank Transfer', advanceRatio: 0.0 }
];

export function computeInstallmentAmount(totalDueAED, arrangementId) {
  const plan = PAYMENT_ARRANGEMENTS.find((p) => p.id === arrangementId) || PAYMENT_ARRANGEMENTS[0];
  return Math.round((Number(totalDueAED || 0) * plan.advanceRatio + Number.EPSILON) * 100) / 100;
}

export async function initiatePaymentSession({
  bookingId,
  customerId,
  gateway,
  arrangement,
  totalAmountAED,
  currency = 'AED'
}) {
  const chargeAmountAED = computeInstallmentAmount(totalAmountAED, arrangement);

  if (!isSupabaseReady()) {
    return {
      mode: 'preview',
      gateway,
      arrangement,
      chargeAmountAED,
      currency,
      reference: `SIM-TX-${Date.now()}`
    };
  }

  // Locate existing payment row for booking or insert one
  let { data: paymentRow } = await supabase
    .from('payments')
    .select('*')
    .eq('booking_id', bookingId)
    .maybeSingle();

  if (!paymentRow) {
    const { data: created, error: createErr } = await supabase
      .from('payments')
      .insert({
        booking_id: bookingId,
        customer_id: customerId,
        gateway,
        payment_arrangement: arrangement,
        amount_due_aed: totalAmountAED,
        amount_paid_aed: 0,
        status: 'unpaid',
        receipt_number: `RCP-${String(bookingId).slice(0, 8).toUpperCase()}`
      })
      .select()
      .single();

    if (createErr) throw createErr;
    paymentRow = created;
  } else {
    await supabase
      .from('payments')
      .update({
        gateway,
        payment_arrangement: arrangement,
        updated_at: new Date().toISOString()
      })
      .eq('id', paymentRow.id);
  }

  // Record pending gateway transaction (never storing card PAN or CVV)
  const gatewayRef = `GW-${gateway.toUpperCase().slice(0, 4)}-${Date.now()}`;
  const { data: tx } = await supabase
    .from('payment_transactions')
    .insert({
      payment_id: paymentRow.id,
      booking_id: bookingId,
      gateway_reference: gatewayRef,
      transaction_type: arrangement === 'advance_payment' || arrangement === 'remaining_at_pickup' ? 'advance' : 'charge',
      amount_aed: chargeAmountAED,
      currency,
      status: 'pending',
      raw_metadata: { gateway, arrangement, initiated_via: 'alforsan_web' }
    })
    .select()
    .single();

  return {
    mode: 'live',
    paymentId: paymentRow.id,
    transactionId: tx?.id,
    gateway,
    arrangement,
    gatewayReference: gatewayRef,
    chargeAmountAED,
    currency
  };
}

export async function fetchCustomerPayments(userId) {
  if (!isSupabaseReady() || !userId) return [];
  const { data, error } = await supabase
    .from('payments')
    .select(`
      *,
      bookings ( booking_reference, status, pickup_at, return_at, vehicles ( name ) ),
      payment_transactions ( id, gateway_reference, transaction_type, amount_aed, currency, status, created_at )
    `)
    .eq('customer_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}