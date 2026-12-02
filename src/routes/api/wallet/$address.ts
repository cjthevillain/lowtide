import { createFileRoute } from '@tanstack/react-router';
import { getWallet } from '@/server/api';

/** WalletReport for a wallet address or the example basket (?snapshot=... to poll a partial report). */
export const Route = createFileRoute('/api/wallet/$address')({
  server: { handlers: { GET: ({ params, request }) => getWallet(params.address, request) } },
});
