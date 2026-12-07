/**
 * Feature flags. Production default: mock data OFF.
 * Canonical gate is NEXT_PUBLIC_USE_MOCK_DATA === 'true' (security #19).
 */

export { isExplicitMockDataEnabled as isMockDataEnabled } from './security/mock-mode';

/** B2C patient space (/patient, /api/patient). Hidden unless explicitly enabled (closed pilot). */
export function isPatientB2CEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PATIENT_B2C_ENABLED === 'true';
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
