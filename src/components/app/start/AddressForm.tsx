/**
 * Paste an address, check it, open the report. A bad address turns the field red with one plain line and keeps the
 * button off. The example basket placeholder is accepted too.
 */
import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { isWalletAddress } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { buttonClass } from "../ui/primitives";

export const BAD_ADDRESS = "That is not a Solana address. Check it and paste again.";

export function AddressForm({ autoFocus = false }: { autoFocus?: boolean }) {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const errorId = useId();
  const trimmed = value.trim();
  const valid = isWalletAddress(trimmed);
  const showError = touched && trimmed.length > 0 && !valid;

  const go = (address: string) => void navigate({ to: "/w/$address", params: { address } });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (valid) go(trimmed);
  };
  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      setValue(text);
      setTouched(true);
    } catch {
      document.getElementById(`${errorId}-input`)?.focus();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-label="Check a wallet">
      <div
        className={`flex h-control items-center rounded-pill border bg-surface-1 pl-5 pr-1.5 transition-colors focus-within:border-fg-2 ${showError ? "border-down" : "border-control"}`}
      >
        <input
          id={`${errorId}-input`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (e.target.value.trim().length >= 32) setTouched(true);
          }}
          onBlur={() => setTouched(true)}
          placeholder="Solana address"
          aria-label="Solana address"
          aria-invalid={showError || undefined}
          aria-describedby={showError ? errorId : undefined}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          autoFocus={autoFocus}
          className="min-w-0 flex-1 bg-transparent text-body text-fg-1 outline-none placeholder:text-fg-3"
        />
        <button type="button" onClick={paste} className={buttonClass("secondary", "chip", "shrink-0")}>
          Paste
        </button>
      </div>
      {showError ? (
        <p id={errorId} role="alert" className="flex items-start gap-2 px-3 text-footnote text-down">
          <Icon name="warning" size={16} className="mt-px shrink-0" />
          {BAD_ADDRESS}
        </p>
      ) : null}
      <button type="submit" disabled={!valid} className={buttonClass("primary", "control", "w-full")}>
        Check wallet
      </button>
    </form>
  );
}
