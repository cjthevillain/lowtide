/** "How we protect you": what Lowtide does and never does, in four lines. */
import { Sheet, ProtectList } from "../ui/Sheet";
import { buttonClass } from "../ui/primitives";

export function ProtectSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="How we protect you" testId="protect-sheet">
      <ProtectList
        yes={["Read your public balances", "Show a quote for you to review"]}
        no={["Move tokens without your signature", "Store an address you paste"]}
      />
      <button type="button" onClick={onClose} className={buttonClass("primary", "control", "mt-2 w-full")}>
        Got it
      </button>
    </Sheet>
  );
}
