/**
 * The landing's S9 "Questions": the FAQ.
 */
import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowIcon, Kicker } from "../SeaParts";

const FAQ: [string, string][] = [
  ["Is this advice?", "No. We show what the market would pay right now. What you do with that is up to you."],
  [
    "Where do the numbers come from?",
    "Prices and pool data come from the CoinGecko API. Sell quotes come from Jupiter, for your whole amount of each token. Balances come from Solana. Every figure shows its source and the time it was quoted.",
  ],
  [
    "How accurate is it?",
    "Each value is a live sell quote with its time shown. Crypto moves every second, so treat it as a close estimate.",
  ],
  [
    "Why is it different from my wallet app?",
    "Wallet apps multiply your tokens by the last price. We ask what you would get if you sold your whole amount, which is often less.",
  ],
  ["What does “0% · Dead” mean?", "No sell route came back and no pool is worth trading."],
  [
    "Can Lowtide sell or move anything?",
    "No. It reads public balances and asks for quotes, and never asks you to sign. Sell on Jupiter opens Jupiter’s own site, where any sale happens.",
  ],
  [
    "Do you keep my address?",
    "A checked wallet’s report stays in memory for up to 10 minutes, then it’s gone. Watch keeps only the wallets you choose to watch.",
  ],
  [
    "Does it work on my phone?",
    "Yes. It runs in your browser and you can add it to your home screen. Alerts on iPhone need iOS 16.4 or later with the app added.",
  ],
];

/**
 * The answers open and close by height (grid rows 0fr ↔ 1fr, 280 ms) and fade in after 60 ms (sea.css); a closed
 * answer is hidden from screen readers and the keyboard (visibility). More than one can be open.
 */
function Faq() {
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const uid = useId();
  return (
    <div className="sg-faq" data-reveal="self">
      {FAQ.map(([q, a], i) => {
        const on = open.has(i);
        return (
          <div key={q} className={on ? "sg-qa is-open" : "sg-qa"}>
            <h3>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`${uid}-a${i}`}
                id={`${uid}-q${i}`}
                onClick={() =>
                  setOpen((s) => {
                    const n = new Set(s);
                    if (n.has(i)) n.delete(i);
                    else n.add(i);
                    return n;
                  })
                }
              >
                <span>{q}</span>
                <span className="sg-qa-ic" aria-hidden="true">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M3.5 8h9" />
                    {/* The "+" bar folds away (scaleY 1 → 0) into the "−" when the answer opens. */}
                    <path className="sg-qa-v" d="M8 3.5v9" />
                  </svg>
                </span>
              </button>
            </h3>
            <div id={`${uid}-a${i}`} role="region" aria-labelledby={`${uid}-q${i}`} className="sg-qa-a">
              <div className="sg-qa-in">
                <p>{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SeaQuestions() {
  return (
    <section id="faq" className="sg-sec sg-qs" aria-labelledby="sg-faq-title" data-testid="s9">
      <div className="sg-in sg-qs-in">
        <div className="sg-qs-head" data-reveal="group">
          <Kicker ri={0}>Questions</Kicker>
          <h2 id="sg-faq-title" className="sg-h2" data-ri="1">
            Good questions.
          </h2>
          <p className="sg-lead sg-only-d" data-ri="2">
            The short answers. The long ones live on the How we calculate page.
          </p>
          <Link to="/how" className="sg-link sg-only-d" data-ri="3">
            Read how we calculate <ArrowIcon />
          </Link>
        </div>
        <Faq />
      </div>
    </section>
  );
}
