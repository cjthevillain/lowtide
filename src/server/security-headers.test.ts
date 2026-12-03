import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, withSecurityHeaders } from './security-headers';

const req = (url = 'http://localhost/', headers: Record<string, string> = {}) => new Request(url, { headers });
const html = () => new Response('<html></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });

describe('security headers', () => {
  it('adds the base headers to every response', () => {
    const r = withSecurityHeaders(req(), new Response('{}', { headers: { 'content-type': 'application/json' } }));
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(r.headers.get('permissions-policy')).toContain('camera=()');
    expect(r.headers.get('permissions-policy')).not.toContain('clipboard');
  });

  it('adds CSP and frame protection to HTML only', () => {
    const page = withSecurityHeaders(req(), html());
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(page.headers.get('x-frame-options')).toBe('DENY');
    const json = withSecurityHeaders(req(), new Response('{}', { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } }));
    expect(json.headers.get('content-security-policy')).toBeNull();
    expect(json.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('CSP allows self, the public RPC, the logo hosts and the local Mobile Wallet Adapter socket, and nothing broader; no outside API is reachable from the browser', () => {
    const csp = contentSecurityPolicy({});
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain('https://api.mainnet-beta.solana.com');
    expect(csp).toContain('https://assets.geckoterminal.com');
    // The one wildcard allowed: any port on the phone's own localhost, for Mobile Wallet Adapter on Android.
    const connect = csp.split('; ').find((d) => d.startsWith('connect-src '))!;
    expect(connect.split(' ')).toContain('ws://localhost:*');
    expect(csp.replace(' ws://localhost:*', '')).not.toMatch(/\*|unsafe-eval|coingecko\.com\/api|jup\.ag/);
    expect(csp.split(/[ ;]+/)).not.toContain('*');
  });

  it('adds the configured browser RPC (https and wss) and ignores junk', () => {
    expect(contentSecurityPolicy({ VITE_SOLANA_RPC_URL: 'https://rpc.example.com/x' } as never)).toContain('https://rpc.example.com wss://rpc.example.com');
    expect(contentSecurityPolicy({ VITE_SOLANA_RPC_URL: 'javascript:alert(1)' } as never)).not.toContain('javascript');
  });

  it('sends HSTS only over HTTPS and keeps a header the route already set', () => {
    expect(withSecurityHeaders(req(), html()).headers.get('strict-transport-security')).toBeNull();
    expect(withSecurityHeaders(req('http://x/', { 'x-forwarded-proto': 'https' }), html()).headers.get('strict-transport-security')).toContain('max-age=');
    const res = new Response('x', { headers: { 'content-type': 'text/html', 'x-frame-options': 'SAMEORIGIN' } });
    expect(withSecurityHeaders(req(), res).headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });
});
