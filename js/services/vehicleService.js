import { supabase, isSupabaseReady } from '../config/supabaseClient.js';

export const VEHICLE_CATEGORIES = [
  'Economy',
  'Sedan',
  'SUV',
  'Luxury',
  'Sports',
  'Convertible',
  'Family',
  'Electric and Hybrid'
];

// Fallback catalog used ONLY until Stage 5 Supabase credentials are added to js/config/env.js
const PREVIEW_CATALOG = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    slug: 'alforsan-city-compact-2026',
    name: 'Compact City Hatchback',
    manufacturer: 'Apex Motors',
    model: 'Urbanite S',
    year: 2026,
    category: 'Economy',
    transmission: 'Automatic',
    fuel_type: 'Petrol',
    seats: 5,
    doors: 4,
    luggage_capacity: 2,
    description: 'Agile, fuel-efficient city hatchback ideal for daily Dubai and Sharjah commutes with easy parking and Apple CarPlay.',
    daily_rate_aed: 145,
    weekly_rate_aed: 890,
    monthly_rate_aed: 2850,
    security_deposit_aed: 1000,
    insurance_details: 'Comprehensive UAE Standard Insurance included; CDW Full Cover upgrade available.',
    mileage_allowance_km: 250,
    extra_km_charge_aed: 0.75,
    is_available: true,
    is_featured: false,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    slug: 'alforsan-executive-saloon-2026',
    name: 'Executive Business Saloon',
    manufacturer: 'Aurelia',
    model: 'E350 Line',
    year: 2026,
    category: 'Sedan',
    transmission: 'Automatic',
    fuel_type: 'Hybrid',
    seats: 5,
    doors: 4,
    luggage_capacity: 3,
    description: 'Refined business sedan combining quiet hybrid efficiency, adaptive cruise control, and executive rear legroom.',
    daily_rate_aed: 340,
    weekly_rate_aed: 2100,
    monthly_rate_aed: 6900,
    security_deposit_aed: 2000,
    insurance_details: 'Comprehensive Insurance included; Super CDW zero-excess option available.',
    mileage_allowance_km: 250,
    extra_km_charge_aed: 1.5,
    is_available: true,
    is_featured: false,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    slug: 'alforsan-fullsize-suv-2026',
    name: 'Executive Full-Size SUV',
    manufacturer: 'Monarch',
    model: 'V8 Platinum',
    year: 2026,
    category: 'SUV',
    transmission: 'Automatic',
    fuel_type: 'Petrol',
    seats: 7,
    doors: 5,
    luggage_capacity: 5,
    description: 'Commanding 7-seat luxury SUV engineered for Sheikh Zayed Road cruising, family trips, and VIP airport transfers.',
    daily_rate_aed: 650,
    weekly_rate_aed: 4100,
    monthly_rate_aed: 13500,
    security_deposit_aed: 3500,
    insurance_details: 'Comprehensive Insurance included with 24/7 UAE roadside recovery.',
    mileage_allowance_km: 250,
    extra_km_charge_aed: 2.5,
    is_available: true,
    is_featured: true,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    slug: 'alforsan-prestige-luxury-2026',
    name: 'Prestige Flagship Saloon',
    manufacturer: 'Sovereign',
    model: 'LWB First Class',
    year: 2026,
    category: 'Luxury',
    transmission: 'Automatic',
    fuel_type: 'Hybrid',
    seats: 5,
    doors: 4,
    luggage_capacity: 4,
    description: 'Long-wheelbase flagship limousine offering reclining Nappa leather seats, ambient cabin lighting, and optional chauffeur.',
    daily_rate_aed: 890,
    weekly_rate_aed: 5600,
    monthly_rate_aed: 18500,
    security_deposit_aed: 5000,
    insurance_details: 'Executive Comprehensive Cover included; Full Zero-Liability CDW optional.',
    mileage_allowance_km: 200,
    extra_km_charge_aed: 4.0,
    is_available: true,
    is_featured: true,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    slug: 'alforsan-aero-gt-coupe-2026',
    name: 'Aero GT Performance Coupe',
    manufacturer: 'Veloce',
    model: 'GT-R Track',
    year: 2026,
    category: 'Sports',
    transmission: 'Automatic',
    fuel_type: 'Petrol',
    seats: 2,
    doors: 2,
    luggage_capacity: 2,
    description: 'Twin-turbocharged grand tourer delivering razor-sharp handling, active exhaust acoustics, and carbon interior trim.',
    daily_rate_aed: 1150,
    weekly_rate_aed: 7200,
    monthly_rate_aed: 24000,
    security_deposit_aed: 6000,
    insurance_details: 'Sports Comprehensive Policy (Driver 25+ required).',
    mileage_allowance_km: 200,
    extra_km_charge_aed: 5.0,
    is_available: true,
    is_featured: true,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    slug: 'alforsan-coastal-cabriolet-2026',
    name: 'Coastal Grand Cabriolet',
    manufacturer: 'Veloce',
    model: 'Spider S',
    year: 2026,
    category: 'Convertible',
    transmission: 'Automatic',
    fuel_type: 'Petrol',
    seats: 4,
    doors: 2,
    luggage_capacity: 2,
    description: 'Retractable acoustic soft-top convertible crafted for Jumeirah coastal drives and evening boulevard arrivals.',
    daily_rate_aed: 780,
    weekly_rate_aed: 4900,
    monthly_rate_aed: 16200,
    security_deposit_aed: 4500,
    insurance_details: 'Comprehensive Insurance included; Super CDW upgrade available.',
    mileage_allowance_km: 220,
    extra_km_charge_aed: 3.5,
    is_available: true,
    is_featured: false,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    slug: 'alforsan-family-tourer-mpv-2026',
    name: 'Grand 8-Seat Family Tourer',
    manufacturer: 'Horizon',
    model: 'Voyager XL',
    year: 2026,
    category: 'Family',
    transmission: 'Automatic',
    fuel_type: 'Petrol',
    seats: 8,
    doors: 5,
    luggage_capacity: 6,
    description: 'Spacious three-row MPV with dual sliding power doors, rear climate zones, and ISOFIX child-seat anchors.',
    daily_rate_aed: 420,
    weekly_rate_aed: 2650,
    monthly_rate_aed: 8600,
    security_deposit_aed: 2000,
    insurance_details: 'Comprehensive Family Protection Insurance included.',
    mileage_allowance_km: 250,
    extra_km_charge_aed: 1.5,
    is_available: true,
    is_featured: false,
    images: []
  },
  {
    id: '11111111-1111-4111-8111-111111111108',
    slug: 'alforsan-volt-ev-crossover-2026',
    name: 'Volt Long-Range EV Crossover',
    manufacturer: 'Electra',
    model: 'EQ90 Dual Motor',
    year: 2026,
    category: 'Electric and Hybrid',
    transmission: 'Automatic',
    fuel_type: 'Electric',
    seats: 5,
    doors: 5,
    luggage_capacity: 4,
    description: 'All-electric dual-motor crossover with 560 km WLTP range, panoramic glass roof, and UAE fast-charging adapter.',
    daily_rate_aed: 490,
    weekly_rate_aed: 3100,
    monthly_rate_aed: 9900,
    security_deposit_aed: 2500,
    insurance_details: 'Comprehensive EV Insurance + Battery Roadside Support included.',
    mileage_allowance_km: 250,
    extra_km_charge_aed: 1.75,
    is_available: false,
    is_featured: false,
    images: []
  }
];

function normalizeVehicle(row) {
  const sortedImages = Array.isArray(row.vehicle_images)
    ? [...row.vehicle_images].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    : row.images || [];

  return {
    ...row,
    category_name: row.vehicle_categories?.name || row.category || 'Sedan',
    images: sortedImages
  };
}

export function getPreviewVehicles() {
  return PREVIEW_CATALOG.map(normalizeVehicle);
}

export async function fetchVehicles(filters = {}) {
  let vehicles = [];

  if (isSupabaseReady()) {
    let query = supabase
      .from('vehicles')
      .select(`
        *,
        vehicle_categories ( id, name, slug ),
        vehicle_images ( id, image_url, is_primary, sort_order )
      `)
      .eq('is_active', true);

    if (filters.onlyAvailable) {
      query = query.eq('is_available', true);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Supabase fetchVehicles error:', error.message);
      vehicles = getPreviewVehicles();
    } else {
      vehicles = (data || []).map(normalizeVehicle);
    }
  } else {
    vehicles = getPreviewVehicles();
  }

  return applyClientFilters(vehicles, filters);
}

export async function fetchVehicleById(idOrSlug) {
  if (!idOrSlug) return null;

  if (isSupabaseReady()) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idOrSlug);
    const column = isUuid ? 'id' : 'slug';

    const { data, error } = await supabase
      .from('vehicles')
      .select(`
        *,
        vehicle_categories ( id, name, slug ),
        vehicle_images ( id, image_url, is_primary, sort_order )
      `)
      .eq(column, idOrSlug)
      .maybeSingle();

    if (!error && data) {
      return normalizeVehicle(data);
    }
  }

  const found = PREVIEW_CATALOG.find((v) => v.id === idOrSlug || v.slug === idOrSlug);
  return found ? normalizeVehicle(found) : null;
}

function applyClientFilters(list, filters) {
  let result = [...list];

  if (filters.category && filters.category !== 'ALL') {
    result = result.filter(
      (v) => v.category_name.toLowerCase() === filters.category.toLowerCase()
    );
  }

  if (filters.maxPrice && Number(filters.maxPrice) > 0) {
    result = result.filter((v) => Number(v.daily_rate_aed) <= Number(filters.maxPrice));
  }

  if (filters.minSeats && Number(filters.minSeats) > 0) {
    result = result.filter((v) => Number(v.seats) >= Number(filters.minSeats));
  }

  if (filters.transmission && filters.transmission !== 'ALL') {
    result = result.filter(
      (v) => v.transmission.toLowerCase() === filters.transmission.toLowerCase()
    );
  }

  if (filters.onlyAvailable) {
    result = result.filter((v) => Boolean(v.is_available));
  }

  if (filters.search && filters.search.trim() !== '') {
    const term = filters.search.trim().toLowerCase();
    result = result.filter(
      (v) =>
        v.name.toLowerCase().includes(term) ||
        v.manufacturer.toLowerCase().includes(term) ||
        v.model.toLowerCase().includes(term) ||
        v.category_name.toLowerCase().includes(term)
    );
  }

  switch (filters.sortBy) {
    case 'price_asc':
      result.sort((a, b) => Number(a.daily_rate_aed) - Number(b.daily_rate_aed));
      break;
    case 'price_desc':
      result.sort((a, b) => Number(b.daily_rate_aed) - Number(a.daily_rate_aed));
      break;
    case 'year_desc':
      result.sort((a, b) => Number(b.year) - Number(a.year));
      break;
    default:
      result.sort((a, b) => Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)));
      break;
  }

  return result;
}