/**
 * A small "i" button that explains the figure next to it. Opens on hover (desktop) and on
 * tap or keyboard (touch, screen readers) – a Base UI popover, so focus and dismissal are
 * handled for us.
 */
import { Popover } from "@base-ui/react/popover";
import type { ReactNode } from "react";

interface Props {
  /** accessible name, e.g. "About the price" */
  label: string;
  children: ReactNode;
}

export default function InfoDot({ label, children }: Props) {
  return (
    <Popover.Root>
      <Popover.Trigger className="info-dot" aria-label={label} openOnHover delay={120} closeDelay={120}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
          <path d="M8 7.2v4.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} collisionPadding={12} className="info-pos">
          <Popover.Popup className="info-pop">{children}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
