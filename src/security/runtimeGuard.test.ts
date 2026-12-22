// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  isEmbeddedInFrame,
  isRunningInInsecureContext,
  sanitizeExternalUrl,
} from './runtimeGuard';

describe('runtimeGuard', () => {
  const originalTop = Object.getOwnPropertyDescriptor(window, 'top');
  const originalSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');

  afterEach(() => {
    if (originalTop) {
      Object.defineProperty(window, 'top', originalTop);
    }
    if (originalSecureContext) {
      Object.defineProperty(window, 'isSecureContext', originalSecureContext);
    }
  });

  it('detects when running inside an iframe or cross-origin frame', () => {
    expect(isEmbeddedInFrame()).toBe(false);

    Object.defineProperty(window, 'top', {
      configurable: true,
      get: () => ({}),
    });
    expect(isEmbeddedInFrame()).toBe(true);

    Object.defineProperty(window, 'top', {
      configurable: true,
      get: () => {
        throw new DOMException('Blocked cross-origin access', 'SecurityError');
      },
    });
    expect(isEmbeddedInFrame()).toBe(true);
  });

  it('detects insecure HTTP contexts accurately', () => {
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });
    expect(isRunningInInsecureContext()).toBe(false);

    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: false,
    });
    expect(isRunningInInsecureContext()).toBe(true);
  });

  it('sanitizes external URLs and rejects dangerous schemes', () => {
    expect(sanitizeExternalUrl('https://example.com/login')).toBe('https://example.com/login');
    expect(sanitizeExternalUrl('http://localhost:8080/app')).toBe('http://localhost:8080/app');
    expect(sanitizeExternalUrl('github.com/adhes14/secrets')).toBe(
      'https://github.com/adhes14/secrets'
    );
    expect(sanitizeExternalUrl('  example.org  ')).toBe('https://example.org/');

    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeExternalUrl('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(sanitizeExternalUrl('//evil.example/phish')).toBeNull();
    expect(sanitizeExternalUrl('   ')).toBeNull();
  });
});
