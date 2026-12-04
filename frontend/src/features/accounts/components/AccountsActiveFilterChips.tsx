import { X } from "lucide-react"
import type {
  AccountActiveFilterChip,
  AccountActiveFilterChipKey,
} from "../types"

type AccountsActiveFilterChipsProps = {
  chips: AccountActiveFilterChip[]
  onRemoveChip: (key: AccountActiveFilterChipKey) => void
  onResetAll: () => void
}

export const AccountsActiveFilterChips = ({
  chips,
  onRemoveChip,
  onResetAll,
}: AccountsActiveFilterChipsProps) => {
  if (chips.length === 0) {
    return null
  }

  return (
    <div
      role="region"
      aria-label="Active account filters"
      className="mb-3.5 flex flex-wrap items-center gap-1.5"
    >
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={() => onRemoveChip(chip.key)}
          aria-label={`Remove ${chip.label} filter (${chip.valueLabel})`}
          className="group inline-flex min-h-[30px] items-center gap-1.5 rounded-[9px] border border-stroke bg-chip px-2.5 py-1 text-[11px] transition-colors hover:border-stroke-strong hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="font-medium text-muted-foreground">{chip.label}:</span>
          <span className="max-w-[180px] truncate font-semibold text-foreground">
            {chip.valueLabel}
          </span>
          <X
            className="size-3 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
            aria-hidden
          />
        </button>
      ))}

      <button
        type="button"
        onClick={onResetAll}
        className="ml-0.5 inline-flex min-h-[30px] items-center rounded-full px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-chip hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Reset all
      </button>
    </div>
  )
}
