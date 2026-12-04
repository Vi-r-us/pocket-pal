import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { AccountViewMode } from "@/features/accounts/types"

export type AppTheme = "light" | "dark" | "system"

type PrefsStore = {
  displayCurrency: string
  theme: AppTheme
  hideAccountBalances: boolean
  accountViewMode: AccountViewMode
  setDisplayCurrency: (currency: string) => void
  setTheme: (theme: AppTheme) => void
  setHideAccountBalances: (hidden: boolean) => void
  toggleHideAccountBalances: () => void
  setAccountViewMode: (mode: AccountViewMode) => void
}

export const usePrefsStore = create<PrefsStore>()(
  persist(
    (set) => ({
      displayCurrency: "INR",
      theme: "system",
      hideAccountBalances: false,
      accountViewMode: "cards",
      setDisplayCurrency: (currency) => set({ displayCurrency: currency }),
      setTheme: (theme) => set({ theme }),
      setHideAccountBalances: (hidden) => set({ hideAccountBalances: hidden }),
      toggleHideAccountBalances: () =>
        set((state) => ({ hideAccountBalances: !state.hideAccountBalances })),
      setAccountViewMode: (mode) => set({ accountViewMode: mode }),
    }),
    {
      name: "prefs-store",
      storage: createJSONStorage(() => localStorage),
    },
  ),
)
