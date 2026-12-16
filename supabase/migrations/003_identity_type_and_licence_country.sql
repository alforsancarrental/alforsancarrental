ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS driving_licence_country_issued TEXT;

UPDATE public.profiles
SET identity_type = 'id'
WHERE identity_type = 'emirates_id';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_identity_type_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_identity_type_check
  CHECK (identity_type IN ('passport', 'id'));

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
