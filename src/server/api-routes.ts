import '@tanstack/react-start/server-only';
/**
 * The API's own answer for a path or a method it does not serve, before the request reaches the page renderer (which
 * would answer an HTML page, or a 406 to a JSON client):
 *
 *  - `/api` or `/api/...` with no API route behind it: 404 `not_found`, whatever the method.
 *  - An API route asked with a method it has no handler for: 405 `method_not_allowed`, with an `Allow` header listing
 *    the methods it answers (and the same list in the body). HEAD works wherever GET does (the server answers it from
 *    the GET handler without a body); OPTIONS is not answered anywhere.
 *
 * Which routes and methods exist comes from the route tree itself (the same matcher the server uses), so a new API
 * route needs nothing here. Page routes and static files are not under /api/ and never get here.
 */
import { createRouter } from '@tanstack/react-router';
import type { ApiError, HttpMethod } from '@/contracts';
import { routeTree } from '@/routeTree.gen';
import { apiError } from './http';

/** The order methods are listed in (Allow header and body). */
const ORDER: HttpMethod[] = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

export const isApiPath = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/');

/**
 * What an API path answers: the methods (HEAD added wherever GET is), `'any'` for a route that takes every method, or
 * null when no API route matches the whole path.
 */
export type ApiMethods = HttpMethod[] | 'any' | null;

/** The methods of the route matching this path, from the route tree (exact matches only, as the server does). */
export function routeMethods(pathname: string): ApiMethods {
  matcher ??= createRouter({ routeTree });
  const [, params, found] = matcher.getMatchedRoutes(pathname);
  if (!found || params['**'] !== undefined) return null;
  const server = (found.options as { server?: { handlers?: unknown } }).server;
  const raw = typeof server?.handlers === 'function' ? (server.handlers as (h: { createHandlers: <T>(d: T) => T }) => unknown)({ createHandlers: (d) => d }) : server?.handlers;
  if (!raw || typeof raw !== 'object') return null;
  const keys = Object.keys(raw).map((k) => k.toUpperCase());
  if (keys.includes('ANY')) return 'any';
  const methods = new Set(keys.filter((k): k is HttpMethod => (ORDER as string[]).includes(k)));
  if (methods.has('GET')) methods.add('HEAD');
  return methods.size ? ORDER.filter((m) => methods.has(m)) : null;
}
let matcher: ReturnType<typeof createRouter> | null = null;

/**
 * The refusal for this request, or null to let it through. `methodsOf` is the route lookup (the route tree in the
 * server; a table in tests).
 */
export function apiRefusal(method: string, pathname: string, methodsOf: (pathname: string) => ApiMethods = routeMethods): Response | null {
  if (!isApiPath(pathname)) return null;
  const allowed = methodsOf(pathname);
  if (allowed === null) return apiError({ code: 'not_found', message: 'There is no API route at this path.' });
  const m = method.toUpperCase();
  if (allowed === 'any' || (allowed as string[]).includes(m)) return null;
  const error: ApiError = { code: 'method_not_allowed', message: `This API route does not answer ${m.slice(0, 16)}. It answers ${allowed.join(', ')}.`, allow: allowed };
  const res = apiError(error);
  res.headers.set('allow', allowed.join(', '));
  return res;
}
