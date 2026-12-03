import { createFileRoute } from '@tanstack/react-router';
import { handleTest } from '@/server/watch/service';

/** POST: send one test push to this watch's browser (202), at most one a minute. */
export const Route = createFileRoute('/api/watch/$watchId/test')({
  server: { handlers: { POST: ({ params, request }) => handleTest(params.watchId, request) } },
});
