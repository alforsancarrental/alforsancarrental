// Client-side rental estimator (mirrored & strictly validated on the server in Stage 8)
export const ADDON_CATALOG = [
  { id: 'airport_delivery', name: 'Airport Delivery & Collection', pricingType: 'flat', amountAED: 100 },
  { id: 'hotel_home_delivery', name: 'Hotel / Home Delivery', pricingType: 'flat', amountAED: 75 },
  { id: 'additional_driver', name: 'Additional Authorized Driver', pricingType: 'per_day', amountAED: 35 },
  { id: 'child_seat', name: 'ISOFIX Child Safety Seat', pricingType: 'per_day', amountAED: 25 },
  { id: 'gps_nav', name: 'Dedicated GPS Navigation Unit', pricingType: 'per_day', amountAED: 20 },
  { id: 'super_cdw', name: 'Super CDW Zero-Excess Insurance Upgrade', pricingType: 'per_day', amountAED: 65 },
  { id: 'chauffeur', name: 'Professional Licensed Chauffeur', pricingType: 'per_day', amountAED: 350 }
];

export const UAE_VAT_RATE = 0.05; // 5% UAE Federal Tax Authority standard rate

export function calculateRentalDays(startIso, endIso) {
  if (!startIso || !endIso) return 1;
  const start = new Date(startIso);
  const end = new Date(endIso);
  const diffMs = end.getTime() - start.getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) return 1;
  // Minimum 1 rental day; grace period of 2 hours before billing an extra day
  const exactHours = diffMs / (1000 * 60 * 60);
  const fullDays = Math.floor(exactHours / 24);
  const remainderHours = exactHours % 24;
  if (fullDays === 0) return 1;
  return remainderHours > 2 ? fullDays + 1 : fullDays;
}

export function calculateQuote({
  vehicle,
  startIso,
  endIso,
  selectedAddonIds = [],
  seasonalMultiplier = 1.0,
  couponDiscountPercent = 0
}) {
  const days = calculateRentalDays(startIso, endIso);
  const dailyRate = Number(vehicle.daily_rate_aed || 0);
  const weeklyRate = Number(vehicle.weekly_rate_aed || dailyRate * 6.2);
  const monthlyRate = Number(vehicle.monthly_rate_aed || dailyRate * 22);

  let appliedTier = 'Daily Rate';
  let effectiveDailyRate = dailyRate;

  if (days >= 30) {
    appliedTier = 'Monthly Tier (30+ Days)';
    effectiveDailyRate = monthlyRate / 30;
  } else if (days >= 7) {
    appliedTier = 'Weekly Tier (7+ Days)';
    effectiveDailyRate = weeklyRate / 7;
  }

  const standardUndiscountedBase = dailyRate * days;
  const baseRentalBeforeSeason = effectiveDailyRate * days;
  const tierDiscountAED = Math.max(0, standardUndiscountedBase - baseRentalBeforeSeason);

  const seasonalAdjustedBase = baseRentalBeforeSeason * seasonalMultiplier;
  const seasonalAdjustmentAED = seasonalAdjustedBase - baseRentalBeforeSeason;

  const couponDiscountAED =
    couponDiscountPercent > 0 ? seasonalAdjustedBase * (couponDiscountPercent / 100) : 0;

  const netRentalAED = Math.max(0, seasonalAdjustedBase - couponDiscountAED);

  // Extras calculation
  const itemizedAddons = [];
  let addonsTotalAED = 0;

  selectedAddonIds.forEach((addonId) => {
    const addon = ADDON_CATALOG.find((item) => item.id === addonId);
    if (!addon) return;
    const cost = addon.pricingType === 'per_day' ? addon.amountAED * days : addon.amountAED;
    addonsTotalAED += cost;
    itemizedAddons.push({
      ...addon,
      totalAED: round2(cost)
    });
  });

  // UAE 5% VAT applies to rental + taxable add-ons; refundable security deposit is out of VAT scope
  const taxableSubtotalAED = netRentalAED + addonsTotalAED;
  const vatAmountAED = taxableSubtotalAED * UAE_VAT_RATE;
  const totalPayableAED = taxableSubtotalAED + vatAmountAED;
  const securityDepositAED = Number(vehicle.security_deposit_aed || 0);

  return {
    days,
    appliedTier,
    dailyRateAED: round2(dailyRate),
    effectiveDailyRateAED: round2(effectiveDailyRate),
    standardUndiscountedBaseAED: round2(standardUndiscountedBase),
    tierDiscountAED: round2(tierDiscountAED),
    seasonalAdjustmentAED: round2(seasonalAdjustmentAED),
    couponDiscountAED: round2(couponDiscountAED),
    netRentalAED: round2(netRentalAED),
    itemizedAddons,
    addonsTotalAED: round2(addonsTotalAED),
    taxableSubtotalAED: round2(taxableSubtotalAED),
    vatRate: UAE_VAT_RATE,
    vatAmountAED: round2(vatAmountAED),
    totalPayableAED: round2(totalPayableAED),
    securityDepositAED: round2(securityDepositAED),
    grandTotalWithDepositAED: round2(totalPayableAED + securityDepositAED)
  };
}

function round2(num) {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}