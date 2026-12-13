import { Check, ChevronsUpDown } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface PickerOption {
  id: string;
  label: string;
  /** Extra words to match when searching, e.g. a category or code. */
  keywords?: string;
  hint?: ReactNode;
  disabled?: boolean;
}

/** An extra button pinned under the list, e.g. "Add new" or "View full list". */
export interface PickerAction {
  key: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
}

/** A searchable drop-down for long lists (materials, suppliers, POs). */
export function SearchPicker({
  options,
  value,
  onChange,
  placeholder,
  empty = "Nothing found.",
  invalid = false,
  id,
  className,
  actions = [],
}: {
  options: PickerOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  empty?: string;
  invalid?: boolean;
  id?: string;
  className?: string;
  /** Buttons pinned under the list; picking one closes the drop-down first. */
  actions?: PickerAction[];
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn(
            "w-full justify-between font-normal",
            invalid && "border-destructive",
            className,
          )}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(30rem,90vw)] p-0" align="start">
        <Command
          filter={(itemValue, search) =>
            itemValue.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }
        >
          <CommandInput placeholder="Type to search" />
          <CommandList>
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.id}
                  value={`${o.label} ${o.keywords ?? ""} ${o.id}`}
                  disabled={o.disabled ?? false}
                  onSelect={() => {
                    onChange(o.id);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn("mr-2 size-4", value === o.id ? "opacity-100" : "opacity-0")}
                  />
                  <span className="flex-1 truncate">{o.label}</span>
                  {o.hint ? (
                    <span className="ml-2 text-xs text-muted-foreground">{o.hint}</span>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        {actions.length > 0 ? (
          <div className="flex flex-col border-t p-1">
            {actions.map((a) => (
              <button
                key={a.key}
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm font-medium text-primary outline-none hover:bg-accent focus-visible:bg-accent"
                onClick={() => {
                  setOpen(false);
                  a.onSelect();
                }}
              >
                {a.icon}
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
