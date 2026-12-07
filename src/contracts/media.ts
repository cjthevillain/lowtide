/**
 * Files the server streams itself, with byte ranges (Safari plays video only from a server that answers ranges, and
 * the built-in static file server does not). They live in media/ at the repo root (/app/media in the image), outside
 * public/, and are served at /media/<name> by src/server/media.ts. Only the names below are served.
 *
 * URLs carry ?v=MEDIA_VERSION, and that URL is cached for a year: bump the version whenever a file here (or the hero
 * poster, its first frame) changes.
 */
export const MEDIA_VERSION = 1;

/** The allowlist: file name -> Content-Type. */
export const MEDIA_TYPES = {
  "shore-desk.webm": "video/webm",
  "shore-desk.mp4": "video/mp4",
  "shore-phone.webm": "video/webm",
  "shore-phone.mp4": "video/mp4",
} as const;

export type MediaName = keyof typeof MEDIA_TYPES;

/** The versioned URL of a media file. */
export const mediaUrl = (name: MediaName) => `/media/${name}?v=${MEDIA_VERSION}`;
