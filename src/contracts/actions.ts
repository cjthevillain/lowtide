/**
 * The Blink: the Solana Actions answers Lowtide sends (spec v2.4, the `@solana/actions-spec` 2.4.2 types; see
 * docs/ARCHITECTURE.md, The Blink). Only the part of the spec Lowtide uses, and stricter than the spec:
 *
 *  - Read-only. A linked action is `post` (the server answers the next action; nothing to sign) or `external-link`
 *    (the server answers a link to open). `transaction` and `message` fail the contract, so the server can never ask
 *    anyone to sign or send anything.
 *  - Every action shown credits CoinGecko in its description.
 *  - No amounts in any of it: what a Blink may show is the share payload's facts (percentage, token count, time).
 *  - Errors are the spec's `ActionError` (`{ message }`, shown by the client) plus our usual `error` next to it, so a
 *    Blink client and our own code can both read one body.
 */
import { z } from "zod";
import { ApiError } from "./api";
import { COINGECKO_ATTRIBUTION_TEXT } from "./constants";
import { PlainText } from "./primitives";

/** The spec version we follow, sent as `X-Action-Version`. */
export const ACTION_VERSION = "2.4" as const;
/** Solana mainnet as a CAIP-2 chain id, sent as `X-Blockchain-Ids`. */
export const SOLANA_MAINNET_CAIP2 = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" as const;

/** An absolute http(s) URL. A link's `{name}` placeholders (filled in by the client) are allowed in the query. */
const AbsoluteUrl = z.url({ protocol: /^https?$/ }).max(512);

/** A button label: one line, at most five words (the spec's rule), no blank. */
export const ActionLabel = z
  .string()
  .min(1)
  .max(40)
  .refine((s) => s.trim() === s && !/[\r\n]/.test(s), "a label is one trimmed line")
  .refine((s) => s.split(/\s+/).length <= 5, "a label is at most five words");

/** One input field. We only ask for text (an address). */
export const ActionParameter = z
  .strictObject({
    type: z.literal("text").optional(),
    /** The name of its `{name}` placeholder in the link. */
    name: z.string().regex(/^[a-z][A-Za-z0-9_]{0,31}$/),
    /** The field's placeholder text. */
    label: z.string().min(1).max(60).optional(),
    required: z.boolean().optional(),
    /** A regular expression the client checks before it sends (the server checks again). */
    pattern: z.string().max(200).optional(),
    /** Required with a pattern: shown when the input does not match. */
    patternDescription: PlainText.optional(),
  })
  .refine(
    (p) => p.pattern === undefined || p.patternDescription !== undefined,
    "a pattern needs its patternDescription",
  )
  .refine((p) => {
    if (p.pattern === undefined) return true;
    try {
      new RegExp(p.pattern);
      return true;
    } catch {
      return false;
    }
  }, "the pattern is a valid regular expression");
export type ActionParameter = z.infer<typeof ActionParameter>;

const placeholders = (href: string) => [...href.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]);

/** A button. Read-only types only (see the header). Each `{name}` in the link has its field, and each field its `{name}`. */
export const LinkedAction = z
  .strictObject({
    type: z.enum(["post", "external-link"]),
    href: AbsoluteUrl,
    label: ActionLabel,
    parameters: z.array(ActionParameter).min(1).max(3).optional(),
  })
  .refine((a) => {
    const names = (a.parameters ?? []).map((p) => p.name).sort();
    return JSON.stringify(placeholders(a.href).sort()) === JSON.stringify(names);
  }, "every {name} in the link has a parameter, and every parameter is in the link");
export type LinkedAction = z.infer<typeof LinkedAction>;

/** A non-fatal message shown with an action (`error` on an action); also the body of an error answer. */
export const ActionError = z.strictObject({ message: PlainText });
export type ActionError = z.infer<typeof ActionError>;

/**
 * One action as a Blink shows it: the image, the title, the description (with the CoinGecko credit) and its buttons.
 * The answer to an action GET, and the inline next action after a check.
 */
export const BlinkAction = z
  .strictObject({
    type: z.literal("action"),
    /** Absolute URL of a PNG, SVG or WebP image (ours are the share cards). */
    icon: AbsoluteUrl,
    title: z
      .string()
      .min(1)
      .max(120)
      .refine((s) => !/[\r\n]/.test(s), "the title is one line"),
    description: z.string().min(1).max(400),
    /** The root button; clients show `links.actions` instead when there are any. */
    label: ActionLabel,
    disabled: z.boolean().optional(),
    links: z.strictObject({ actions: z.array(LinkedAction).min(1).max(4) }).optional(),
    error: ActionError.optional(),
  })
  .refine(
    (a) => a.description.includes(COINGECKO_ATTRIBUTION_TEXT),
    `the description credits CoinGecko ("${COINGECKO_ATTRIBUTION_TEXT}")`,
  );
export type BlinkAction = z.infer<typeof BlinkAction>;

/** GET on an action URL. */
export const ActionGetResponse = BlinkAction;
export type ActionGetResponse = BlinkAction;

/** What a client POSTs: the connected wallet (`account`) and, from some clients, the fields in `data`. Extra fields are allowed (the spec says so). */
export const ActionPostRequest = z.looseObject({
  account: z.string().max(64).optional(),
  type: z.string().max(32).optional(),
  data: z.record(z.string().max(64), z.union([z.string().max(256), z.array(z.string().max(256)).max(10)])).optional(),
});
export type ActionPostRequest = z.infer<typeof ActionPostRequest>;

/**
 * The answer to a POST: either the next action, shown in place in the Blink (`post` with `links.next` inline), or a
 * link for the client to open (`external-link`). Never a transaction.
 */
export const ActionPostResponse = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("post"),
    message: PlainText.optional(),
    links: z.strictObject({ next: z.strictObject({ type: z.literal("inline"), action: BlinkAction }) }),
  }),
  z.strictObject({
    type: z.literal("external-link"),
    externalLink: AbsoluteUrl,
    message: PlainText.optional(),
  }),
]);
export type ActionPostResponse = z.infer<typeof ActionPostResponse>;

/** An error answer from an action route: the spec's `message` (the client shows it) and our `error`, with the same words. */
export const ActionErrorBody = z
  .strictObject({ message: PlainText, error: ApiError })
  .refine((b) => b.message === b.error.message, "message repeats error.message");
export type ActionErrorBody = z.infer<typeof ActionErrorBody>;

/** One rule of /actions.json: site paths (`*` one segment, `**` the rest) to the action API path that answers them. */
export const ActionRule = z.strictObject({
  pathPattern: z.string().startsWith("/").max(200),
  apiPath: z.string().startsWith("/").max(200),
});
export type ActionRule = z.infer<typeof ActionRule>;

/** GET /actions.json. */
export const ActionsJson = z.strictObject({ rules: z.array(ActionRule).min(1).max(20) });
export type ActionsJson = z.infer<typeof ActionsJson>;
