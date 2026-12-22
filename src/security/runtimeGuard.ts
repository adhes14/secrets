export function isEmbeddedInFrame(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.self !== window.top;
  } catch {
    // Accessing window.top throws a SecurityError when embedded in a cross-origin frame.
    return true;
  }
}

export function isRunningInInsecureContext(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (typeof window.isSecureContext === 'boolean') {
    return !window.isSecureContext;
  }
  return false;
}

const EXPLICIT_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Reject protocol-relative URLs (e.g. //evil.example) unless normalized explicitly? Better to reject ambiguous ones
  // or treat only explicit http(s) or bare hostnames.
  if (trimmed.startsWith('//')) {
    return null;
  }

  const candidate = EXPLICIT_SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  if (!parsed.hostname) {
    return null;
  }

  return parsed.toString();
}
