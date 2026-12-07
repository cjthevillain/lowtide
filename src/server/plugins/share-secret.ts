import { definePlugin } from "nitro";
import { shareSecretNote } from "../../engine/share-sign";

/**
 * Says once at start whether share links may carry the biggest-leak line (SHARE_SECRET set, 32 or more characters).
 * Without it the cards show the % real only, with no error anywhere. The value is never printed.
 */
export default definePlugin(() => {
  console.log(`[share] ${shareSecretNote()}`);
});
