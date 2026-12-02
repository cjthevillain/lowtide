import '@tanstack/react-start/server-only';
/**
 * Stub handlers for the data API. Each validates its input against the contracts, then answers a contract-valid
 * `not_implemented` error (501). The engine replaces the body of each handler; the input checks stay.
 */
import { RoundTripRequest, SolanaAddress, WalletAddress } from '@/contracts';
import { apiError } from './http';

const NOT_A_SOLANA_ADDRESS = 'That is not a Solana address. Check it and paste again.';

/** GET /api/wallet/$address -> WalletReport */
export function getWallet(address: string): Response {
  if (!WalletAddress.safeParse(address).success) return apiError({ code: 'invalid_address', message: NOT_A_SOLANA_ADDRESS, field: 'address' });
  return apiError({ code: 'not_implemented', message: 'Wallet reports are not ready yet.', route: '/api/wallet/$address' });
}

/** GET /api/token/$mint?address=<wallet or example-basket> -> TokenDetail */
export function getToken(mint: string, url: URL): Response {
  if (!SolanaAddress.safeParse(mint).success) return apiError({ code: 'invalid_address', message: NOT_A_SOLANA_ADDRESS, field: 'mint' });
  const address = url.searchParams.get('address');
  if (address !== null && !WalletAddress.safeParse(address).success) return apiError({ code: 'invalid_address', message: NOT_A_SOLANA_ADDRESS, field: 'address' });
  return apiError({ code: 'not_implemented', message: 'Token details are not ready yet.', route: '/api/token/$mint' });
}

/** GET /api/check?mint=<mint>&usd=<amount> -> RoundTripCheck */
export function getCheck(url: URL): Response {
  const parsed = RoundTripRequest.safeParse({ mint: url.searchParams.get('mint') ?? undefined, usd: url.searchParams.get('usd') ?? undefined });
  if (!parsed.success) {
    return apiError({
      code: 'invalid_request',
      message: 'Give a token address and an amount in USD.',
      issues: parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.') || '(query)', message: i.message })),
    });
  }
  return apiError({ code: 'not_implemented', message: 'Check before you buy is not ready yet.', route: '/api/check' });
}
