"use client";

import React, { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
} from "@tanstack/react-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { useModal } from "@/components/modals/modal-context";

const STATE_ABBREV_TO_NAME: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

interface Casino {
  id: number;
  name: string;
  state: string;
  version: number;
  createdAt: string | null;
  hasGoodOffer?: boolean;
}

interface CasinoOffer {
  id: number;
  offerName: string;
  offerType: string | null;
  expectedDeposit: number | null;
  expectedBonus: number | null;
  version: number;
  createdAt: string | null;
  casinoName: string;
  isGoodOffer?: boolean;
}

interface DataResponse {
  items: Casino[] | CasinoOffer[];
  nextCursor: string | null;
}

function formatDate(dateString: string | null): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  return `${month}/${day}/${year}`;
}

function getStateFullName(abbrev: string): string {
  return STATE_ABBREV_TO_NAME[abbrev] || abbrev;
}

function isNewItem(createdAt: string | null, thresholdHours: number = 24): boolean {
  if (!createdAt) return false;
  const created = new Date(createdAt);
  const now = new Date();
  const diffHours = (now.getTime() - created.getTime()) / (1000 * 60 * 60);
  return diffHours <= thresholdHours;
}

async function fetchData(
  type: "casinos" | "offers",
  pageParam: string | null
): Promise<DataResponse> {
  const params = new URLSearchParams({
    type,
    limit: "1000", // Fetch more data for client-side pagination
  });
  if (pageParam) {
    params.append("cursor", pageParam);
  }

  const response = await fetch(`/api/weekly-activity?${params.toString()}`);
  if (!response.ok) {
    throw new Error("Failed to fetch data");
  }
  return response.json();
}

function CasinosTable() {
  const [sorting, setSorting] = React.useState<SortingState>([
    { id: "name", desc: false },
  ]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const { openCasinoModal } = useModal();

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["weekly-activity", "casinos"],
    queryFn: ({ pageParam }) => fetchData("casinos", pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: null as string | null,
  });

  // Fetch all pages if there are more
  React.useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const allCasinos = useMemo(() => {
    return (data?.pages ?? []).flatMap((page) => page.items as Casino[]);
  }, [data]);

  const columns = useMemo<ColumnDef<Casino>[]>(
    () => [
      {
        accessorKey: "version",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Version
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => {
          const version = row.getValue("version") as number;
          return version === 1 ? "New" : "Existing";
        },
        enableHiding: true,
      },
      {
        accessorKey: "state",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              State
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => getStateFullName(row.getValue("state")),
        enableColumnFilter: true,
      },
      {
        accessorKey: "name",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Name
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        enableColumnFilter: true,
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Created At
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => formatDate(row.getValue("createdAt")),
      },
    ],
    []
  );

  const table = useReactTable({
    data: allCasinos,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    initialState: {
      pagination: {
        pageSize: 10,
      },
    },
    state: {
      sorting,
      columnFilters,
    },
  });

  if (isLoading) {
    return (
      <Card className="flex-1 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">All Casinos</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-muted-foreground">Loading...</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="flex-1 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">All Casinos</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-destructive">Error loading casinos</p>
        </CardContent>
      </Card>
    );
  }

  if (allCasinos.length === 0) {
    return (
      <Card className="flex-1 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">All Casinos</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-muted-foreground">No casinos found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="flex-1 flex flex-col h-[600px]">
      <CardHeader className="pb-3 flex-shrink-0">
        <CardTitle className="text-sm">All Casinos</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col overflow-hidden min-h-0">
        <div className="flex-1 overflow-auto min-h-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="sticky top-0 bg-background z-10">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className="border-b">
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="text-left p-3 font-medium whitespace-nowrap text-xs bg-background"
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => {
                  // Get latest version from all items
                  const allItems = (data?.pages ?? []).flatMap((page) => page.items as Casino[]);
                  const latestVersion = allItems.length > 0 
                    ? Math.max(...allItems.map(item => item.version))
                    : null;
                  const isOldVersion = latestVersion !== null && row.original.version < latestVersion;
                  const isNewVersion = latestVersion !== null && row.original.version === latestVersion && !isOldVersion;
                  // A casino is "new" if it's in the latest version and not version 0
                  // The API already filters to only return casinos from version 1 that don't exist in version 0
                  const isNew = isNewVersion && row.original.version > 0;
                  const hasGoodOffer = row.original.hasGoodOffer ?? false;
                  
                  return (
                    <tr
                      key={row.id}
                      onClick={(e) => {
                        // Don't trigger if clicking on a button or interactive element
                        const target = e.target as HTMLElement;
                        if (target.tagName === "BUTTON" || target.closest("button")) {
                          return;
                        }
                        openCasinoModal(row.original.id);
                      }}
                      className={`border-b hover:bg-muted/50 relative cursor-pointer ${
                        isNew ? "bg-green-50 dark:bg-green-950/20 border-l-4 border-l-green-500" : ""
                      } ${
                        isOldVersion || row.original.version === 0 ? "bg-gray-100 dark:bg-gray-900/30 text-muted-foreground opacity-60" : ""
                      } ${
                        hasGoodOffer ? "border-2 border-green-700 dark:border-green-600" : ""
                      }`}
                    >
                      {hasGoodOffer && (
                        <span className="absolute top-0 right-0 bg-green-700 dark:bg-green-600 text-white text-[10px] px-2 py-0.5 rounded-bl-md rounded-tr-md font-medium">
                          Good offer
                        </span>
                      )}
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="p-3 text-xs">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex items-center justify-between mt-4 pt-4 border-t flex-shrink-0">
          <div className="text-xs text-muted-foreground">
            Showing {table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1} to{" "}
            {Math.min(
              (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
              table.getFilteredRowModel().rows.length
            )}{" "}
            of {table.getFilteredRowModel().rows.length} results
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="px-3 py-1 text-xs border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Previous
            </button>
            <span className="text-xs text-muted-foreground">
              Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
            </span>
            <button
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="px-3 py-1 text-xs border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Next
            </button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function OffersTable() {
  const [sorting, setSorting] = React.useState<SortingState>([
    { id: "casinoName", desc: false },
  ]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const { openOfferModal } = useModal();

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["weekly-activity", "offers"],
    queryFn: ({ pageParam }) => fetchData("offers", pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: null as string | null,
  });

  // Fetch all pages if there are more
  React.useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const allOffers = useMemo(() => {
    return (data?.pages ?? []).flatMap((page) => page.items as CasinoOffer[]);
  }, [data]);

  const columns = useMemo<ColumnDef<CasinoOffer>[]>(
    () => [
      {
        accessorKey: "version",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Version
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => {
          const version = row.getValue("version") as number;
          return version === 1 ? "New" : "Existing";
        },
        enableHiding: true,
      },
      {
        accessorKey: "casinoName",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Casino Name
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        enableColumnFilter: true,
      },
      {
        accessorKey: "offerName",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Offer Name
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        enableColumnFilter: true,
      },
      {
        accessorKey: "offerType",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Offer Type
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => row.getValue("offerType") || "-",
        enableColumnFilter: true,
      },
      {
        accessorKey: "expectedDeposit",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Expected Deposit
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => {
          const value = row.getValue("expectedDeposit") as number | null;
          return value ? `$${value.toLocaleString()}` : "-";
        },
      },
      {
        accessorKey: "expectedBonus",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Bonus
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => {
          const value = row.getValue("expectedBonus") as number | null;
          return value ? `$${value.toLocaleString()}` : "-";
        },
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => {
          return (
            <button
              className="flex items-center gap-1 hover:text-foreground text-xs"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            >
              Created At
              {column.getIsSorted() === "asc" ? (
                <ArrowUp className="h-3 w-3" />
              ) : column.getIsSorted() === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUpDown className="h-3 w-3" />
              )}
            </button>
          );
        },
        cell: ({ row }) => formatDate(row.getValue("createdAt")),
      },
    ],
    []
  );

  const table = useReactTable({
    data: allOffers,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    initialState: {
      pagination: {
        pageSize: 10,
      },
    },
    state: {
      sorting,
      columnFilters,
    },
  });

  if (isLoading) {
    return (
      <Card className="flex-1 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Casino Promotional Offers</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-muted-foreground">Loading...</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="flex-1 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Casino Promotional Offers</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-destructive">Error loading offers</p>
        </CardContent>
      </Card>
    );
  }

  if (allOffers.length === 0) {
    return (
      <Card className="flex-1 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Casino Promotional Offers</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-muted-foreground">No offers found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="flex-1 flex flex-col h-[600px]">
      <CardHeader className="pb-3 flex-shrink-0">
        <CardTitle className="text-sm">Casino Promotional Offers</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col overflow-hidden min-h-0">
        <div className="flex-1 overflow-auto min-h-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="sticky top-0 bg-background z-10">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className="border-b">
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="text-left p-3 font-medium whitespace-nowrap text-xs bg-background"
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => {
                  // Get latest version from all items
                  const allItems = (data?.pages ?? []).flatMap((page) => page.items as CasinoOffer[]);
                  const latestVersion = allItems.length > 0 
                    ? Math.max(...allItems.map(item => item.version))
                    : null;
                  const isOldVersion = latestVersion !== null && row.original.version < latestVersion;
                  const isNewVersion = latestVersion !== null && row.original.version === latestVersion && !isOldVersion;
                  // An offer is "new" if it's in the latest version and not version 0
                  // The API already filters to only return offers from version 1 that don't exist in version 0
                  const isNew = isNewVersion && row.original.version > 0;
                  const isGoodOffer = row.original.isGoodOffer ?? false;
                  
                  return (
                    <tr
                      key={row.id}
                      onClick={(e) => {
                        // Don't trigger if clicking on a button or interactive element
                        const target = e.target as HTMLElement;
                        if (target.tagName === "BUTTON" || target.closest("button")) {
                          return;
                        }
                        openOfferModal(row.original.id);
                      }}
                      className={`border-b hover:bg-muted/50 relative cursor-pointer ${
                        isNew ? "bg-green-50 dark:bg-green-950/20 border-l-4 border-l-green-500" : ""
                      } ${
                        isOldVersion || row.original.version === 0 ? "bg-gray-100 dark:bg-gray-900/30 text-muted-foreground opacity-60" : ""
                      } ${
                        isGoodOffer ? "border-2 border-green-700 dark:border-green-600" : ""
                      }`}
                    >
                      {isGoodOffer && (
                        <span className="absolute top-0 right-0 bg-green-700 dark:bg-green-600 text-white text-[10px] px-2 py-0.5 rounded-bl-md rounded-tr-md font-medium">
                          Good offer
                        </span>
                      )}
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="p-3 text-xs">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex items-center justify-between mt-4 pt-4 border-t flex-shrink-0">
          <div className="text-xs text-muted-foreground">
            Showing {table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1} to{" "}
            {Math.min(
              (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
              table.getFilteredRowModel().rows.length
            )}{" "}
            of {table.getFilteredRowModel().rows.length} results
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="px-3 py-1 text-xs border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Previous
            </button>
            <span className="text-xs text-muted-foreground">
              Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
            </span>
            <button
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="px-3 py-1 text-xs border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Next
            </button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function BarChartWidget() {
  return (
    <div className="flex flex-col lg:flex-row gap-6 w-full">
      <div className="flex-1 w-full lg:w-1/2">
        <CasinosTable />
      </div>
      <div className="flex-1 w-full lg:w-1/2">
        <OffersTable />
      </div>
    </div>
  );
}
