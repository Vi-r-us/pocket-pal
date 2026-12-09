import {
  ChevronRight,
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { TooltipProvider } from "@/components/ui/tooltip"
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
import { useMediaQuery } from "@/hooks/useMediaQuery"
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
    subtitle: "Track recorded balances, assets, and account settings.",
  },
  "/transactions": {
    eyebrow: "Your financial activity",
    title: "Transactions",
    subtitle: "Every move, beautifully organized.",
  },
  "/budgets": {
    eyebrow: "Monthly limits",
    title: "Budgets",
    subtitle: "A little clarity for every monthly decision.",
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
  "/goals": {
    label: "New goal",
    shortLabel: "New",
    actionKey: "create-goal",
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

const buildUserProfileData = (user: Record<string, unknown> | null): UserProfileData => {
  const displayName =
    getStringField(user, "fullname") ||
    getStringField(user, "fullName") ||
    getStringField(user, "name") ||
    getStringField(user, "username") ||
    "PocketPal User"

  const email = getStringField(user, "email")
  const avatarUrl = getStringField(user, "avatar")

  return {
    displayName,
    email,
    avatarUrl,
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
    <TooltipProvider delayDuration={250}>
      <PageHeaderControlsProvider>
        <AppShellLayout />
      </PageHeaderControlsProvider>
    </TooltipProvider>
  )
}

type ProfileMenuContentProps = {
  userProfile: UserProfileData
  isProfileLoading: boolean
  profileLoadError: string
  logoutError: string
  isLoggingOut: boolean
  onOpenSettings: () => void
  onLogout: () => void
}

const ProfileMenuContent = ({
  userProfile,
  isProfileLoading,
  profileLoadError,
  logoutError,
  isLoggingOut,
  onOpenSettings,
  onLogout,
}: ProfileMenuContentProps) => {
  return (
    <div>
      <div className="flex items-center gap-3 px-0.5 pb-3 pt-1">
        <div className="grid size-[45px] shrink-0 place-items-center overflow-hidden rounded-[15px] border border-white/20 bg-gradient-to-br from-[#9eecb9] to-[#39815c] text-[#173923]">
          <Avatar className="size-full rounded-none bg-transparent">
            {userProfile.avatarUrl ? (
              <AvatarImage
                src={userProfile.avatarUrl}
                alt={`${userProfile.displayName} avatar`}
                className="object-cover"
              />
            ) : null}
            <AvatarFallback className="rounded-none bg-transparent text-sm font-extrabold text-[#173923]">
              {getInitials(userProfile.displayName)}
            </AvatarFallback>
          </Avatar>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold leading-[1.35] text-foreground">
            {userProfile.displayName}
          </p>
          <p className="mt-[3px] truncate text-[11px] leading-[1.4] text-muted-foreground">
            {userProfile.email || "No email available"}
          </p>
        </div>
      </div>

      {isProfileLoading || profileLoadError || logoutError ? (
        <div className="space-y-1 pb-2 text-[11px]">
          {isProfileLoading ? (
            <p className="text-muted-foreground">Refreshing profile...</p>
          ) : null}
          {profileLoadError ? (
            <p className="text-destructive" role="alert">
              {profileLoadError}
            </p>
          ) : null}
          {logoutError ? (
            <p className="text-destructive" role="alert">
              {logoutError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="my-0.5 border-t border-stroke" />

      <div className="flex flex-col gap-0.5 pt-1.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-[12px] px-[11px] py-3 text-left text-xs font-semibold text-soft transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="size-4 shrink-0" aria-hidden />
          <span>Settings</span>
          <ChevronRight className="ml-auto size-4 shrink-0 opacity-60" aria-hidden />
        </button>

        <button
          type="button"
          onClick={onLogout}
          disabled={isLoggingOut}
          className="flex w-full items-center gap-2.5 rounded-[12px] px-[11px] py-3 text-left text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <LogOut className="size-4 shrink-0" aria-hidden />
          <span>{isLoggingOut ? "Logging out..." : "Log out"}</span>
        </button>
      </div>
    </div>
  )
}

const AppShellLayout = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const { headerControls } = usePageHeaderControlsContext()
  const isSidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const isMobileTransactionSelectionActive = useUIStore(
    (state) => state.isMobileTransactionSelectionActive,
  )
  const handleToggleSidebar = useUIStore((state) => state.toggleSidebar)
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const clearUser = useAuthStore((state) => state.clearUser)
  const [isHeaderProfileOpen, setIsHeaderProfileOpen] = useState(false)
  const [isSidebarProfileOpen, setIsSidebarProfileOpen] = useState(false)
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
    setIsHeaderProfileOpen(false)
    setIsSidebarProfileOpen(false)
    navigate("/settings")
  }

  const profileMenuNode = (
    <ProfileMenuContent
      userProfile={userProfile}
      isProfileLoading={isProfileLoading}
      profileLoadError={profileLoadError}
      logoutError={logoutError}
      isLoggingOut={isLoggingOut}
      onOpenSettings={handleOpenSettings}
      onLogout={handleLogout}
    />
  )

  const headerAvatarButton = (
    <button
      type="button"
      aria-label="Open profile menu"
      title="Open account menu"
      className="v3-avatar-orb grid size-[35px] shrink-0 cursor-pointer place-items-center rounded-full border-2 border-stroke-strong text-[11px] font-extrabold transition-shadow hover:shadow-[0_0_0_3px_color-mix(in_srgb,var(--v3-accent)_22%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
  )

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
            {/* <span className="rounded-[6px] border border-stroke-strong px-[5px] py-[4px] text-[9px] font-semibold uppercase leading-none tracking-[0.05em] text-muted-foreground">
              Personal
            </span> */}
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

        <div className="border-t border-stroke pt-[15px] xl:pt-4">
          <Popover
            open={isSidebarProfileOpen}
            onOpenChange={(open) => {
              setIsSidebarProfileOpen(open)
              if (open) {
                setIsHeaderProfileOpen(false)
              } else {
                setLogoutError("")
              }
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Open profile menu"
                title="Open account menu"
                className={cn(
                  "group flex w-full cursor-pointer items-center justify-center rounded-[12px] py-1.5 text-left transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                  isSidebarOpen && "xl:justify-start xl:gap-2.5 xl:px-[5px]",
                )}
              >
                <div className="v3-avatar-orb grid size-[34px] shrink-0 place-items-center rounded-full text-[11px] font-extrabold transition-shadow group-hover:shadow-[0_0_0_3px_color-mix(in_srgb,var(--v3-accent)_22%,transparent)]">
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
              </button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              sideOffset={10}
              collisionPadding={16}
              className="v4-profile-card z-50 w-[285px] max-w-[calc(100vw-24px)] bg-transparent p-[15px] text-foreground outline-none"
            >
              {profileMenuNode}
            </PopoverContent>
          </Popover>
        </div>
      </aside>

      <div
        className={cn(
          "flex min-h-screen flex-col transition-[margin] duration-300",
          "pb-[calc(8.5rem+env(safe-area-inset-bottom))] md:ml-[86px] md:pb-0",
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

                {isCompactViewport ? (
                  <Sheet
                    open={isHeaderProfileOpen}
                    onOpenChange={(open) => {
                      setIsHeaderProfileOpen(open)
                      if (!open) {
                        setLogoutError("")
                      }
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setIsHeaderProfileOpen(true)}
                      aria-label="Open profile menu"
                      aria-haspopup="dialog"
                      aria-expanded={isHeaderProfileOpen}
                      title="Open account menu"
                      className="v3-avatar-orb grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-stroke-strong text-[11px] font-extrabold transition-shadow hover:shadow-[0_0_0_3px_color-mix(in_srgb,var(--v3-accent)_22%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                    <SheetContent
                      side="bottom"
                      showCloseButton={false}
                      className="v4-profile-card max-h-[82dvh] overflow-y-auto rounded-b-none rounded-t-[26px] border-x-0 border-b-0 bg-transparent px-[21px] pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3 text-foreground"
                    >
                      <div
                        className="mx-auto mb-4 h-[5px] w-[37px] rounded-full bg-stroke-strong"
                        aria-hidden
                      />
                      <SheetTitle className="sr-only">Account menu</SheetTitle>
                      <SheetDescription className="sr-only">
                        Manage workspace settings or log out of PocketPal.
                      </SheetDescription>
                      {profileMenuNode}
                    </SheetContent>
                  </Sheet>
                ) : (
                  <Popover
                    open={isHeaderProfileOpen}
                    onOpenChange={(open) => {
                      setIsHeaderProfileOpen(open)
                      if (open) {
                        setIsSidebarProfileOpen(false)
                      } else {
                        setLogoutError("")
                      }
                    }}
                  >
                    <PopoverTrigger asChild>{headerAvatarButton}</PopoverTrigger>
                    <PopoverContent
                      align="end"
                      sideOffset={8}
                      collisionPadding={16}
                      className="v4-profile-card z-50 w-[285px] max-w-[calc(100vw-24px)] bg-transparent p-[15px] text-foreground outline-none"
                    >
                      {profileMenuNode}
                    </PopoverContent>
                  </Popover>
                )}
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
          "v4-dock-surface fixed bottom-[max(1.125rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100%-2.25rem)] max-w-[390px] -translate-x-1/2 items-center justify-around rounded-[25px] px-[7px] pb-2.5 pt-[9px] transition-opacity duration-fast md:hidden",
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
                  "flex min-h-[44px] max-w-[63px] flex-1 flex-col items-center justify-center gap-[3px] rounded-[17px] pb-1.5 pt-2 transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                  isActive
                    ? "bg-[var(--dock-active)] text-v3-accent shadow-[inset_0_1px_0_var(--stroke-strong)]"
                    : "text-soft hover:text-foreground",
                )
              }
            >
              <DockIcon className="size-5 shrink-0" aria-hidden />
              <span className="text-[10px] font-bold leading-none">{item.dockLabel}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
