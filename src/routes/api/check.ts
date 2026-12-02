import { createFileRoute } from '@tanstack/react-router';
import { getCheck } from '@/server/api-stubs';

/** RoundTripCheck (?mint=...&usd=...). */
export const Route = createFileRoute('/api/check')({
  server: { handlers: { GET: ({ request }) => getCheck(new URL(request.url)) } },
});
