import { useMediaQuery } from "@/hooks/useMediaQuery"

export const useResponsiveTableView = () => {
  const isMobileTableView = useMediaQuery("(max-width: 767px)")
  const isTabletTableView = useMediaQuery("(min-width: 768px) and (max-width: 1279px)")

  return { isMobileTableView, isTabletTableView }
}
