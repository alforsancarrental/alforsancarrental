import { supabase, isSupabaseReady } from '../config/supabaseClient.js';
import { calculateQuote } from '../modules/calculator.js';

const BLOCKING_STATUSES = ['Awaiting Approval', 'Awaiting Payment', 'Confirmed', 'Active'];

export function generateBookingReference() {
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  const stamp = Date.now().toString().slice(-4);
  return `ALF-${stamp}-${randomPart}`;
}

export async function checkVehicleAvailability({ vehicleId, pickupAt, returnAt }) {
  const start = new Date(pickupAt);
  const end = new Date(returnAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return { available: false, reason: 'Return date and time must be later than pickup date and time.' };
  }

  if (!isSupabaseReady()) {
    return { available: true, reason: 'Preview mode availability check passed.' };
  }

  const { data, error } = await supabase
    .from('bookings')
    .select('id, booking_reference, pickup_at, return_at, status')
    .eq('vehicle_id', vehicleId)
    .in('status', BLOCKING_STATUSES)
    .lt('pickup_at', end.toISOString())
    .gt('return_at', start.toISOString());

  if (error) {
    return { available: false, reason: error.message };
  }

  if (data && data.length > 0) {
    return {
      available: false,
      reason: `Vehicle is already reserved during overlapping dates (Ref: ${data[0].booking_reference}).`
    };
  }

  return { available: true, reason: 'Vehicle is open for selected dates.' };
}

export async function getServerValidatedQuote({
  vehicle,
  pickupAt,
  returnAt,
  addonIds = [],
  couponCode = '',
  deliveryFeeAed = 0
}) {
  // Prefer Edge Function when Supabase is connected; fall back to deterministic engine if function isn't deployed yet
  if (isSupabaseReady()) {
    try {
      const { data, error } = await supabase.functions.invoke('calculate-quote', {
        body: {
          vehicleId: vehicle.id,
          pickupAt,
          returnAt,
          addonCodes: addonIds,
          couponCode,
          deliveryFeeAed
        }
      });

      if (!error && data && typeof data.totalAmountAed === 'number') {
        return data;
      }
    } catch (_) {
      // Fall through to local calculator mirror
    }
  }

  const couponPercent = couponCode?.trim().toUpperCase() === 'ALF15' ? 15 : 0;
  const local = calculateQuote({
    vehicle,
    startIso: pickupAt,
    endIso: returnAt,
    selectedAddonIds: addonIds,
    couponDiscountPercent: couponPercent
  });

  return {
    vehicleId: vehicle.id,
    rentalDays: local.days,
    appliedTier: local.appliedTier,
    baseRentalAed: local.netRentalAED,
    tierDiscountAed: local.tierDiscountAED,
    seasonalAdjustmentAed: local.seasonalAdjustmentAED,
    couponDiscountAed: local.couponDiscountAED,
    appliedCoupon: couponPercent > 0 ? 'ALF15' : null,
    addonsTotalAed: local.addonsTotalAED,
    deliveryFeeAed,
    vatRate: local.vatRate,
    vatAmountAed: local.vatAmountAED,
    totalAmountAed: local.totalPayableAED,
    securityDepositAed: local.securityDepositAED,
    itemizedAddons: local.itemizedAddons
  };
}

export async function submitBooking({
  userId,
  vehicle,
  bookingType, // 'instant' | 'request'
  pickupLocation,
  returnLocation,
  pickupAt,
  returnAt,
  addonIds = [],
  couponCode = '',
  paymentGateway = 'stripe',
  paymentArrangement = 'full_online',
  depositMethod = 'card_preauth',
  flightNumber = '',
  customerNotes = '',
  displayCurrency = 'AED'
}) {
  const availability = await checkVehicleAvailability({ vehicleId: vehicle.id, pickupAt, returnAt });
  if (!availability.available) {
    throw new Error(availability.reason);
  }

  const quote = await getServerValidatedQuote({
    vehicle,
    pickupAt,
    returnAt,
    addonIds,
    couponCode
  });

  const bookingReference = generateBookingReference();
  const initialStatus = bookingType === 'request' ? 'Awaiting Approval' : 'Awaiting Payment';

  if (!isSupabaseReady() || !userId) {
    // Return simulated booking record when offline/preview so UI flow can be inspected
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : `sim-${Date.now()}`,
      booking_reference: bookingReference,
      status: initialStatus,
      booking_type: bookingType,
      quote,
      isPreview: true
    };
  }

  const { data: booking, error: bookingErr } = await supabase
    .from('bookings')
    .insert({
      booking_reference: bookingReference,
      customer_id: userId,
      vehicle_id: vehicle.id,
      pickup_location_label: pickupLocation,
      return_location_label: returnLocation,
      pickup_at: new Date(pickupAt).toISOString(),
      return_at: new Date(returnAt).toISOString(),
      booking_type: bookingType,
      status: initialStatus,
      rental_days: quote.rentalDays,
      base_rental_aed: quote.baseRentalAed,
      discount_aed: quote.tierDiscountAed + quote.couponDiscountAed,
      addons_total_aed: quote.addonsTotalAed,
      delivery_fee_aed: quote.deliveryFeeAed,
      vat_amount_aed: quote.vatAmountAed,
      total_amount_aed: quote.totalAmountAed,
      security_deposit_aed: quote.securityDepositAed,
      display_currency: displayCurrency,
      flight_number: flightNumber.trim() || null,
      customer_notes: customerNotes.trim() || null
    })
    .select()
    .single();

  if (bookingErr) {
    if (bookingErr.code === '23P01' || bookingErr.message?.includes('prevent_double_booking')) {
      throw new Error('This vehicle was just reserved for overlapping dates. Please pick another window.');
    }
    throw bookingErr;
  }

  // Insert booking extras rows
  if (Array.isArray(quote.itemizedAddons) && quote.itemizedAddons.length > 0) {
    const extrasPayload = quote.itemizedAddons.map((item) => ({
      booking_id: booking.id,
      service_name: item.name,
      quantity: 1,
      unit_price_aed: item.totalAed,
      total_price_aed: item.totalAed
    }));
    await supabase.from('booking_extras').insert(extrasPayload);
  }

  // Create payment & separate security deposit records
  await supabase.from('payments').insert({
    booking_id: booking.id,
    customer_id: userId,
    gateway: paymentGateway,
    payment_arrangement: paymentArrangement,
    amount_due_aed: quote.totalAmountAed,
    amount_paid_aed: 0,
    status: 'unpaid',
    receipt_number: `RCP-${bookingReference}`
  });

  await supabase.from('security_deposits').insert({
    booking_id: booking.id,
    customer_id: userId,
    amount_aed: quote.securityDepositAed,
    method: depositMethod,
    status: 'pending'
  });

  // Queue initial notification record
  await supabase.from('notifications').insert({
    user_id: userId,
    booking_id: booking.id,
    channel: 'email',
    event_type: bookingType === 'request' ? 'booking_request_received' : 'booking_created',
    recipient: 'customer',
    subject: `ALFORSAN Reservation ${bookingReference}`,
    message_body: `Reservation ${bookingReference} (${vehicle.name}) recorded with status: ${initialStatus}.`
  });

  return { ...booking, quote, isPreview: false };
}

export async function fetchCustomerBookings(userId) {
  if (!isSupabaseReady() || !userId) return [];
  const { data, error } = await supabase
    .from('bookings')
    .select(`
      *,
      vehicles ( name, manufacturer, model, year ),
      payments ( id, gateway, payment_arrangement, amount_due_aed, amount_paid_aed, outstanding_balance_aed, status, receipt_number ),
      security_deposits ( id, amount_aed, method, status )
    `)
    .eq('customer_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function requestBookingCancellation(bookingId, reason = 'Cancelled by customer') {
  if (!isSupabaseReady()) return true;
  const { error } = await supabase
    .from('bookings')
    .update({
      status: 'Cancelled',
      customer_notes: reason,
      updated_at: new Date().toISOString()
    })
    .eq('id', bookingId);

  if (error) throw error;
  return true;
}