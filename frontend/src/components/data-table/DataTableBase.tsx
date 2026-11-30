import { ArrowDown, ArrowUp, ArrowUpDown, Loader2 } from "lucide-react"
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  type OnChangeFn,
  type RowData,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table"

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: "left" | "right" | "center"
  }
}
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type DataTableBaseProps<TData, TValue> = {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  sorting?: SortingState
  onSortingChange?: OnChangeFn<SortingState>
  isLoading?: boolean
  emptyMessage?: string
  className?: string
  headerClassName?: string
  rowClassName?: (row: TData) => string | undefined
  onRowActivate?: (row: TData) => void
  getRowAriaLabel?: (row: TData) => string
}

const SortingIcon = ({ direction }: { direction: false | "asc" | "desc" }) => {
  if (direction === "asc") return <ArrowUp className="size-4" aria-hidden />
  if (direction === "desc") return <ArrowDown className="size-4" aria-hidden />
  return <ArrowUpDown className="size-4" aria-hidden />
}

const alignClass = (align?: "left" | "right" | "center") => {
  if (align === "right") return "text-right"
  if (align === "center") return "text-center"
  return undefined
}

export const DataTableBase = <TData, TValue>({
  columns,
  data,
  sorting = [],
  onSortingChange,
  isLoading = false,
  emptyMessage = "No records found.",
  className,
  headerClassName,
  rowClassName,
  onRowActivate,
  getRowAriaLabel,
}: DataTableBaseProps<TData, TValue>) => {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    state: { sorting },
    onSortingChange,
  })

  const colSpan = columns.length > 0 ? columns.length : 1
  const rows = table.getRowModel().rows

  return (
    <div className={cn("overflow-x-auto rounded-[15px] border border-stroke", className)}>
      <Table>
        <TableHeader
          className={cn(
            "bg-background-alt [&_tr]:border-b [&_tr]:border-stroke [&_th]:h-[43px] [&_th]:text-[11px] [&_th]:font-semibold [&_th]:text-muted-foreground",
            headerClassName,
          )}
        >
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const canSort = header.column.getCanSort()
                const sortDirection = header.column.getIsSorted()
                const align = header.column.columnDef.meta?.align

                return (
                  <TableHead key={header.id} className={alignClass(align)}>
                    {header.isPlaceholder ? null : canSort ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={cn("h-8 text-[11px] font-semibold", align === "right" ? "-mr-2" : "-ml-2")}
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <SortingIcon direction={sortDirection} />
                      </Button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow>
              <TableCell colSpan={colSpan} className="h-24 text-center">
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Loading...
                </span>
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={colSpan} className="h-24 text-center text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow
                key={row.id}
                className={cn(
                  "border-stroke transition-colors hover:bg-hover",
                  onRowActivate && "cursor-pointer",
                  rowClassName?.(row.original),
                )}
                tabIndex={onRowActivate ? 0 : undefined}
                role={onRowActivate ? "button" : undefined}
                aria-label={onRowActivate ? getRowAriaLabel?.(row.original) : undefined}
                onClick={
                  onRowActivate
                    ? (event) => {
                        const target = event.target as Element
                        if (
                          target.closest(
                            'button, a, input, label, [role="checkbox"], [role="menuitem"]',
                          )
                        ) {
                          return
                        }
                        onRowActivate(row.original)
                      }
                    : undefined
                }
                onKeyDown={
                  onRowActivate
                    ? (event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          onRowActivate(row.original)
                        }
                      }
                    : undefined
                }
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className={alignClass(cell.column.columnDef.meta?.align)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
