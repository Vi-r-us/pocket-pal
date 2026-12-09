const FUTURE_CAPABILITIES = [
  "Bank-linked reserves",
  "Automatic deposits",
  "Smart reminders",
  "AI goal coach",
] as const

export const GoalFutureReleasesNote = () => (
  <aside
    aria-label="Future goal capabilities roadmap note"
    className="flex flex-col gap-3 rounded-[18px] border border-stroke bg-card px-4 py-3.5 text-xs md:flex-row md:items-center md:justify-between md:px-5"
  >
    <div>
      <p className="font-bold text-foreground">
        Not active in this release
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        Informational preview only — PocketPal does not run automated debits,
        bank holds, scheduled alerts, or AI advice.
      </p>
    </div>

    <div className="flex flex-wrap items-center gap-1.5" aria-hidden>
      {FUTURE_CAPABILITIES.map((label) => (
        <span
          key={label}
          className="rounded-full border border-stroke bg-chip px-2.5 py-1 text-[10.5px] font-medium text-muted-foreground"
        >
          {label}
        </span>
      ))}
    </div>
  </aside>
)
