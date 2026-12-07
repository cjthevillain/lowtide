/**
 * The site shell for the missing-page and failed-page states: the landing's nav, the Vessel mark, a heading, one line
 * and the ways on. It links the landing's stylesheet itself (React puts it in the head), since it can show under any
 * route, and follows the site theme like every page. RouteStates.tsx loads it on demand, so app pages don't carry the
 * landing's nav in their first load.
 */
import type { ReactNode } from "react";
import seaCss from "@/components/landing/sea.css?url";
import { SeaNav } from "@/components/landing/SeaHero";
import { SeaMark } from "@/components/landing/SeaParts";

export type SitePageProps = { title: string; line: string; children: ReactNode };

export default function SitePage({ title, line, children }: SitePageProps) {
  return (
    <div className="sg">
      <link rel="stylesheet" href={seaCss} precedence="default" />
      <SeaNav page="other" />
      <main id="main" className="sg-lost" data-testid="site-state">
        <SeaMark size={72} />
        <h1 className="sg-h2">{title}</h1>
        <p>{line}</p>
        <div className="sg-lost-acts">{children}</div>
      </main>
    </div>
  );
}
