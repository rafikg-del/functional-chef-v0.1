/** Path helpers for the B2C `/patient` tunnel (middleware + tests). */

export function isPatientPath(pathname: string): boolean {
  return pathname === '/patient' || pathname.startsWith('/patient/');
}

export function isPatientApiPath(pathname: string): boolean {
  return pathname === '/api/patient' || pathname.startsWith('/api/patient/');
}

/** True when the B2C space is disabled and this path (page or API) must 404. */
export function isPatientPathBlocked(pathname: string, enabled: boolean): boolean {
  return !enabled && (isPatientPath(pathname) || isPatientApiPath(pathname));
}

function stripTrailingSlash(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.replace(/\/+$/, '');
  }
  return pathname;
}

export function isPublicPatientPath(pathname: string): boolean {
  const normalized = stripTrailingSlash(pathname);
  return normalized === '/patient' || normalized === '/patient/auth';
}

export function isProtectedPatientPath(pathname: string): boolean {
  return isPatientPath(pathname) && !isPublicPatientPath(pathname);
}

export function patientAuthRedirectPath(from: string): string {
  return `/patient/auth?next=${encodeURIComponent(from)}`;
}

/** 401 → login. 403 is a role mismatch and must not bounce back to auth. */
export function redirectForPatientApiStatus(
  status: number,
  from: string
): string | null {
  if (status === 401) return patientAuthRedirectPath(from);
  return null;
}

export function safeInternalPath(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('://')) return fallback;
  return raw;
}
