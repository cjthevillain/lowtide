import { createFileRoute } from '@tanstack/react-router';
import { handleCreate } from '@/server/watch/service';

/** POST a WatchCreateRequest: start watching a wallet; 201 WatchState with the new watchId. */
export const Route = createFileRoute('/api/watch/')({
  server: { handlers: { POST: ({ request }) => handleCreate(request) } },
});
