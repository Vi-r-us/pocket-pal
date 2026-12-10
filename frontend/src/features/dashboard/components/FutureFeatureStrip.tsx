import { BellRing, CalendarClock, LineChart, Sparkles } from "lucide-react"

const PLANNED_ITEMS = [
  {
    id: "smart-alerts",
    title: "Smart alerts",
    description: "Customizable threshold notifications across cash & card bills.",
    icon: Sparkles,
  },
  {
    id: "bill-reminders",
    title: "Recurring bills",
    description: "Scheduled utility and subscription reminders before due dates.",
    icon: CalendarClock,
  },
  {
    id: "forecasting",
    title: "Runway forecasting",
    description: "Multi-month cash-flow projections from recurring obligations.",
    icon: LineChart,
  },
] as const

export function FutureFeatureStrip() {
  return (
    <section
      aria-label="Upcoming roadmap capabilities"
      className="rounded-[20px] border border-stroke bg-glass/45 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <BellRing className="size-3.5 text-[var(--v3-accent)]" aria-hidden />
          <span>On the PocketPal roadmap</span>
        </div>
        <span className="rounded-full border border-stroke bg-glass px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          Planned · Preview only
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {PLANNED_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <div
              key={item.id}
              className="flex items-start gap-2.5 rounded-xl border border-stroke/70 bg-glass/60 px-3 py-2.5"
            >
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-stroke bg-chip text-muted-foreground">
                <Icon className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
