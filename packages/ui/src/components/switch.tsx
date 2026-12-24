"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@splitwise/ui/lib/utils";

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full bg-input p-0.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 data-checked:bg-primary data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-6 rounded-full bg-card transition-transform data-checked:translate-x-5" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
