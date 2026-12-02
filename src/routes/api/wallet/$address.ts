import { createFileRoute } from '@tanstack/react-router';
import { getWallet } from '@/server/api-stubs';

/** WalletReport for a wallet address or the example basket. */
export const Route = createFileRoute('/api/wallet/$address')({
  server: { handlers: { GET: ({ params }) => getWallet(params.address) } },
});
