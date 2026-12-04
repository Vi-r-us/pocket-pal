import type { LucideIcon } from "lucide-react"
import { CreditCard, Landmark, PiggyBank, Wallet } from "lucide-react"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import type { AccountListItem, AccountType } from "@/types/account"

export const DEFAULT_ACCOUNT_TYPE_ICON: Record<AccountType, LucideIcon> = {
  bank: Landmark,
  savings: PiggyBank,
  cash: Wallet,
  credit_card: CreditCard,
}

export const resolveAccountIcon = (
  account: Pick<AccountListItem, "type" | "icon_key">,
): LucideIcon => {
  const customKey = account.icon_key?.trim()
  if (customKey) {
    return resolveCategoryIcon(customKey)
  }
  return DEFAULT_ACCOUNT_TYPE_ICON[account.type] ?? Wallet
}

export const ACCOUNT_TYPE_MARK_CLASS: Record<AccountType, string> = {
  bank: "acct-type-mark",
  savings: "acct-type-mark is-savings",
  cash: "acct-type-mark is-cash",
  credit_card: "acct-type-mark is-credit_card",
}
