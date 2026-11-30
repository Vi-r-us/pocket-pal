import {
  CalendarDays,
  CircleDollarSign,
  Goal,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptText,
  Settings,
  Wallet,
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  PageHeaderControlsInline,
  PageHeaderControlsMobileToolbar,
} from "@/components/layout/PageHeaderControlsSlot"
import { LiquidGlassFilter } from "@/components/layout/LiquidGlassFilter"
import {
  PageHeaderControlsProvider,
  usePageHeaderControlsContext,
} from "@/contexts/PageHeaderControlsContext"
import {
  APP_HEADER_PRIMARY_ACTION_EVENT,
  type AppHeaderPrimaryActionDetail,
  type AppHeaderPrimaryActionKey,
} from "@/constants/headerActions"
import { ApiError, api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useAuthStore } from "@/stores/useAuthStore"
import { useUIStore } from "@/stores/useUIStore"

const navigationItems = [
  { to: "/dashboard", label: "Dashboard", dockLabel: "Home", icon: LayoutDashboard, dockIcon: Home },
  { to: "/accounts", label: "Accounts", dockLabel: "Accounts", icon: Landmark, dockIcon: Landmark },
  { to: "/transactions", label: "Transactions", dockLabel: "Activity", icon: ReceiptText, dockIcon: ReceiptText },
  { to: "/budgets", label: "Budgets", dockLabel: "Budgets", icon: CircleDollarSign, dockIcon: CircleDollarSign },
  { to: "/goals", label: "Goals", dockLabel: "Goals", icon: Goal, dockIcon: Goal },
  { to: "/settings", label: "Settings", dockLabel: "Settings", icon: Settings, dockIcon: Settings },
]

const mobileDockItems = navigationItems.filter((item) => item.to !== "/settings")

type HeaderContent = {
  eyebrow: string
  title: string
  subtitle: string
}

type HeaderPrimaryAction = {
  label: string
  shortLabel: string
  actionKey: AppHeaderPrimaryActionKey
}

type ApiEnvelope<T> = {
  data: T
}

type UserProfileData = {
  displayName: string
  email: string
  avatarUrl: string
  username: string
  joinedDateLabel: string
}

const pageHeaderContent: Record<string, HeaderContent> = {
  "/dashboard": {
    eyebrow: "PocketPal workspace",
    title: "Dashboard",
    subtitle: "Here's what's happening with your finances today.",
  },
  "/accounts": {
    eyebrow: "Balances & accounts",
    title: "Accounts",
    subtitle: "Track balances and keep every account in sync.",
  },
  "/transactions": {
    eyebrow: "Your financial activity",
    title: "Transactions",
    subtitle: "Every move, beautifully organized.",
  },
  "/budgets": {
    eyebrow: "Monthly limits",
    title: "Budgets",
    subtitle: "Set monthly limits and monitor category-wise progress.",
  },
  "/goals": {
    eyebrow: "Savings milestones",
    title: "Goals",
    subtitle: "Follow your savings milestones and celebrate progress.",
  },
  "/settings": {
    eyebrow: "Workspace preferences",
    title: "Settings",
    subtitle: "Choose a section to manage profile, security, and app controls.",
  },
  "/settings/profile": {
    eyebrow: "Workspace preferences",
    title: "Profile Settings",
    subtitle: "Manage your personal details and account preferences.",
  },
  "/settings/security": {
    eyebrow: "Workspace preferences",
    title: "Security Settings",
    subtitle: "Control account protection and active session security.",
  },
  "/settings/preferences": {
    eyebrow: "Workspace preferences",
    title: "Preferences",
    subtitle: "Customize application defaults and display behavior.",
  },
  "/settings/notifications": {
    eyebrow: "Workspace preferences",
    title: "Notification Settings",
    subtitle: "Choose which alerts and summaries you want to receive.",
  },
  "/settings/categories": {
    eyebrow: "Workspace preferences",
    title: "Category Settings",
    subtitle: "Customize categories to organize your transactions better.",
  },
  "/settings/linked-accounts": {
    eyebrow: "Workspace preferences",
    title: "Linked Accounts",
    subtitle: "Manage account connections and sync status.",
  },
  "/settings/data-privacy": {
    eyebrow: "Workspace preferences",
    title: "Data & Privacy",
    subtitle: "Control exports, retention, and privacy preferences.",
  },
  "/settings/import-data": {
    eyebrow: "Workspace preferences",
    title: "Import Data",
    subtitle: "Upload external files to bring transactions and balances into PocketPal.",
  },
  "/settings/help": {
    eyebrow: "Workspace preferences",
    title: "Help & About",
    subtitle: "Get support resources and app information.",
  },
}

const pageHeaderPrimaryAction: Record<string, HeaderPrimaryAction> = {
  "/accounts": {
    label: "Add Account",
    shortLabel: "Add",
    actionKey: "create-account",
  },
  "/transactions": {
    label: "New transaction",
    shortLabel: "New",
    actionKey: "create-transaction",
  },
  "/budgets": {
    label: "Add Budget",
    shortLabel: "Add",
    actionKey: "create-budget",
  },
  "/settings/categories": {
    label: "Add Category Group",
    shortLabel: "Add",
    actionKey: "create-category-group",
  },
}

const getStringField = (user: Record<string, unknown> | null, key: string) => {
  if (!user) {
    return ""
  }

  const value = user[key]
  if (typeof value === "string" && value.trim()) {
    return value.trim()
  }

  return ""
}

const formatJoinedDate = (rawDate: string) => {
  if (!rawDate) return "Unknown"

  const date = new Date(rawDate)
  if (Number.isNaN(date.getTime())) return "Unknown"

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

const buildUserProfileData = (user: Record<string, unknown> | null): UserProfileData => {
  const displayName =
    getStringField(user, "fullname") ||
    getStringField(user, "fullName") ||
    getStringField(user, "name") ||
    getStringField(user, "username") ||
    "PocketPal User"

  const email = getStringField(user, "email")
  const avatarUrl = getStringField(user, "avatar")
  const username = getStringField(user, "username")
  const joinedRaw = getStringField(user, "createdAt") || getStringField(user, "created_at")

  return {
    displayName,
    email,
    avatarUrl,
    username,
    joinedDateLabel: formatJoinedDate(joinedRaw),
  }
}

const getUserDisplayName = (user: Record<string, unknown> | null) => {
  const fullname = getStringField(user, "fullname")
  if (fullname) {
    return fullname
  }

  const fullName = getStringField(user, "fullName")
  if (fullName) {
    return fullName
  }

  const name = getStringField(user, "name")
  if (name) {
    return name
  }

  const username = getStringField(user, "username")
  if (username) {
    return username
  }

  return "PocketPal User"
}

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }

  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
}

export const AppShell = () => {
  return (
    <PageHeaderControlsProvider>
      <AppShellLayout />
    </PageHeaderControlsProvider>
  )
}

const AppShellLayout = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { headerControls } = usePageHeaderControlsContext()
  const isSidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const isMobileTransactionSelectionActive = useUIStore(
    (state) => state.isMobileTransactionSelectionActive,
  )
  const handleToggleSidebar = useUIStore((state) => state.toggleSidebar)
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const clearUser = useAuthStore((state) => state.clearUser)
  const [isProfilePopoverOpen, setIsProfilePopoverOpen] = useState(false)
  const [isProfileLoading, setIsProfileLoading] = useState(false)
  const [profileLoadError, setProfileLoadError] = useState("")
  const [logoutError, setLogoutError] = useState("")
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const userDisplayName = getUserDisplayName(user)
  const userProfile = useMemo(() => buildUserProfileData(user), [user])
  const headerPrimaryAction = pageHeaderPrimaryAction[location.pathname] ?? null
  const routeHeaderContent = pageHeaderContent[location.pathname] ?? {
    eyebrow: "PocketPal workspace",
    title: "PocketPal",
    subtitle: "Manage your money with clarity and confidence.",
  }
  const title =
    location.pathname === "/dashboard"
      ? `Welcome back, ${userDisplayName}`
      : routeHeaderContent.title

  useEffect(() => {
    let isActive = true

    const hydrateProfile = async () => {
      setIsProfileLoading(true)

      try {
        const response = await api.get<ApiEnvelope<Record<string, unknown>>>("/users/me")
        if (!isActive) return

        if (response?.data && typeof response.data === "object") {
          setUser(response.data)
        }
        setProfileLoadError("")
      } catch {
        if (!isActive) return
        console.warn("[app-shell] /users/me failed after route load", {
          pathname: window.location.pathname,
        })
        setProfileLoadError("Could not refresh profile")
      } finally {
        if (isActive) {
          setIsProfileLoading(false)
        }
      }
    }

    hydrateProfile()

    return () => {
      isActive = false
    }
  }, [setUser])

  const handleLogout = async () => {
    setLogoutError("")
    setIsLoggingOut(true)

    try {
      await api.post("/users/logout", undefined, { retryUnauthorized: false })
    } catch (error) {
      if (error instanceof ApiError && error.status !== 401) {
        setLogoutError("Could not log out. Please try again.")
        setIsLoggingOut(false)
        return
      }
    }

    clearUser()
    navigate("/login", { replace: true })
  }

  const handleHeaderPrimaryActionClick = () => {
    if (!headerPrimaryAction) {
      return
    }

    const event = new CustomEvent<AppHeaderPrimaryActionDetail>(
      APP_HEADER_PRIMARY_ACTION_EVENT,
      { detail: { actionKey: headerPrimaryAction.actionKey } },
    )
    window.dispatchEvent(event)
  }

  const handleOpenSettings = () => {
    setIsProfilePopoverOpen(false)
    navigate("/settings")
  }

  return (
    <div className="min-h-screen text-foreground">
      <LiquidGlassFilter />

      <aside
        aria-label="Main sidebar"
        className={cn(
          "liquid-glass liquid-glass-refract fixed inset-y-0 left-0 z-30 my-3 ml-3 hidden flex-col text-sidebar-foreground transition-[width] duration-300 md:flex",
          "w-[74px] items-center rounded-[20px] px-[7px] py-[18px]",
          isSidebarOpen
            ? "xl:w-[246px] xl:items-stretch xl:rounded-[23px] xl:px-3 xl:pb-3 xl:pt-[18px]"
            : "xl:w-[74px] xl:items-center xl:rounded-[20px] xl:px-[7px] xl:py-[18px]",
        )}
      >
        <div
          className={cn(
            "flex items-center justify-center pb-[30px]",
            isSidebarOpen && "xl:justify-between xl:px-[9px] xl:pb-[26px] xl:pt-[3px]",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="v3-brand-logo inline-grid size-[34px] shrink-0 place-items-center rounded-[12px]">
              <Wallet className="size-[19px]" strokeWidth={2.1} aria-hidden />
            </div>
            <span
              className={cn(
                "hidden truncate text-[17px] font-extrabold tracking-[-0.045em] text-foreground",
                isSidebarOpen && "xl:inline",
              )}
            >
              PocketPal
            </span>
          </div>

          <div
            className={cn(
              "hidden items-center gap-1.5",
              isSidebarOpen ? "xl:flex" : "xl:mt-2 xl:hidden",
            )}
          >
            <span className="rounded-[6px] border border-stroke-strong px-[5px] py-[4px] text-[9px] font-semibold uppercase leading-none tracking-[0.05em] text-muted-foreground">
              Personal
            </span>
            <button
              type="button"
              aria-label="Collapse sidebar"
              onClick={handleToggleSidebar}
              className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            >
              <PanelLeftClose className="size-3.5" aria-hidden />
            </button>
          </div>
        </div>

        {!isSidebarOpen ? (
          <button
            type="button"
            aria-label="Expand sidebar"
            onClick={handleToggleSidebar}
            className="mb-3 hidden size-9 items-center justify-center rounded-[12px] border border-stroke text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring xl:inline-flex"
          >
            <PanelLeftOpen className="size-4" aria-hidden />
          </button>
        ) : null}

        <div
          className={cn(
            "hidden px-3.5 pb-2 text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground",
            isSidebarOpen && "xl:block",
          )}
        >
          Workspace
        </div>

        <nav
          aria-label="Primary"
          className={cn(
            "flex w-full flex-col items-center gap-1",
            isSidebarOpen && "xl:items-stretch",
          )}
        >
          {navigationItems.map((item) => {
            const Icon = item.icon

            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className={({ isActive }) =>
                  cn(
                    "relative flex items-center transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                    "size-[46px] justify-center rounded-[14px] p-0",
                    isSidebarOpen &&
                    "xl:h-auto xl:w-full xl:justify-start xl:gap-[13px] xl:rounded-[13px] xl:px-3.5 xl:py-3 xl:text-[13px]",
                    isActive
                      ? cn(
                        "bg-chip font-bold text-foreground",
                        "before:absolute before:left-[-5px] before:h-6 before:w-[3px] before:rounded-[5px] before:bg-v3-accent before:shadow-[0_0_12px_var(--v3-accent)] before:content-['']",
                        isSidebarOpen && "xl:before:left-0",
                      )
                      : "font-medium text-soft hover:bg-hover hover:text-foreground",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        "size-[18px] shrink-0",
                        isActive ? "text-v3-accent" : "text-current",
                      )}
                      aria-hidden
                    />
                    <span className={cn("hidden truncate", isSidebarOpen && "xl:inline")}>
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>

        <div className="flex-1" />

        <div
          className={cn(
            "flex w-full items-center justify-center border-t border-stroke px-0 pb-0.5 pt-[15px]",
            isSidebarOpen && "xl:justify-start xl:gap-2.5 xl:px-[5px] xl:pt-4",
          )}
        >
          <div className="v3-avatar-orb grid size-[34px] shrink-0 place-items-center rounded-full text-[11px] font-extrabold">
            {getInitials(userProfile.displayName)}
          </div>
          <div className={cn("hidden min-w-0", isSidebarOpen && "xl:block")}>
            <p className="truncate text-xs font-semibold text-foreground">
              {userProfile.displayName}
            </p>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              Your money, in focus
            </p>
          </div>
        </div>
      </aside>

      <div
        className={cn(
          "flex min-h-screen flex-col transition-[margin] duration-300",
          "pb-[calc(6.25rem+env(safe-area-inset-bottom))] md:ml-[86px] md:pb-0",
          isSidebarOpen ? "xl:ml-[259px]" : "xl:ml-[86px]",
        )}
      >
        <main className="min-w-0 flex-1 pb-6 pt-5 sm:pt-6 md:pb-9 md:pt-[31px]">
          <div className="mx-auto w-full max-w-[120rem] px-[18px] md:px-[27px] xl:px-[34px]">
            <header className="flex items-center justify-between gap-3 sm:gap-4">
              <div className="min-w-0 flex-1">
                <p className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.135em] text-v3-accent md:mb-2 md:text-[10px]">
                  {routeHeaderContent.eyebrow}
                </p>
                <h1 className="truncate text-[30px] font-bold leading-[1.08] tracking-[-0.045em] text-foreground md:text-[29px] xl:text-[33px]">
                  {title}
                </h1>
                <p className="mt-[7px] hidden truncate text-xs text-muted-foreground md:block">
                  {routeHeaderContent.subtitle}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-[9px]">
                {headerControls ? (
                  <PageHeaderControlsInline controls={headerControls} />
                ) : null}

                {headerPrimaryAction ? (
                  <Button
                    type="button"
                    onClick={handleHeaderPrimaryActionClick}
                    aria-label={headerPrimaryAction.label}
                    title={headerPrimaryAction.label}
                    className="v3-cta-primary size-[42px] shrink-0 rounded-full p-0 text-xs font-bold md:h-[41px] md:w-auto md:gap-[7px] md:rounded-[13px] md:px-[17px]"
                  >
                    <Plus className="size-[21px] md:size-4" aria-hidden />
                    <span className="hidden md:inline">
                      {headerPrimaryAction.label}
                    </span>
                  </Button>
                ) : null}

                <Popover
                  open={isProfilePopoverOpen}
                  onOpenChange={(open) => {
                    setIsProfilePopoverOpen(open)
                    if (!open) {
                      setLogoutError("")
                    }
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Open profile menu"
                      title="Workspace profile & settings"
                      className="v3-avatar-orb grid size-[35px] shrink-0 place-items-center rounded-full border-2 border-stroke-strong text-[11px] font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Avatar className="size-full bg-transparent">
                        {userProfile.avatarUrl ? (
                          <AvatarImage
                            src={userProfile.avatarUrl}
                            alt={`${userProfile.displayName} avatar`}
                          />
                        ) : null}
                        <AvatarFallback className="bg-transparent text-[11px] font-extrabold text-[#133b28]">
                          {getInitials(userProfile.displayName)}
                        </AvatarFallback>
                      </Avatar>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="liquid-glass-strong w-80 bg-popover/90 p-0">
                    <div className="space-y-3 p-4">
                      <div className="flex items-center gap-3">
                        <Avatar size="lg">
                          {userProfile.avatarUrl ? (
                            <AvatarImage
                              src={userProfile.avatarUrl}
                              alt={`${userProfile.displayName} avatar`}
                            />
                          ) : null}
                          <AvatarFallback className="v3-avatar-orb text-sm font-semibold text-[#133b28]">
                            {getInitials(userProfile.displayName)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {userProfile.displayName}
                          </p>
                          <p className="truncate text-sm text-muted-foreground">
                            {userProfile.email || "No email available"}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-muted-foreground">
                        <p className="inline-flex items-center gap-1.5">
                          <CalendarDays className="size-3.5" aria-hidden />
                          Joined {userProfile.joinedDateLabel}
                        </p>
                        {userProfile.username ? <p>@{userProfile.username}</p> : null}
                        {isProfileLoading ? <p>Refreshing profile...</p> : null}
                        {profileLoadError ? (
                          <p className="text-destructive">{profileLoadError}</p>
                        ) : null}
                        {logoutError ? <p className="text-destructive">{logoutError}</p> : null}
                      </div>

                      <div className="flex flex-col gap-2 border-t border-stroke pt-3">
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-start gap-2 rounded-[11px] border-stroke-strong bg-surface-alt text-foreground hover:bg-raised"
                          onClick={handleOpenSettings}
                        >
                          <Settings className="size-4" aria-hidden />
                          Settings
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-center gap-2 rounded-[11px] border-stroke-strong text-destructive hover:bg-destructive/15"
                          onClick={handleLogout}
                          disabled={isLoggingOut}
                        >
                          <LogOut className="size-4" aria-hidden />
                          {isLoggingOut ? "Logging out..." : "Log out"}
                        </Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </header>

            {headerControls ? (
              <PageHeaderControlsMobileToolbar controls={headerControls} />
            ) : null}

            <div
              key={location.pathname}
              className="app-page-grid mt-[18px] animate-in fade-in-0 slide-in-from-bottom-1 duration-standard ease-enter md:mt-5 xl:mt-[25px]"
            >
              <Outlet />
            </div>
          </div>
        </main>
      </div>

      <nav
        aria-label="Bottom navigation"
        aria-hidden={isMobileTransactionSelectionActive || undefined}
        className={cn(
          "liquid-glass liquid-glass-refract fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100%-2.25rem)] max-w-[390px] -translate-x-1/2 items-center justify-around rounded-[25px] px-1.5 pb-[9px] pt-2 transition-opacity duration-fast md:hidden",
          isMobileTransactionSelectionActive && "pointer-events-none invisible opacity-0",
        )}
      >
        {mobileDockItems.map((item) => {
          const DockIcon = item.dockIcon

          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex min-h-[44px] max-w-[68px] flex-1 flex-col items-center justify-center gap-[3px] rounded-[17px] py-1.5 transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                  isActive
                    ? "bg-chip text-v3-accent"
                    : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              <DockIcon className="size-[19px] shrink-0" aria-hidden />
              <span className="text-[10px] font-semibold leading-none">{item.dockLabel}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
