/** A native select drawn like the app's fields: no browser chevron, the app's own 16 px one 12 px from the right. */
import type { SelectHTMLAttributes } from "react";
import { Icon } from "@/components/Icon";

export function Select({
  wrap = "",
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { wrap?: string }) {
  return (
    <span className={`relative inline-flex ${wrap}`}>
      <select {...rest} className={`appearance-none pr-9 ${className}`}>
        {children}
      </select>
      <Icon name="down" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-2" />
    </span>
  );
}
