import { createFileRoute } from "@tanstack/react-router";
import { handleDelete, handleGet, handleUpdate } from "@/server/watch/service";

/** One watch by its id: GET WatchState, PATCH { enabled?, rules? }, DELETE (204). */
export const Route = createFileRoute("/api/watch/$watchId/")({
  server: {
    handlers: {
      GET: ({ params, request }) => handleGet(params.watchId, request),
      PATCH: ({ params, request }) => handleUpdate(params.watchId, request),
      DELETE: ({ params, request }) => handleDelete(params.watchId, request),
    },
  },
});
