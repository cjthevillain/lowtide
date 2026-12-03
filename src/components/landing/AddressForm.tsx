/**
 * "Paste any Solana address" + "See my real value". Checks the address in the browser (base58, 32 bytes) and opens
 * the wallet report at /w/<address>. A pasted explorer link works too: the first valid address inside it is used.
 * Nothing is stored and nothing is sent anywhere until the wallet page asks the server for its report.
 */
import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { isSolanaAddress } from "@/contracts/client";

export const EMPTY = "Paste a Solana address first.";
export const INVALID = "That is not a Solana address. Check it and paste again.";

/** The address in what was pasted: the whole text, or the first 32 to 44 character base58 run that decodes to 32 bytes. */
export function addressFrom(text: string): string | null {
  const t = text.trim();
  if (isSolanaAddress(t)) return t;
  for (const m of t.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)) if (isSolanaAddress(m[0])) return m[0];
  return null;
}

export function AddressForm({ className = "", id }: { className?: string; id?: string }) {
  const navigate = useNavigate();
  const autoId = useId();
  const inputId = id ?? `addr-${autoId}`;
  const errId = `${inputId}-err`;
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!value.trim()) return setError(EMPTY);
    const address = addressFrom(value);
    if (!address) return setError(INVALID);
    setError("");
    void navigate({ to: "/w/$address", params: { address } });
  }

  return (
    <div className={`lt-addr ${className}`} data-error={error ? "" : undefined}>
      <form onSubmit={submit} noValidate role="search" aria-label="Check a wallet">
        <label htmlFor={inputId} className="lt-sr">
          Solana address
        </label>
        <input
          id={inputId}
          name="address"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Paste any Solana address"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError("");
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
        />
        <button type="submit">See my real value</button>
      </form>
      <p id={errId} className="lt-addr-err" role="alert">
        {error}
      </p>
    </div>
  );
}
