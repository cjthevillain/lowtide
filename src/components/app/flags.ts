/**
 * Feature switches for the app screens. Both are off in production builds.
 *
 *  SELL_SEND_ENABLED  shows the final "Continue in wallet" button on the review sheets, which hands the reviewed
 *                     quote to `onConfirm`. Sending a transaction is not built yet, so production keeps it off; set
 *                     VITE_LOWTIDE_SELL=1 at build time to try the hand-off locally.
 *  AI_LINE_ENABLED    the labelled AI explanation on the token page. The slot is kept; the line stays hidden for now.
 */
export const SELL_SEND_ENABLED = import.meta.env.VITE_LOWTIDE_SELL === "1";
export const AI_LINE_ENABLED = false;
