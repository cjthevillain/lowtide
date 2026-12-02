import { createFileRoute } from '@tanstack/react-router';
import { getToken } from '@/server/api-stubs';

/** TokenDetail for one token of a wallet (?address=...). */
export const Route = createFileRoute('/api/token/$mint')({
  server: { handlers: { GET: ({ params, request }) => getToken(params.mint, new URL(request.url)) } },
});
