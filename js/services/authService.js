import { supabase, isSupabaseReady } from '../config/supabaseClient.js';

const STAFF_ROLES = ['reservation_staff', 'finance_staff', 'admin', 'super_admin'];

export async function registerCustomer({
  fullName,
  email,
  phone,
  nationality,
  idType,
  idCountry,
  idOrPassport,
  idExpiry,
  licenceNumber,
  licenceCountry,
  password,
  redirectTo
}) {
  if (!isSupabaseReady()) {
    throw new Error('Supabase credentials are not configured yet in js/config/env.js.');
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: redirectTo || `${window.location.origin}/pages/login.html?verified=1`,
      data: {
        full_name: fullName.trim(),
        phone: phone.trim(),
        nationality: nationality?.trim() || null,
        identity_type: idType || null,
        identity_country_issued: idCountry?.trim() || null,
        identity_number: idOrPassport?.trim() || null,
        identity_expiry: idExpiry || null,
        emirates_id_or_passport: idOrPassport?.trim() || null,
        driving_licence_number: licenceNumber?.trim() || null,
        driving_licence_country_issued: licenceCountry?.trim() || null
      }
    }
  });

  if (error) throw error;

  // Enrich profile fields when session is immediately active
  if (data?.user && data?.session) {
    await supabase
      .from('profiles')
      .update({
        nationality: nationality?.trim() || null,
        emirates_id_or_passport: idOrPassport?.trim() || null,
        identity_type: idType || null,
        identity_country_issued: idCountry?.trim() || null,
        identity_number: idOrPassport?.trim() || null,
        identity_expiry: idExpiry || null,
        driving_licence_number: licenceNumber?.trim() || null,
        driving_licence_country_issued: licenceCountry?.trim() || null
      })
      .eq('id', data.user.id);
  }

  return data;
}

export async function uploadRegistrationDocuments(userId, documents) {
  if (!isSupabaseReady()) {
    throw new Error('Supabase is not configured.');
  }

  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  for (const { documentType, file } of documents) {
    if (!allowedTypes.has(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error('Choose a JPG, PNG, or WebP image up to 5 MB.');
    }

    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const storagePath = `${userId}/${documentType}-${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from('customer-documents')
      .upload(storagePath, file, { upsert: false, contentType: file.type });

    if (uploadError) throw uploadError;

    const { error: recordError } = await supabase.from('customer_documents').insert({
      customer_id: userId,
      document_type: documentType,
      storage_path: storagePath,
      verification_status: 'pending'
    });

    if (recordError) throw recordError;
  }
}

export async function loginUser({ email, password }) {
  if (!isSupabaseReady()) {
    throw new Error('Supabase credentials are not configured yet in js/config/env.js.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if (error) throw error;

  const roles = await fetchUserRoles(data.user.id);
  return {
    session: data.session,
    user: data.user,
    roles,
    isStaff: roles.some((r) => STAFF_ROLES.includes(r))
  };
}

export async function sendPasswordReset(email, redirectTo) {
  if (!isSupabaseReady()) {
    throw new Error('Supabase credentials are not configured yet in js/config/env.js.');
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: redirectTo || `${window.location.origin}/pages/login.html?reset=1`
  });

  if (error) throw error;
  return true;
}

export async function updateUserPassword(newPassword) {
  if (!isSupabaseReady()) {
    throw new Error('Supabase credentials are not configured yet in js/config/env.js.');
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return true;
}

export async function logoutUser(redirectUrl = '../index.html') {
  if (isSupabaseReady()) {
    await supabase.auth.signOut();
  }
  window.location.href = redirectUrl;
}

export async function getCurrentUserContext() {
  if (!isSupabaseReady()) return null;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const [profileRes, roles] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
    fetchUserRoles(session.user.id)
  ]);

  return {
    session,
    user: session.user,
    profile: profileRes.data || null,
    roles,
    isStaff: roles.some((r) => STAFF_ROLES.includes(r))
  };
}

export async function fetchUserRoles(userId) {
  if (!isSupabaseReady() || !userId) return ['customer'];

  const { data, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId);

  if (error || !data || data.length === 0) return ['customer'];
  return data.map((row) => row.role);
}

export async function requireAuth({ redirectLogin = '../pages/login.html', staffOnly = false } = {}) {
  const context = await getCurrentUserContext();
  if (!context) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = `${redirectLogin}?next=${next}`;
    return null;
  }

  if (staffOnly && !context.isStaff) {
    window.location.href = '../portal/dashboard.html';
    return null;
  }

  return context;
}