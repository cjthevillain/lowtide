/**
 * /lab/tokens: every design token rendered, for building and reviewing the UI. Not linked, not indexed, and a 404 in
 * production unless LOWTIDE_LAB=1 (checked on the server by the loader).
 */
import type { ReactNode } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { STATUS_LABEL, STATUS_TONE, type StatusPill } from "@/contracts/client";
import {
  colorRoles,
  colors,
  contrast,
  radii,
  sizes,
  spacing,
  type,
  type ColorToken,
  type TypeToken,
} from "@/design/tokens";
import { ICON_NAMES, Icon } from "@/components/Icon";
import { labEnabled } from "@/server/lab";

export const Route = createFileRoute("/lab/tokens")({
  loader: async () => {
    if (!(await labEnabled())) throw notFound();
    return null;
  },
  head: () => ({ meta: [{ title: "Design tokens · Lowtide lab" }, { name: "robots", content: "noindex, nofollow" }] }),
  headers: () => ({ "x-robots-tag": "noindex, nofollow" }),
  component: TokensLab,
});

const TYPE_CLASS: Record<TypeToken, string> = {
  "display-xl": "text-display-xl",
  display: "text-display",
  section: "text-section",
  title: "text-title",
  headline: "text-headline",
  body: "text-body",
  callout: "text-callout",
  footnote: "text-footnote",
};
const PILL: Record<(typeof STATUS_TONE)[StatusPill], string> = {
  up: "bg-up-tint text-up",
  warn: "bg-warn-tint text-warn",
  down: "bg-down-tint text-down",
  neutral: "bg-surface-3 text-fg-2",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-headline">{title}</h2>
      {children}
    </section>
  );
}

function TokensLab() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-12 lg:px-8">
      <header>
        <h1 className="text-title">A · Midnight v2 tokens</h1>
        <p className="mt-2 text-callout text-fg-2">
          Geist with tabular figures. Every screen is built only from these parts. Dev only.
        </p>
      </header>

      <Section title="Colour">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
          {(Object.keys(colors) as ColorToken[]).map((name) => (
            <li key={name} className="flex flex-col gap-2">
              <span className="h-16 rounded-tile border border-hairline" style={{ background: colors[name] }} />
              <span className="text-footnote font-regular">{name}</span>
              <span className="text-footnote text-fg-3">
                {colors[name]} · {contrast(colors[name], colors.bg).toFixed(2)} on bg
              </span>
              <span className="text-footnote text-fg-3">{colorRoles[name]}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type">
        <ul className="flex flex-col gap-6">
          {(Object.keys(type) as TypeToken[]).map((name) => (
            <li key={name} className="grid gap-2 lg:grid-cols-[240px_1fr] lg:items-baseline">
              <span className="text-footnote text-fg-3">
                {name} {type[name].size}/{type[name].lineHeight} · {type[name].weight} · {type[name].use}
              </span>
              <span className={TYPE_CLASS[name]}>
                {name.startsWith("display") ? (
                  <>
                    8,605<span className="text-fg-dim">.58</span>
                  </>
                ) : (
                  "Holdings 0123456789"
                )}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Spacing, radii, sizes">
        <div className="flex flex-wrap items-end gap-4">
          {spacing.map((px) => (
            <div key={px} className="flex flex-col items-center gap-2">
              <span className="bg-accent" style={{ width: px, height: px }} />
              <span className="text-footnote text-fg-3">{px}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          {Object.entries(radii).map(([name, px]) => (
            <span
              key={name}
              className="flex h-16 w-24 items-center justify-center bg-surface-2 text-footnote text-fg-2"
              style={{ borderRadius: px }}
            >
              {name} {px === 999 ? "pill" : px}
            </span>
          ))}
        </div>
        <p className="text-footnote text-fg-3">
          {Object.entries(sizes)
            .map(([k, v]) => `${k} ${v}`)
            .join(" · ")}
        </p>
      </Section>

      <Section title="Icons">
        <ul className="flex flex-wrap gap-6 text-fg-1">
          {ICON_NAMES.map((n) => (
            <li key={n} className="flex flex-col items-center gap-2">
              <Icon name={n} />
              <span className="text-footnote text-fg-3">{n}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Pills and buttons">
        <div className="flex flex-wrap gap-3">
          {(Object.keys(STATUS_LABEL) as StatusPill[]).map((s) => (
            <span
              key={s}
              className={`inline-flex h-6 items-center gap-1.5 rounded-pill px-2 text-footnote font-regular ${PILL[STATUS_TONE[s]]}`}
            >
              <span aria-hidden className="size-1.5 rounded-pill bg-current" />
              {STATUS_LABEL[s]}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="h-control rounded-pill bg-fg-1 px-6 text-body font-semibold text-on-light active:bg-pressed"
          >
            Review sale
          </button>
          <button type="button" className="h-control rounded-pill bg-surface-3 px-6 text-body font-semibold">
            Share 72%
          </button>
          <button type="button" className="h-control rounded-pill px-6 text-body font-semibold text-accent">
            See all 11
          </button>
          <span className="inline-flex h-chip items-center rounded-pill bg-accent px-4 text-callout font-semibold text-on-light">
            Selected
          </span>
        </div>
      </Section>
    </main>
  );
}
