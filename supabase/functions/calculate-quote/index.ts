import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

function computeRentalDays(pickupIso: string, returnIso: string): number {
  const start = new Date(pickupIso);
  const end = new Date(returnIso);
  const diffMs = end.getTime() - start.getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    throw new Error('Return date/time must be after pickup date/time.');
  }
  const exactHours = diffMs / (1000 * 60 * 60);
  const fullDays = Math.floor(exactHours / 24);
  const remainderHours = exactHours % 24;
  if (fullDays === 0) return 1;
  return remainderHours > 2 ? fullDays + 1 : fullDays;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const body = await req.json();
    const {
      vehicleId,
      pickupAt,
      returnAt,
      addonCodes = [],
      couponCode = '',
      deliveryFeeAed = 0
    } = body;

    if (!vehicleId || !pickupAt || !returnAt) {
      return new Response(
        JSON.stringify({ error: 'vehicleId, pickupAt, and returnAt are required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const rentalDays = computeRentalDays(pickupAt, returnAt);

    // 1. Fetch authoritative vehicle record
    const { data: vehicle, error: vehErr } = await adminClient
      .from('vehicles')
      .select('id, category_id, daily_rate_aed, weekly_rate_aed, monthly_rate_aed, security_deposit_aed, is_active')
      .eq('id', vehicleId)
      .maybeSingle();

    if (vehErr || !vehicle || !vehicle.is_active) {
      return new Response(
        JSON.stringify({ error: 'Vehicle not found or inactive.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Determine tiered daily rate (Monthly 30+ days, Weekly 7+ days, or Daily)
    const dailyRate = Number(vehicle.daily_rate_aed);
    const weeklyRate = Number(vehicle.weekly_rate_aed || dailyRate * 6.2);
    const monthlyRate = Number(vehicle.monthly_rate_aed || dailyRate * 22);

    let appliedTier = 'Daily Rate';
    let effectiveDailyRate = dailyRate;
    if (rentalDays >= 30) {
      appliedTier = 'Monthly Tier (30+ Days)';
      effectiveDailyRate = monthlyRate / 30;
    } else if (rentalDays >= 7) {
      appliedTier = 'Weekly Tier (7+ Days)';
      effectiveDailyRate = weeklyRate / 7;
    }

    const undiscountedRental = dailyRate * rentalDays;
    let baseRental = effectiveDailyRate * rentalDays;
    const tierDiscount = Math.max(0, undiscountedRental - baseRental);

    // 3. Check active seasonal pricing rules for pickup date
    const pickupDateOnly = pickupAt.slice(0, 10);
    const { data: rules } = await adminClient
      .from('pricing_rules')
      .select('multiplier, category_id')
      .eq('is_active', true)
      .lte('start_date', pickupDateOnly)
      .gte('end_date', pickupDateOnly);

    let seasonalMultiplier = 1.0;
    if (Array.isArray(rules)) {
      const matchingRule = rules.find((r) => !r.category_id || r.category_id === vehicle.category_id);
      if (matchingRule) {
        seasonalMultiplier = Number(matchingRule.multiplier) || 1.0;
      }
    }

    const seasonalAdjusted = baseRental * seasonalMultiplier;
    const seasonalAdjustment = seasonalAdjusted - baseRental;
    baseRental = seasonalAdjusted;

    // 4. Validate optional coupon code
    let couponDiscount = 0;
    let appliedCoupon = null;
    if (couponCode && String(couponCode).trim() !== '') {
      const normalizedCode = String(couponCode).trim().toUpperCase();
      const { data: coupon } = await adminClient
        .from('coupons')
        .select('*')
        .eq('code', normalizedCode)
        .eq('is_active', true)
        .maybeSingle();

      const withinUses = !coupon?.max_uses || coupon.used_count < coupon.max_uses;
      const withinExpiry = !coupon?.valid_until || new Date(coupon.valid_until) >= new Date();
      const meetsMinDays = !coupon?.min_days || rentalDays >= coupon.min_days;

      if (coupon && withinUses && withinExpiry && meetsMinDays) {
        couponDiscount = baseRental * (Number(coupon.discount_percent) / 100);
        appliedCoupon = coupon.code;
      }
    }

    const netRental = Math.max(0, baseRental - couponDiscount);

    // 5. Fetch authoritative add-on prices from additional_services
    let addonsTotal = 0;
    const itemizedAddons: Array<{ code: string; name: string; totalAed: number }> = [];

    if (Array.isArray(addonCodes) && addonCodes.length > 0) {
      const { data: services } = await adminClient
        .from('additional_services')
        .select('id, code, name, pricing_type, price_aed')
        .in('code', addonCodes)
        .eq('is_active', true);

      for (const svc of services || []) {
        const lineTotal = svc.pricing_type === 'per_day'
          ? Number(svc.price_aed) * rentalDays
          : Number(svc.price_aed);
        addonsTotal += lineTotal;
        itemizedAddons.push({
          code: svc.code,
          name: svc.name,
          totalAed: round2(lineTotal)
        });
      }
    }

    const cleanDeliveryFee = Math.max(0, Number(deliveryFeeAed) || 0);

    // 6. Read VAT setting (defaults to 5% UAE VAT)
    const { data: vatSetting } = await adminClient
      .from('company_settings')
      .select('value')
      .eq('key', 'vat_rate')
      .maybeSingle();

    const vatRate = Number(vatSetting?.value?.rate ?? 0.05);
    const taxableSubtotal = netRental + addonsTotal + cleanDeliveryFee;
    const vatAmount = taxableSubtotal * vatRate;
    const totalAmount = taxableSubtotal + vatAmount;
    const securityDeposit = Number(vehicle.security_deposit_aed || 0);

    return new Response(
      JSON.stringify({
        vehicleId: vehicle.id,
        rentalDays,
        appliedTier,
        baseRentalAed: round2(netRental),
        tierDiscountAed: round2(tierDiscount),
        seasonalAdjustmentAed: round2(seasonalAdjustment),
        couponDiscountAed: round2(couponDiscount),
        appliedCoupon,
        addonsTotalAed: round2(addonsTotal),
        deliveryFeeAed: round2(cleanDeliveryFee),
        vatRate,
        vatAmountAed: round2(vatAmount),
        totalAmountAed: round2(totalAmount),
        securityDepositAed: round2(securityDeposit),
        itemizedAddons
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to calculate quote.';
    return new Response(
      JSON.stringify({ error: message }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});