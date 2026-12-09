/**
 * Every address field's rules, in one place (the landing's ask box, Check a wallet's field, Watch's wallet field and
 * Check's token field): checked in the browser (base58, 32 bytes) before anything is asked of the server. A pasted
 * explorer link works too: the first valid address inside it is used. A wallet field also takes the example basket.
 */
import { useEffect, useState, type RefObject } from "react";
import { isExampleAddress, isSolanaAddress } from "@/contracts/client";

export const ADDRESS_EMPTY = "Paste a Solana address first.";
export const ADDRESS_INVALID =
  "That isn’t a Solana address. It should be 32 to 44 letters and numbers, with no spaces.";
/** Check's field, when what was typed reads as a token's name: search by name is not offered, so say where to look. */
export const TOKEN_NAME_TYPED =
  "Paste the token’s address, not its name. Find it on the token’s CoinGecko page, or on its page in your wallet app.";

/** The error under a token field: a name typed (short, no address-like run) gets where to find the address. */
export const tokenFieldError = (text: string) =>
  text.trim().length > 0 && text.trim().length < 32 && !/[1-9A-HJ-NP-Za-km-z]{32,}/.test(text)
    ? TOKEN_NAME_TYPED
    : ADDRESS_INVALID;

/** A wallet (or the example basket), or a token's mint. */
export type AddressKind = "wallet" | "token";

/** The address in what was pasted: the whole text, or the first 32 to 44 character base58 run that decodes to 32 bytes. */
export function addressFrom(text: string, kind: AddressKind): string | null {
  const t = text.trim();
  if (kind === "wallet" && isExampleAddress(t)) return t;
  if (isSolanaAddress(t)) return t;
  for (const m of t.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)) if (isSolanaAddress(m[0])) return m[0];
  return null;
}

/**
 * One wallet field's state. The error shows once the person is done with the text (a submit, leaving the field, or a
 * full-length paste) and goes as soon as the text holds an address; a submit with nothing in the field asks for one.
 * Pass the field's `inputRef` when the server draws it: text typed or pasted before the page's script has loaded (a slow
 * phone) is then taken up when the page comes alive, instead of being wiped.
 */
export function useAddressField(kind: AddressKind = "wallet", inputRef?: RefObject<HTMLInputElement | null>) {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [askedEmpty, setAskedEmpty] = useState(false);
  useEffect(() => {
    const early = inputRef?.current?.value ?? "";
    if (!early) return;
    setValue(early);
    if (early.trim().length >= 32) setTouched(true);
  }, [inputRef]);
  const text = value.trim();
  const address = addressFrom(value, kind);
  const error = !text ? (askedEmpty ? ADDRESS_EMPTY : null) : touched && !address ? ADDRESS_INVALID : null;
  return {
    value,
    address,
    error,
    /** Typed or pasted into the field. */
    change: (next: string) => {
      setValue(next);
      setAskedEmpty(false);
      if (next.trim().length >= 32) setTouched(true);
    },
    /** Put text in the field from outside it (the Paste button): it is judged at once. */
    fill: (next: string) => {
      setValue(next);
      setTouched(true);
    },
    blur: () => setTouched(true),
    /** Submitted: the address to open, or null, and then the error says why. */
    submit: (): string | null => {
      setTouched(true);
      setAskedEmpty(!text);
      return address;
    },
  };
}
