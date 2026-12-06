import { definePlugin } from "nitro";
import { startWatcher } from "../watch/service";

/**
 * Starts the Watch loop when the server boots (src/server/watch/watcher.ts). It stays off when the engine is offline
 * (CI) or push is not configured (no VAPID keys), and never stops the server from starting.
 */
export default definePlugin(() => {
  try {
    startWatcher();
  } catch (e) {
    console.error("[watch] could not start:", String((e as Error)?.message ?? e).slice(0, 200));
  }
});
