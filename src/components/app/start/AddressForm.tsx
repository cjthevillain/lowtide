/**
 * Paste an address, check it, open the report (or Check, for a token address: known-mint.ts). A bad address turns the field red with one plain line; the button
 * looks off until the field holds an address, and a submit (the button or Enter) says what is missing instead of doing
 * nothing. The example basket placeholder is accepted too, and so is an explorer link (ui/address-field.ts). It is the
 * Check a wallet dialog's form (CheckWalletDialog.tsx): `autoFocus` marks the field for the dialog to focus on opening,
 * and `onGo` runs just before the report opens.
 */
import { useId, useRef, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Icon } from "@/components/Icon";
import { useAddressField } from "../ui/address-field";
import { openAddress } from "../data/known-mint";
import { buttonClass } from "../ui/primitives";
import { SlashHint, useSlashFocus } from "@/components/SlashKey";

export function AddressForm({ autoFocus = false, onGo }: { autoFocus?: boolean; onGo?: () => void }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const field = useAddressField("wallet", input);
  const errorId = useId();
  const inputId = `${errorId}-input`;
  const showError = field.error !== null;
  useSlashFocus(input);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const address = field.submit();
    if (address) void openAddress(navigate, address, onGo);
    else document.getElementById(inputId)?.focus();
  };
  const paste = async () => {
    try {
      field.fill((await navigator.clipboard.readText()).trim());
    } catch {
      document.getElementById(inputId)?.focus();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-label="Check a wallet">
      <div
        className={`flex h-control items-center rounded-pill border bg-surface-1 pl-5 pr-1.5 transition-colors ${showError ? "border-down focus-within:border-down" : "border-control focus-within:border-fg-2"}`}
      >
        <span className="lt-slash-field relative flex min-w-0 flex-1 self-stretch">
          <input
            ref={input}
            id={inputId}
            value={field.value}
            onChange={(e) => field.change(e.target.value)}
            onBlur={field.blur}
            placeholder="Solana address"
            aria-label="Solana address"
            aria-invalid={showError || undefined}
            aria-describedby={showError ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            data-autofocus={autoFocus || undefined}
            aria-keyshortcuts="/"
            className="min-w-0 flex-1 bg-transparent text-body text-fg-1 outline-none placeholder:text-fg-3"
          />
          <SlashHint className="border-hairline text-fg-3" />
        </span>
        <button
          type="button"
          onClick={paste}
          className={buttonClass("secondary", "chip", "shrink-0 focus-visible:outline-offset-[-2px]")}
        >
          Paste
        </button>
      </div>
      {showError ? (
        <p id={errorId} role="alert" className="flex items-start gap-2 px-3 text-footnote text-down">
          <Icon name="warning" size={16} className="mt-px shrink-0" />
          {field.error}
        </p>
      ) : null}
      {/* Looks off until there is an address, but stays a real submit (aria-disabled), so Enter says what is missing. */}
      <button
        type="submit"
        aria-disabled={field.address === null || undefined}
        className={buttonClass(
          "primary",
          "control",
          "w-full aria-disabled:bg-surface-3 aria-disabled:text-fg-3 aria-disabled:hover:brightness-100",
        )}
      >
        Check wallet
      </button>
    </form>
  );
}
