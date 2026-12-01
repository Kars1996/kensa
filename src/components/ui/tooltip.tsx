"use client"

import type { ReactElement, ReactNode } from "react"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "cn"

/**
 * The one look of every tip in the app: the `data-tip` layer, the sidebar tips and the rich tips
 * below. Same surface, same ring, 8px corners, same text size.
 */
export const TIP_SURFACE =
  "rounded-md bg-popover text-xs leading-4 text-popover-foreground shadow-md ring-1 ring-foreground/10"

/** A key cap inside a tip, such as the `⌘K` after a label. */
export const TIP_KEY =
  "inline-flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-foreground/10 px-1 font-sans text-[11px] leading-none text-foreground-muted"

/** A shortcut as key caps. Pass the label for this platform, such as `Ctrl Shift P`. */
function TipKeys({ keys, className }: { keys: string; className?: string }) {
  const parts = /[⌘⇧⌥⌃]/.test(keys) ? [...keys] : keys.split(" ")
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5", className)}>
      {parts
        .filter((part) => part !== " ")
        .map((part, index) => (
          <kbd key={`${part}-${index}`} data-slot="kbd" className={TIP_KEY}>
            {part}
          </kbd>
        ))}
    </span>
  )
}

function TooltipProvider({
  delay = 0,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      {...props}
    />
  )
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 6,
  align = "center",
  alignOffset = 0,
  rich = false,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  > & {
    /** Rich content brings its own padding and may be wider than a plain tip. */
    rich?: boolean
  }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={8}
        className="isolate z-[90]"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            TIP_SURFACE,
            "z-[90] inline-flex w-fit origin-(--transform-origin) items-center gap-1.5 [overflow-wrap:anywhere]",
            rich ? "max-w-[380px] p-0" : "max-w-[300px] px-2 py-1 whitespace-pre-line",
            "data-[side=bottom]:slide-in-from-top-1 data-[side=inline-end]:slide-in-from-left-1 data-[side=inline-start]:slide-in-from-right-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
            className
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

/**
 * A tip with rich content, for example a table. It opens on hover and on keyboard focus after
 * a short wait, stays open while the pointer is over it, and closes on Esc. A click on the
 * trigger does not close it, so the content can follow what the click changed.
 */
function RichTooltip({
  trigger,
  children,
  side = "bottom",
  align = "start",
  delay = 250,
  closeDelay = 120,
  className,
  disabled,
}: {
  /** The element the tip belongs to. It receives the hover and focus handlers. */
  trigger: ReactElement
  children: ReactNode
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  delay?: number
  closeDelay?: number
  className?: string
  disabled?: boolean
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={trigger}
        delay={delay}
        closeDelay={closeDelay}
        closeOnClick={false}
        disabled={disabled}
      />
      <TooltipContent rich side={side} align={align} className={className}>
        {children}
      </TooltipContent>
    </Tooltip>
  )
}

export {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
  RichTooltip,
  TipKeys,
}
