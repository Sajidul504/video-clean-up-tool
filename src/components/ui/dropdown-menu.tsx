/**
 * A small dropdown menu.
 *
 * It closes when an item is chosen, on Escape and on a click anywhere else.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

const MenuContext = React.createContext<{ close: () => void }>({ close: () => {} });

/* Dropdown Menu Content */
export interface DropdownMenuContentProps extends React.HTMLAttributes<HTMLDivElement> {
  align?: "start" | "center" | "end";
}

const DropdownMenuContent = React.forwardRef<HTMLDivElement, DropdownMenuContentProps>(
  ({ className, children, align = "end", ...props }, ref) => {
    return (
      <div
        ref={ref}
        role="menu"
        className={cn(
          "absolute top-full z-50 mt-2 min-w-[15rem] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl",
          "origin-top-right animate-[menu-in_120ms_ease-out]",
          align === "start" && "left-0 origin-top-left",
          align === "center" && "left-1/2 -translate-x-1/2 origin-top",
          align === "end" && "right-0",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
DropdownMenuContent.displayName = "DropdownMenuContent";

const itemClasses =
  "relative flex w-full cursor-default select-none items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-foreground outline-none transition-colors " +
  "hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50 " +
  "[&>svg:first-child]:h-4 [&>svg:first-child]:w-4 [&>svg:first-child]:shrink-0 [&>svg:first-child]:text-muted-foreground";

/* Dropdown Menu Item */
export interface DropdownMenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Keyboard shortcut shown on the right, such as "Ctrl+S" */
  shortcut?: string;
  inset?: boolean;
}

const DropdownMenuItem = React.forwardRef<HTMLButtonElement, DropdownMenuItemProps>(
  ({ className, children, shortcut, inset, onClick, ...props }, ref) => {
    const { close } = React.useContext(MenuContext);
    return (
      <button
        ref={ref}
        type="button"
        role="menuitem"
        className={cn(itemClasses, inset && "pl-9", className)}
        onClick={(e) => {
          close();
          onClick?.(e);
        }}
        {...props}
      >
        {children}
        {shortcut && (
          <kbd className="ml-auto pl-4 font-sans text-xs tracking-wide text-muted-foreground">
            {shortcut}
          </kbd>
        )}
      </button>
    );
  }
);
DropdownMenuItem.displayName = "DropdownMenuItem";

/* Dropdown Menu Separator */
export interface DropdownMenuSeparatorProps extends React.HTMLAttributes<HTMLDivElement> {}

const DropdownMenuSeparator = React.forwardRef<HTMLDivElement, DropdownMenuSeparatorProps>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        role="separator"
        className={cn("-mx-1.5 my-1.5 h-px bg-border", className)}
        {...props}
      />
    );
  }
);
DropdownMenuSeparator.displayName = "DropdownMenuSeparator";

/* Dropdown Menu Label */
export interface DropdownMenuLabelProps extends React.HTMLAttributes<HTMLDivElement> {
  inset?: boolean;
}

const DropdownMenuLabel = React.forwardRef<HTMLDivElement, DropdownMenuLabelProps>(
  ({ className, inset, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          "px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground",
          inset && "pl-9",
          className
        )}
        {...props}
      />
    );
  }
);
DropdownMenuLabel.displayName = "DropdownMenuLabel";

/* Full Dropdown Menu Component */
export interface DropdownMenuComponentProps {
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: "start" | "center" | "end";
}

export function DropdownMenu({ trigger, children, align = "end" }: DropdownMenuComponentProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setIsOpen(false), []);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  return (
    <MenuContext.Provider value={{ close }}>
      <div ref={containerRef} className="relative inline-block">
        <div onClick={() => setIsOpen(!isOpen)}>{trigger}</div>
        {isOpen && <DropdownMenuContent align={align}>{children}</DropdownMenuContent>}
      </div>
    </MenuContext.Provider>
  );
}

/* Dropdown Menu Sub components for nested menus */
export interface DropdownMenuSubProps {
  children: React.ReactNode;
  onOpenChange?: (open: boolean) => void;
}

export function DropdownMenuSub({ children, onOpenChange }: DropdownMenuSubProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  const handleOpenChange = React.useCallback(
    (open: boolean) => {
      setIsOpen(open);
      onOpenChange?.(open);
    },
    [onOpenChange]
  );

  return (
    <div className="relative" onMouseLeave={() => handleOpenChange(false)}>
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child)) {
          if (child.type === DropdownMenuSubTrigger) {
            return React.cloneElement(child as React.ReactElement<any>, {
              onMouseEnter: () => handleOpenChange(true),
              onClick: () => handleOpenChange(!isOpen),
              "aria-expanded": isOpen,
            });
          }
          if (child.type === DropdownMenuSubContent) {
            return isOpen ? (
              // The padding bridges the gap, so the pointer can reach the submenu
              <div className="absolute right-full top-0 pr-2">{child}</div>
            ) : null;
          }
        }
        return child;
      })}
    </div>
  );
}

/* Dropdown Menu Sub Trigger */
export interface DropdownMenuSubTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  inset?: boolean;
}

export const DropdownMenuSubTrigger = React.forwardRef<
  HTMLButtonElement,
  DropdownMenuSubTriggerProps
>(({ className, inset, children, ...props }, ref) => {
  return (
    <button
      ref={ref}
      type="button"
      role="menuitem"
      aria-haspopup="menu"
      className={cn(itemClasses, inset && "pl-9", className)}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto h-4 w-4 text-muted-foreground" />
    </button>
  );
});
DropdownMenuSubTrigger.displayName = "DropdownMenuSubTrigger";

/* Dropdown Menu Sub Content */
export interface DropdownMenuSubContentProps extends React.HTMLAttributes<HTMLDivElement> {}

const DropdownMenuSubContent = React.forwardRef<
  HTMLDivElement,
  DropdownMenuSubContentProps
>(({ className, children, ...props }, ref) => {
  return (
    <div
      ref={ref}
      role="menu"
      className={cn(
        "z-50 min-w-[13rem] max-w-[18rem] overflow-hidden rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
});
DropdownMenuSubContent.displayName = "DropdownMenuSubContent";

/* Chevron Right Icon for submenu indicator */
function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuSubContent,
};
