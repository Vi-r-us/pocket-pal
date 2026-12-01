export type TimePeriod = "AM" | "PM"

export type Time12Parts = {
  hour: number
  minute: number
  period: TimePeriod
}

export const HOURS_12: ReadonlyArray<number> = Array.from({ length: 12 }, (_, index) => index + 1)

export const MINUTES_60: ReadonlyArray<number> = Array.from({ length: 60 }, (_, index) => index)

export const TIME_PERIODS: ReadonlyArray<TimePeriod> = ["AM", "PM"]

export const parseTime24To12Parts = (value: string): Time12Parts => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
  if (!match) {
    return { hour: 9, minute: 0, period: "AM" }
  }

  const hour24 = Number(match[1])
  const minute = Number(match[2])
  const period: TimePeriod = hour24 >= 12 ? "PM" : "AM"
  const hour12 = hour24 % 12 || 12

  return { hour: hour12, minute, period }
}

export const composeTime24From12Parts = ({ hour, minute, period }: Time12Parts): string => {
  const normalizedHour = Math.min(12, Math.max(1, Math.trunc(hour)))
  const normalizedMinute = Math.min(59, Math.max(0, Math.trunc(minute)))
  const hour24 = (normalizedHour % 12) + (period === "PM" ? 12 : 0)

  return `${String(hour24).padStart(2, "0")}:${String(normalizedMinute).padStart(2, "0")}`
}

export const formatTime24ToDisplayLabel = (value: string): string => {
  const parts = parseTime24To12Parts(value)
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")} ${parts.period}`
}

export const getCurrentTime12Parts = (now = new Date()): Time12Parts => {
  const hour24 = now.getHours()
  return {
    hour: hour24 % 12 || 12,
    minute: now.getMinutes(),
    period: hour24 >= 12 ? "PM" : "AM",
  }
}
