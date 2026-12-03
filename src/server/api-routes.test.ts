import { describe, expect, it } from 'vitest';
import { ApiErrorBody } from '@/contracts';
import { apiRefusal, isApiPath, routeMethods, type ApiMethods } from './api-routes';

/** A route table like the real one (the server reads it from the route tree). */
const TABLE: Record<string, ApiMethods> = {
  '/api/health': ['GET', 'HEAD'],
  '/api/watch': ['POST'],
  '/api/watch/AAAAAAAAAAAAAAAAAAAAAAAA': ['GET', 'HEAD', 'PATCH', 'DELETE'],
  '/api/any': 'any',
};
const methodsOf = (p: string) => TABLE[p] ?? null;
const body = async (r: Response) => ApiErrorBody.parse(await r.json());

describe('API paths and methods the API does not serve', () => {
  it('leaves page routes and static files alone', () => {
    for (const p of ['/', '/w/x', '/apix', '/api-docs', '/assets/index.js', '/watch']) {
      expect(isApiPath(p), p).toBe(false);
      expect(apiRefusal('GET', p, () => null), p).toBeNull();
    }
  });

  it('lets a method the route answers through, HEAD wherever GET is, and every method of an ANY route', () => {
    expect(apiRefusal('GET', '/api/health', methodsOf)).toBeNull();
    expect(apiRefusal('head', '/api/health', methodsOf)).toBeNull();
    expect(apiRefusal('POST', '/api/watch', methodsOf)).toBeNull();
    expect(apiRefusal('DELETE', '/api/any', methodsOf)).toBeNull();
  });

  it('answers an unknown API path (any method) with a JSON 404 not_found', async () => {
    for (const [m, p] of [['GET', '/api'], ['GET', '/api/nope'], ['POST', '/api/watch/x/y/z'], ['DELETE', '/api/wallet']] as const) {
      const r = apiRefusal(m, p, methodsOf)!;
      expect(r.status, p).toBe(404);
      expect(r.headers.get('content-type')).toMatch(/^application\/json/);
      expect(r.headers.get('cache-control')).toBe('no-store');
      expect((await body(r)).error).toMatchObject({ code: 'not_found' });
    }
  });

  it('answers a method the route does not take with a JSON 405 and an Allow header that lists the same methods', async () => {
    const r = apiRefusal('PUT', '/api/watch/AAAAAAAAAAAAAAAAAAAAAAAA', methodsOf)!;
    expect(r.status).toBe(405);
    expect(r.headers.get('allow')).toBe('GET, HEAD, PATCH, DELETE');
    expect((await body(r)).error).toEqual({ code: 'method_not_allowed', message: 'This API route does not answer PUT. It answers GET, HEAD, PATCH, DELETE.', allow: ['GET', 'HEAD', 'PATCH', 'DELETE'] });
    const get = apiRefusal('GET', '/api/watch', methodsOf)!;
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
    expect(apiRefusal('OPTIONS', '/api/health', methodsOf)!.headers.get('allow')).toBe('GET, HEAD');
  });

  it('reads the methods from the route tree itself, so a new API route needs nothing here', () => {
    expect(routeMethods('/api/health')).toEqual(['GET', 'HEAD']);
    expect(routeMethods('/api/watch')).toEqual(['POST']);
    expect(routeMethods('/api/watch/config')).toEqual(['GET', 'HEAD']);
    expect(routeMethods('/api/watch/AAAAAAAAAAAAAAAAAAAAAAAA')).toEqual(['GET', 'HEAD', 'PATCH', 'DELETE']);
    expect(routeMethods('/api/watch/AAAAAAAAAAAAAAAAAAAAAAAA/test')).toEqual(['POST']);
    expect(routeMethods('/api/og/share/72')).toEqual(['GET', 'HEAD']);
    for (const p of ['/api', '/api/nope', '/api/watch/x/y/z', '/api/wallet', '/api/wallet/x/y', '/w/x', '/watch']) expect(routeMethods(p), p).toBeNull();
  });
});
