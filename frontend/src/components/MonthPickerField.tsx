import { useEffect, useRef, useState, type ReactNode } from "react";
import { format, parse } from "date-fns";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/monthpicker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type MonthPickerFieldProps = {
  id?: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  minDate?: Date;
  maxDate?: Date;
  className?: string;
  triggerClassName?: string;
  leadingIcon?: ReactNode;
  disabled?: boolean;
  "aria-label"?: string;
};

const toDate = (value: string) => {
  if (!value) return undefined;
  const parsed = parse(value, "yyyy-MM", new Date());
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

export const MonthPickerField = ({
  id,
  value,
  placeholder = "Pick a month",
  onChange,
  minDate,
  maxDate,
  className,
  triggerClassName,
  leadingIcon,
  disabled = false,
  "aria-label": ariaLabel,
}: MonthPickerFieldProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [popoverWidth, setPopoverWidth] = useState<number | undefined>();
  const [open, setOpen] = useState(false);
  const selectedMonth = toDate(value);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateWidth = () => {
      setPopoverWidth(element.getBoundingClientRect().width);
    };

    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [className]);

  const handleMonthSelect = (date: Date) => {
    onChange(format(date, "yyyy-MM"));
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={cn("w-full", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-label={ariaLabel}
            data-empty={!selectedMonth}
            className={cn(
              "w-full justify-between text-left font-normal data-[empty=true]:text-muted-foreground",
              triggerClassName,
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              {leadingIcon ? (
                <span className="shrink-0 text-muted-foreground" aria-hidden>
                  {leadingIcon}
                </span>
              ) : null}
              <span className="truncate">
                {selectedMonth ? (
                  format(selectedMonth, "MMM yyyy")
                ) : (
                  <span>{placeholder}</span>
                )}
              </span>
            </span>
            <ChevronDownIcon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          collisionPadding={12}
          className="w-auto min-w-[272px] p-0"
          style={popoverWidth && popoverWidth >= 272 ? { width: popoverWidth } : undefined}
        >
          <MonthPicker
            selectedMonth={selectedMonth}
            onMonthSelect={handleMonthSelect}
            minDate={minDate}
            maxDate={maxDate}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
};
