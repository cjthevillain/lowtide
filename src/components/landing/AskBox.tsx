/**
 * The Sea glass ask box (the hero's; the landing has no second one since S10 was removed on 3 Dec): "Paste a Solana
 * address…", the chips "Try the example" and "Paste",
 * and the round go button. Same rules as the landing's address form (AddressForm.tsx): checked in the browser
 * (base58, 32 bytes; an explorer link works too), then /w/<address>. Nothing is stored or sent until the wallet page
 * asks the server for its report.
 */
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { EMPTY, INVALID, addressFrom } from "./AddressForm";
import { ArrowIcon } from "./SeaParts";

export function AskBox({ id, className = "" }: { id: string; className?: string }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const errId = `${id}-err`;
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!value.trim()) {
      setError(EMPTY);
      input.current?.focus();
      return;
    }
    const address = addressFrom(value);
    if (!address) {
      setError(INVALID);
      input.current?.focus();
      return;
    }
    setError("");
    void navigate({ to: "/w/$address", params: { address } });
  }

  async function paste() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      setValue(text);
      setError("");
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
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError("");
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
        />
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
      <p id={errId} className="sg-ask-err" role="alert">
        {error}
      </p>
    </div>
  );
}
