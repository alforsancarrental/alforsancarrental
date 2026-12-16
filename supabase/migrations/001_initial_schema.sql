-- ============================================================================
-- ALFORSAN CAR RENTAL - COMPLETE SUPABASE POSTGRESQL SCHEMA (STAGE 5)
-- Includes all 21 core tables, double-booking exclusion constraints, RLS,
-- storage policies, triggers, and initial UAE seed data.
-- ============================================================================

-- 0. Required Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ============================================================================
-- 1. PROFILES & ROLE-BASED ACCESS CONTROL (RBAC)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  nationality TEXT,
  emirates_id_or_passport TEXT,
  identity_type TEXT CHECK (identity_type IN ('passport', 'id')),
  identity_country_issued TEXT,
  identity_number TEXT,
  identity_expiry DATE,
  driving_licence_number TEXT,
  driving_licence_country_issued TEXT,
  driving_licence_expiry DATE,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ar')),
  preferred_currency TEXT NOT NULL DEFAULT 'AED' CHECK (preferred_currency IN ('AED', 'USD', 'EUR', 'GBP', 'IQD')),
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('customer', 'reservation_staff', 'finance_staff', 'admin', 'super_admin')),
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  assigned_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role)
);

-- Security-definer helper for fast, recursion-safe RLS role checks
CREATE OR REPLACE FUNCTION public.has_staff_role(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = ANY(allowed_roles)
  );
$$;

-- Trigger to auto-create profile + default 'customer' role upon Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.profiles (
    id, full_name, email, phone, nationality, emirates_id_or_passport,
    identity_type, identity_country_issued, identity_number, identity_expiry,
    driving_licence_number, driving_licence_country_issued
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NEW.raw_user_meta_data->>'phone',
    NEW.raw_user_meta_data->>'nationality',
    NEW.raw_user_meta_data->>'emirates_id_or_passport',
    NULLIF(NEW.raw_user_meta_data->>'identity_type', ''),
    NEW.raw_user_meta_data->>'identity_country_issued',
    NEW.raw_user_meta_data->>'identity_number',
    NULLIF(NEW.raw_user_meta_data->>'identity_expiry', '')::DATE,
    NEW.raw_user_meta_data->>'driving_licence_number',
    NEW.raw_user_meta_data->>'driving_licence_country_issued'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. FLEET, CATEGORIES, IMAGES & LOCATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.vehicle_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  name_ar TEXT,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_ar TEXT,
  city TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'UAE',
  location_type TEXT NOT NULL CHECK (location_type IN ('airport', 'branch', 'hotel_zone', 'international')),
  delivery_fee_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.vehicle_categories(id) ON DELETE RESTRICT,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_ar TEXT,
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  year INT NOT NULL CHECK (year >= 2018 AND year <= 2030),
  plate_number TEXT UNIQUE,
  transmission TEXT NOT NULL CHECK (transmission IN ('Automatic', 'Manual')),
  fuel_type TEXT NOT NULL CHECK (fuel_type IN ('Petrol', 'Diesel', 'Hybrid', 'Electric')),
  seats INT NOT NULL CHECK (seats >= 2 AND seats <= 15),
  doors INT NOT NULL CHECK (doors >= 2 AND doors <= 6),
  luggage_capacity INT NOT NULL DEFAULT 2,
  description TEXT,
  description_ar TEXT,
  daily_rate_aed NUMERIC(10, 2) NOT NULL CHECK (daily_rate_aed > 0),
  weekly_rate_aed NUMERIC(10, 2) NOT NULL CHECK (weekly_rate_aed > 0),
  monthly_rate_aed NUMERIC(10, 2) NOT NULL CHECK (monthly_rate_aed > 0),
  security_deposit_aed NUMERIC(10, 2) NOT NULL DEFAULT 1500.00,
  insurance_details TEXT,
  mileage_allowance_km INT NOT NULL DEFAULT 250,
  extra_km_charge_aed NUMERIC(10, 2) NOT NULL DEFAULT 1.50,
  odometer_km INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'rented', 'maintenance', 'inactive')),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vehicle_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  alt_text TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. PRICING RULES, ADDITIONAL SERVICES & COUPONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.additional_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_ar TEXT,
  pricing_type TEXT NOT NULL CHECK (pricing_type IN ('flat', 'per_day')),
  price_aed NUMERIC(10, 2) NOT NULL CHECK (price_aed >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category_id UUID REFERENCES public.vehicle_categories(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  multiplier NUMERIC(5, 3) NOT NULL DEFAULT 1.000,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  discount_percent NUMERIC(5, 2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
  min_days INT NOT NULL DEFAULT 1,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  max_uses INT,
  used_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. BOOKINGS, DOUBLE-BOOKING PREVENTION & EXTRAS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference TEXT UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  pickup_location_id UUID REFERENCES public.locations(id),
  return_location_id UUID REFERENCES public.locations(id),
  pickup_location_label TEXT NOT NULL,
  return_location_label TEXT NOT NULL,
  pickup_at TIMESTAMPTZ NOT NULL,
  return_at TIMESTAMPTZ NOT NULL,
  rental_period TSRANGE GENERATED ALWAYS AS (tsrange(pickup_at AT TIME ZONE 'UTC', return_at AT TIME ZONE 'UTC', '[)')) STORED,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('instant', 'request')),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (
    status IN (
      'Pending',
      'Awaiting Approval',
      'Awaiting Payment',
      'Confirmed',
      'Active',
      'Completed',
      'Cancelled',
      'Rejected'
    )
  ),
  rental_days INT NOT NULL CHECK (rental_days >= 1),
  base_rental_aed NUMERIC(10, 2) NOT NULL,
  discount_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  addons_total_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  delivery_fee_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  vat_amount_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  total_amount_aed NUMERIC(10, 2) NOT NULL,
  security_deposit_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  display_currency TEXT NOT NULL DEFAULT 'AED',
  flight_number TEXT,
  customer_notes TEXT,
  admin_notes TEXT,
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_booking_dates CHECK (return_at > pickup_at),
  -- Database-level exclusion constraint: prevents overlapping reservations on the same vehicle
  CONSTRAINT prevent_double_booking EXCLUDE USING GIST (
    vehicle_id WITH =,
    rental_period WITH &&
  ) WHERE (status IN ('Awaiting Approval', 'Awaiting Payment', 'Confirmed', 'Active'))
);

CREATE TABLE IF NOT EXISTS public.booking_extras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.additional_services(id) ON DELETE SET NULL,
  service_name TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  unit_price_aed NUMERIC(10, 2) NOT NULL,
  total_price_aed NUMERIC(10, 2) NOT NULL
);

-- ============================================================================
-- 5. PAYMENTS, TRANSACTIONS & SEPARATE SECURITY DEPOSITS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  gateway TEXT NOT NULL CHECK (
    gateway IN (
      'stripe',
      'telr',
      'paytabs',
      'network_international',
      'amazon_payment_services',
      'apple_pay',
      'google_pay',
      'cash_pickup',
      'card_terminal_pickup',
      'bank_transfer',
      'payment_link'
    )
  ),
  payment_arrangement TEXT NOT NULL DEFAULT 'full_online' CHECK (
    payment_arrangement IN ('full_online', 'advance_payment', 'remaining_at_pickup', 'pay_at_pickup', 'bank_transfer')
  ),
  amount_due_aed NUMERIC(10, 2) NOT NULL,
  amount_paid_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  outstanding_balance_aed NUMERIC(10, 2) GENERATED ALWAYS AS (GREATEST(0, amount_due_aed - amount_paid_aed)) STORED,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partially_paid', 'paid', 'refunded', 'failed')),
  receipt_number TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  gateway_reference TEXT,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('charge', 'advance', 'balance', 'refund')),
  amount_aed NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'AED',
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.security_deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID UNIQUE NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount_aed NUMERIC(10, 2) NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('card_preauth', 'bank_hold', 'cash_deposit', 'corporate_waiver')),
  gateway_auth_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'held', 'partially_captured', 'released', 'voided')),
  deduction_amount_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  deduction_reason TEXT,
  released_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. CUSTOMER DOCUMENTS, INSPECTIONS, MAINTENANCE & AGREEMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customer_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('driving_licence_front', 'driving_licence_back', 'id_front', 'id_back', 'id', 'emirates_id', 'passport', 'idp')),
  storage_path TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  rejection_reason TEXT,
  verified_by UUID REFERENCES public.profiles(id),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vehicle_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  inspection_stage TEXT NOT NULL CHECK (inspection_stage IN ('handover', 'return')),
  odometer_km INT NOT NULL,
  fuel_level_percent INT NOT NULL CHECK (fuel_level_percent >= 0 AND fuel_level_percent <= 100),
  exterior_notes TEXT,
  interior_notes TEXT,
  damage_photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  inspected_by UUID REFERENCES public.profiles(id),
  inspected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.maintenance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  description TEXT,
  cost_aed NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rental_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID UNIQUE NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  agreement_number TEXT UNIQUE NOT NULL,
  terms_version TEXT NOT NULL DEFAULT 'v1.0-UAE',
  signed_by_customer BOOLEAN NOT NULL DEFAULT FALSE,
  signed_at TIMESTAMPTZ,
  pdf_storage_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. NOTIFICATIONS, COMPANY SETTINGS & AUDIT LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'in_app')),
  event_type TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT,
  message_body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.company_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. PERFORMANCE INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_vehicles_category ON public.vehicles(category_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_available ON public.vehicles(is_available, is_active);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON public.bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_vehicle ON public.bookings(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON public.bookings(status);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON public.payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_table, entity_id);

-- ============================================================================
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.additional_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rental_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Public Read Catalog Tables
CREATE POLICY "Public read categories" ON public.vehicle_categories FOR SELECT USING (TRUE);
CREATE POLICY "Public read locations" ON public.locations FOR SELECT USING (is_active = TRUE);
CREATE POLICY "Public read active vehicles" ON public.vehicles FOR SELECT USING (is_active = TRUE);
CREATE POLICY "Public read vehicle images" ON public.vehicle_images FOR SELECT USING (TRUE);
CREATE POLICY "Public read active services" ON public.additional_services FOR SELECT USING (is_active = TRUE);
CREATE POLICY "Public read active pricing rules" ON public.pricing_rules FOR SELECT USING (is_active = TRUE);

-- Staff Full Fleet & Config Management
CREATE POLICY "Staff manage vehicles" ON public.vehicles FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Staff manage vehicle images" ON public.vehicle_images FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Staff manage services" ON public.additional_services FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin']));
CREATE POLICY "Staff manage pricing rules" ON public.pricing_rules FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));
CREATE POLICY "Staff manage coupons" ON public.coupons FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin']));

-- Profiles & Roles
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff', 'finance_staff']));
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE
  USING (auth.uid() = id);
CREATE POLICY "Users read own roles" ON public.user_roles FOR SELECT
  USING (auth.uid() = user_id OR public.has_staff_role(ARRAY['admin', 'super_admin']));
CREATE POLICY "Admins manage roles" ON public.user_roles FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin']));

-- Bookings & Extras
CREATE POLICY "Customers read own bookings" ON public.bookings FOR SELECT
  USING (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff', 'finance_staff']));
CREATE POLICY "Customers create own bookings" ON public.bookings FOR INSERT
  WITH CHECK (auth.uid() = customer_id);
CREATE POLICY "Customers request cancel or staff update bookings" ON public.bookings FOR UPDATE
  USING (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Read booking extras" ON public.booking_extras FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND (b.customer_id = auth.uid() OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff', 'finance_staff']))
    )
  );
CREATE POLICY "Insert booking extras" ON public.booking_extras FOR INSERT
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid())
  );

-- Financial & Deposit Records
CREATE POLICY "Read own payments" ON public.payments FOR SELECT
  USING (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));
CREATE POLICY "Create initial payment record" ON public.payments FOR INSERT
  WITH CHECK (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));
CREATE POLICY "Finance manage payments" ON public.payments FOR UPDATE
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));
CREATE POLICY "Read own transactions" ON public.payment_transactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.id = payment_id
        AND (p.customer_id = auth.uid() OR public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']))
    )
  );
CREATE POLICY "Read own security deposits" ON public.security_deposits FOR SELECT
  USING (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));
CREATE POLICY "Create initial deposit record" ON public.security_deposits FOR INSERT
  WITH CHECK (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));
CREATE POLICY "Finance manage deposits" ON public.security_deposits FOR UPDATE
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'finance_staff']));

-- Private Customer Documents & Agreements
CREATE POLICY "Customers manage own documents" ON public.customer_documents FOR ALL
  USING (auth.uid() = customer_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Read own rental agreements" ON public.rental_agreements FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND (b.customer_id = auth.uid() OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']))
    )
  );

-- Fleet Operations, Notifications, Settings & Audit Logs
CREATE POLICY "Staff manage inspections" ON public.vehicle_inspections FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Staff manage maintenance" ON public.maintenance_records FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT
  USING (auth.uid() = user_id OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));
CREATE POLICY "Public read company settings" ON public.company_settings FOR SELECT USING (TRUE);
CREATE POLICY "Admins update company settings" ON public.company_settings FOR ALL
  USING (public.has_staff_role(ARRAY['admin', 'super_admin']));
CREATE POLICY "Admins read audit logs" ON public.audit_logs FOR SELECT
  USING (public.has_staff_role(ARRAY['admin', 'super_admin']));

-- ============================================================================
-- 10. PRIVATE STORAGE BUCKET FOR CUSTOMER DOCUMENTS (LICENCES & PASSPORTS)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('customer-documents', 'customer-documents', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('vehicle-media', 'vehicle-media', TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Customers upload own private docs" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'customer-documents' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Customers and staff view private docs" ON storage.objects FOR SELECT
  USING (
    bucket_id = 'customer-documents'
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']))
  );

CREATE POLICY "Public view vehicle media" ON storage.objects FOR SELECT
  USING (bucket_id = 'vehicle-media');

CREATE POLICY "Staff upload vehicle media" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'vehicle-media' AND public.has_staff_role(ARRAY['admin', 'super_admin', 'reservation_staff']));

-- ============================================================================
-- 11. SEED DATA (CATEGORIES, UAE LOCATIONS, SERVICES, SETTINGS & FLEET)
-- ============================================================================
INSERT INTO public.vehicle_categories (name, name_ar, slug, sort_order) VALUES
  ('Economy', 'اقتصادية', 'economy', 1),
  ('Sedan', 'سيدان', 'sedan', 2),
  ('SUV', 'دفع رباعي', 'suv', 3),
  ('Luxury', 'فاخرة', 'luxury', 4),
  ('Sports', 'رياضية', 'sports', 5),
  ('Convertible', 'كشف', 'convertible', 6),
  ('Family', 'عائلية', 'family', 7),
  ('Electric and Hybrid', 'كهربائية وهجينة', 'electric-and-hybrid', 8)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.locations (name, name_ar, city, country, location_type, delivery_fee_aed) VALUES
  ('Dubai International Airport (DXB)', 'مطار دبي الدولي', 'Dubai', 'UAE', 'airport', 100.00),
  ('Dubai Downtown / Business Bay', 'وسط مدينة دبي', 'Dubai', 'UAE', 'branch', 0.00),
  ('Sharjah International Airport (SHJ)', 'مطار الشارقة الدولي', 'Sharjah', 'UAE', 'airport', 75.00),
  ('Abu Dhabi Zayed Int''l (AUH)', 'مطار زايد الدولي أبوظبي', 'Abu Dhabi', 'UAE', 'airport', 150.00),
  ('Abu Dhabi Corniche / Al Maryah', 'كورنيش أبوظبي', 'Abu Dhabi', 'UAE', 'branch', 50.00)
ON CONFLICT DO NOTHING;

INSERT INTO public.additional_services (code, name, name_ar, pricing_type, price_aed) VALUES
  ('airport_delivery', 'Airport Delivery & Collection', 'توصيل واستلام المطار', 'flat', 100.00),
  ('hotel_home_delivery', 'Hotel / Home Delivery', 'توصيل الفندق أو المنزل', 'flat', 75.00),
  ('additional_driver', 'Additional Authorized Driver', 'سائق إضافي معتمد', 'per_day', 35.00),
  ('child_seat', 'ISOFIX Child Safety Seat', 'مقعد أطفال', 'per_day', 25.00),
  ('gps_nav', 'Dedicated GPS Navigation Unit', 'نظام ملاحة GPS', 'per_day', 20.00),
  ('super_cdw', 'Super CDW Zero-Excess Insurance Upgrade', 'تأمين شامل بدون تحمل', 'per_day', 65.00),
  ('chauffeur', 'Professional Licensed Chauffeur', 'سائق خاص مرخص', 'per_day', 350.00)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.company_settings (key, value) VALUES
  ('vat_rate', '{"rate": 0.05, "label": "UAE VAT 5%"}'::jsonb),
  ('currencies', '{"base": "AED", "rates": {"AED": 1, "USD": 0.2723, "EUR": 0.2510, "GBP": 0.2145, "IQD": 356.5}}'::jsonb),
  ('contact', '{"whatsapp": "971500000000", "email": "reservations@alforsanrental.com"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Seed 4 representative fleet vehicles linked to categories
INSERT INTO public.vehicles (
  category_id, slug, name, name_ar, manufacturer, model, year, plate_number,
  transmission, fuel_type, seats, doors, luggage_capacity, description,
  daily_rate_aed, weekly_rate_aed, monthly_rate_aed, security_deposit_aed,
  insurance_details, mileage_allowance_km, extra_km_charge_aed, is_featured
)
SELECT
  c.id,
  v.slug, v.name, v.name_ar, v.manufacturer, v.model, v.year, v.plate_number,
  v.transmission, v.fuel_type, v.seats, v.doors, v.luggage_capacity, v.description,
  v.daily_rate, v.weekly_rate, v.monthly_rate, v.deposit,
  v.insurance, v.mileage, v.extra_km, v.featured
FROM (
  VALUES
    ('economy', 'alforsan-city-compact-2026', 'Compact City Hatchback', 'هاتشباك اقتصادية', 'Apex Motors', 'Urbanite S', 2026, 'DXB-A-10421', 'Automatic', 'Petrol', 5, 4, 2, 'Agile fuel-efficient hatchback for city mobility.', 145, 890, 2850, 1000, 'Comprehensive UAE Standard Insurance included.', 250, 0.75, FALSE),
    ('suv', 'alforsan-fullsize-suv-2026', 'Executive Full-Size SUV', 'دفع رباعي تنفيذي', 'Monarch', 'V8 Platinum', 2026, 'DXB-B-88210', 'Automatic', 'Petrol', 7, 5, 5, 'Commanding 7-seat luxury SUV for VIP transfers and family journeys.', 650, 4100, 13500, 3500, 'Comprehensive Insurance + 24/7 UAE roadside support.', 250, 2.50, TRUE),
    ('luxury', 'alforsan-prestige-luxury-2026', 'Prestige Flagship Saloon', 'سيدان فاخرة', 'Sovereign', 'LWB First Class', 2026, 'AUH-1-50912', 'Automatic', 'Hybrid', 5, 4, 4, 'Long-wheelbase flagship limousine with Nappa leather cabin.', 890, 5600, 18500, 5000, 'Executive Comprehensive Cover included.', 200, 4.00, TRUE),
    ('sports', 'alforsan-aero-gt-coupe-2026', 'Aero GT Performance Coupe', 'كوبيه رياضية', 'Veloce', 'GT-R Track', 2026, 'SHJ-2-77401', 'Automatic', 'Petrol', 2, 2, 2, 'Twin-turbocharged grand tourer engineered for performance.', 1150, 7200, 24000, 6000, 'Sports Comprehensive Policy (Driver 25+ required).', 200, 5.00, TRUE)
) AS v(cat_slug, slug, name, name_ar, manufacturer, model, year, plate_number, transmission, fuel_type, seats, doors, luggage_capacity, description, daily_rate, weekly_rate, monthly_rate, deposit, insurance, mileage, extra_km, featured)
JOIN public.vehicle_categories c ON c.slug = v.cat_slug
ON CONFLICT (slug) DO NOTHING;