// Public client configuration (NEVER place Supabase service_role keys here)
export const APP_CONFIG = {
  COMPANY_NAME: 'ALFORSAN',
  DEFAULT_CURRENCY: 'AED',
  SUPPORTED_CURRENCIES: {
    AED: { symbol: 'AED', rate: 1.0, decimals: 0 },
    USD: { symbol: '$', rate: 0.2723, decimals: 2 },
    EUR: { symbol: '€', rate: 0.2510, decimals: 2 },
    GBP: { symbol: '£', rate: 0.2145, decimals: 2 },
    IQD: { symbol: 'IQD', rate: 356.5, decimals: 0 }
  },
  WHATSAPP_NUMBER: '971500000000',
  SUPPORT_EMAIL: 'reservations@alforsanrental.com',
  // Replace with your actual Supabase Project URL and Public Anon Key in Stage 5
  SUPABASE_URL: 'https://rjjcdjxqweipkwinkgmd.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_u0f-T0Aox03DrDQXUEokgg_W_jY0ljY'
};