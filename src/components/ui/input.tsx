import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "h-12 w-full rounded border border-input bg-background px-4 text-lg placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 file:mr-3 file:h-full file:cursor-pointer file:border-0 file:bg-transparent file:font-semibold file:text-primary",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
