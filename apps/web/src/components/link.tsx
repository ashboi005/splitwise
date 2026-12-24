"use client";

import { buttonVariants } from "@splitwise/ui/components/button";
import { cn } from "@splitwise/ui/lib/utils";

import { navigate } from "@/lib/router";

/** A normal link that switches screens without leaving the page. */
export function Link({
  to,
  replace,
  ...props
}: { to: string; replace?: boolean } & Omit<React.ComponentProps<"a">, "href">) {
  return (
    <a
      {...props}
      href={to}
      onClick={(event) => {
        props.onClick?.(event);
        const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
        if (event.defaultPrevented || newTab || event.button !== 0) return;
        event.preventDefault();
        navigate(to, { replace });
      }}
    />
  );
}

/** Looks like a button, but goes somewhere, so it stays a real link. */
export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: React.ComponentProps<typeof Link> & Parameters<typeof buttonVariants>[0]) {
  return <Link {...props} className={cn(buttonVariants({ variant, size }), className)} />;
}
