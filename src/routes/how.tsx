/**
 * How we calculate: a page of its own in the landing's look, outside the app shell (src/components/how/). This file
 * adds its head: title, description, the Sea glass stylesheet with the page's own, and the motion switch (as on the
 * landing: sea-motion.ts). Its bar colour (#FAFAF7 light, #0C0D10 dark) comes from the root's theme script.
 */
import { createFileRoute } from "@tanstack/react-router";
import seaCss from "@/components/landing/sea.css?url";
import howCss from "@/components/how/how.css?url";
import notchCss from "@/components/landing/notch/notch.css?url";
import { HowPage } from "@/components/how/HowPage";
import { MOTION_HEAD_SCRIPT } from "@/components/landing/sea-motion";

const DESCRIPTION =
  "How Lowtide works out On screen, If sold now and % real: a worked example, where each number comes from, what the status words mean, how fresh the numbers are and what we cannot know.";

export const Route = createFileRoute("/how")({
  head: () => ({
    meta: [{ title: "How we calculate · Lowtide" }, { name: "description", content: DESCRIPTION }],
    links: [
      { rel: "stylesheet", href: seaCss },
      { rel: "stylesheet", href: howCss },
      { rel: "stylesheet", href: notchCss },
    ],
    scripts: [{ children: MOTION_HEAD_SCRIPT }],
  }),
  component: HowPage,
});
