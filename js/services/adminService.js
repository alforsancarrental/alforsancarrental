import { supabase, isSupabaseReady } from '../config/supabaseClient.js';

export async function fetchCategoriesMap() {
  if (!isSupabaseReady()) {
    return [
      { id: 'cat-economy', name: 'Economy' },
      { id: 'cat-sedan', name: 'Sedan' },
      { id: 'cat-suv', name: 'SUV' },
      { id: 'cat-luxury', name: 'Luxury' },
      { id: 'cat-sports', name: 'Sports' },
      { id: 'cat-convertible', name: 'Convertible' },
      { id: 'cat-family', name: 'Family' },
      { id: 'cat-ev', name: 'Electric and Hybrid' }
    ];
  }
  const { data, error } = await supabase
    .from('vehicle_categories')
    .select('id, name, slug')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function fetchAllFleetAdmin() {
  if (!isSupabaseReady()) return [];
  const { data, error } = await supabase
    .from('vehicles')
    .select(`
      *,
      vehicle_categories ( id, name ),
      vehicle_images ( id, image_url, is_primary )
    `)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createVehicleAdmin(payload) {
  if (!isSupabaseReady()) throw new Error('Connect Supabase in js/config/env.js first.');

  const slugBase = `${payload.manufacturer}-${payload.model}-${payload.year}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const slug = `${slugBase}-${Date.now().toString().slice(-4)}`;

  const { data, error } = await supabase
    .from('vehicles')
    .insert({
      category_id: payload.categoryId,
      slug,
      name: payload.name.trim(),
      manufacturer: payload.manufacturer.trim(),
      model: payload.model.trim(),
      year: Number(payload.year),
      plate_number: payload.plateNumber?.trim() || null,
      transmission: payload.transmission || 'Automatic',
      fuel_type: payload.fuelType || 'Petrol',
      seats: Number(payload.seats || 5),
      doors: Number(payload.doors || 4),
      luggage_capacity: Number(payload.luggageCapacity || 3),
      description: payload.description?.trim() || `${payload.manufacturer} ${payload.model} (${payload.year})`,
      daily_rate_aed: Number(payload.dailyRateAed),
      weekly_rate_aed: Number(payload.weeklyRateAed || payload.dailyRateAed * 6.2),
      monthly_rate_aed: Number(payload.monthlyRateAed || payload.dailyRateAed * 22),
      security_deposit_aed: Number(payload.securityDepositAed || 1500),
      mileage_allowance_km: Number(payload.mileageAllowanceKm || 250),
      extra_km_charge_aed: Number(payload.extraKmChargeAed || 1.5),
      status: 'available',
      is_available: true,
      is_featured: Boolean(payload.isFeatured),
      is_active: true
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateVehicleStatusAdmin(vehicleId, status) {
  if (!isSupabaseReady()) return;
  const isAvailable = status === 'available';
  const { error } = await supabase
    .from('vehicles')
    .update({
      status,
      is_available: isAvailable,
      updated_at: new Date().toISOString()
    })
    .eq('id', vehicleId);
  if (error) throw error;
}

export async function updateVehicleDailyRateAdmin(vehicleId, dailyRateAed) {
  if (!isSupabaseReady()) return;
  const rate = Number(dailyRateAed);
  const { error } = await supabase
    .from('vehicles')
    .update({
      daily_rate_aed: rate,
      weekly_rate_aed: Math.round(rate * 6.2 * 100) / 100,
      monthly_rate_aed: Math.round(rate * 22 * 100) / 100,
      updated_at: new Date().toISOString()
    })
    .eq('id', vehicleId);
  if (error) throw error;
}

export async function uploadVehiclePhotoAdmin(vehicleId, file) {
  if (!isSupabaseReady()) throw new Error('Supabase not configured.');
  const ext = file.name.split('.').pop();
  const path = `vehicles/${vehicleId}/${Date.now()}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('vehicle-media')
    .upload(path, file, { upsert: false });
  if (upErr) throw upErr;

  const { data: pub } = supabase.storage.from('vehicle-media').getPublicUrl(path);
  const publicUrl = pub?.publicUrl;

  if (publicUrl) {
    await supabase.from('vehicle_images').insert({
      vehicle_id: vehicleId,
      image_url: publicUrl,
      alt_text: file.name,
      is_primary: true,
      sort_order: 0
    });
  }
  return publicUrl;
}

export async function fetchAllBookingsAdmin() {
  if (!isSupabaseReady()) return [];
  const { data, error } = await supabase
    .from('bookings')
    .select(`
      *,
      profiles:customer_id ( full_name, email, phone ),
      vehicles:vehicle_id ( id, name, plate_number ),
      payments ( id, gateway, amount_due_aed, amount_paid_aed, outstanding_balance_aed, status ),
      security_deposits ( id, amount_aed, method, status )
    `)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateBookingStatusAdmin(bookingId, nextStatus, actorId = null) {
  if (!isSupabaseReady()) return;
  const { error } = await supabase
    .from('bookings')
    .update({
      status: nextStatus,
      approved_by: ['Confirmed', 'Awaiting Payment'].includes(nextStatus) ? actorId : undefined,
      updated_at: new Date().toISOString()
    })
    .eq('id', bookingId);
  if (error) throw error;
}

export async function fetchCustomersAdmin() {
  if (!isSupabaseReady()) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchServicesAndCouponsAdmin() {
  if (!isSupabaseReady()) return { services: [], coupons: [] };
  const [svcRes, coupRes] = await Promise.all([
    supabase.from('additional_services').select('*').order('name'),
    supabase.from('coupons').select('*').order('created_at', { ascending: false })
  ]);
  return {
    services: svcRes.data || [],
    coupons: coupRes.data || []
  };
}

export async function upsertServicePriceAdmin(serviceId, priceAed, isActive) {
  if (!isSupabaseReady()) return;
  const { error } = await supabase
    .from('additional_services')
    .update({ price_aed: Number(priceAed), is_active: Boolean(isActive) })
    .eq('id', serviceId);
  if (error) throw error;
}

export async function createCouponAdmin({ code, discountPercent, minDays }) {
  if (!isSupabaseReady()) throw new Error('Supabase not configured.');
  const { error } = await supabase.from('coupons').insert({
    code: code.trim().toUpperCase(),
    discount_percent: Number(discountPercent),
    min_days: Number(minDays || 1),
    is_active: true
  });
  if (error) throw error;
}

export async function recordVehicleInspectionAdmin({
  bookingId,
  vehicleId,
  inspectionStage,
  odometerKm,
  fuelLevelPercent,
  exteriorNotes,
  damagePhotoUrl,
  inspectedBy
}) {
  if (!isSupabaseReady()) throw new Error('Supabase not configured.');
  const photos = damagePhotoUrl ? [damagePhotoUrl.trim()] : [];

  const { error } = await supabase.from('vehicle_inspections').insert({
    booking_id: bookingId,
    vehicle_id: vehicleId,
    inspection_stage: inspectionStage,
    odometer_km: Number(odometerKm),
    fuel_level_percent: Number(fuelLevelPercent),
    exterior_notes: exteriorNotes?.trim() || null,
    damage_photos: photos,
    inspected_by: inspectedBy || null
  });
  if (error) throw error;

  // Sync vehicle odometer and availability upon return vs handover
  const nextVehStatus = inspectionStage === 'return' ? 'available' : 'rented';
  await supabase
    .from('vehicles')
    .update({
      odometer_km: Number(odometerKm),
      status: nextVehStatus,
      is_available: nextVehStatus === 'available',
      updated_at: new Date().toISOString()
    })
    .eq('id', vehicleId);
}

export async function fetchStaffRolesAdmin() {
  if (!isSupabaseReady()) return [];
  const { data, error } = await supabase
    .from('user_roles')
    .select(`
      id,
      role,
      created_at,
      profiles:user_id ( id, full_name, email )
    `)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function assignUserRoleAdmin(userId, role) {
  if (!isSupabaseReady()) throw new Error('Supabase not configured.');
  const { error } = await supabase
    .from('user_roles')
    .upsert({ user_id: userId, role }, { onConflict: 'user_id,role' });
  if (error) throw error;
}