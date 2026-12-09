/**
 * The Sea glass ask box: "Paste a Solana address…", the chips "Try the example" and "Paste", and the round go button. The app's address rules (ui/address-field.ts): checked in the browser
 * (base58, 32 bytes; an explorer link works too), then /w/<address>, or Check for a token address (known-mint.ts).
 * Nothing is stored; the address is sent nowhere until the page asks the server (and, for an address this tab does not
 * know, the public Solana RPC is asked whether it is a token).
 */
import { useRef, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { useAddressField } from "@/components/app/ui/address-field";
import { openAddress } from "@/components/app/data/known-mint";
import { ArrowIcon } from "./SeaParts";
import { SlashHint, useSlashFocus } from "@/components/SlashKey";

/** `hint`: one line under the box on where to find an address; an error takes its place while it shows. */
export function AskBox({ id, className = "", hint }: { id: string; className?: string; hint?: string }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const field = useAddressField("wallet", input);
  const error = field.error ?? "";
  useSlashFocus(input);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = field.submit();
    if (!address) {
      input.current?.focus();
      return;
    }
    void openAddress(navigate, address);
  }

  async function paste() {
    try {
      field.fill((await navigator.clipboard.readText()).trim());
    } catch {
      // No clipboard access (permission or browser): the field takes a normal paste instead.
    }
    input.current?.focus();
  }

  return (
    <div className={`sg-ask-wrap ${className}`}>
      <form
        className="sg-ask"
        onSubmit={submit}
        noValidate
        role="search"
        aria-label="Check a wallet"
        data-error={error ? "" : undefined}
      >
        <label htmlFor={id} className="sg-sr">
          Solana address
        </label>
        <span className="sg-ask-line lt-slash-field">
          <input
            ref={input}
            id={id}
            name="address"
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Paste a Solana address…"
            value={field.value}
            onChange={(e) => field.change(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : hint ? hintId : undefined}
            aria-keyshortcuts="/"
          />
          <SlashHint className="sg-slash" />
        </span>
        <div className="sg-ask-row">
          <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className="sg-chip">
            Try the example
          </Link>
          <button type="button" className="sg-chip" onClick={() => void paste()}>
            Paste
          </button>
          <button type="submit" className="sg-go" aria-label="See my real value">
            <ArrowIcon size={18} />
          </button>
        </div>
      </form>
      {hint && !error ? (
        <p id={hintId} className="sg-ask-hint">
          {hint}
        </p>
      ) : null}
      <p id={errId} className="sg-ask-err" role="alert">
        {error}
      </p>
    </div>
  );
}
