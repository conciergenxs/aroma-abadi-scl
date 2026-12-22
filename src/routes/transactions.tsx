import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell, SectionCard } from "@/components/scl/app-shell";
import {
  useTransactionsStore,
  formatIDR,
  txStatusBadge,
  txStatusSubtext,
  TX_STATUSES,
  type Transaction,
  type TxStatus,
} from "@/components/scl/transactions-store";
import { usePermission, usePreviewGate } from "@/components/scl/permission-preview";
import { fmtDateEN, fmtNum } from "@/lib/fmt";
import { AlertTriangle, Search, Receipt, TrendingUp, Wallet, Package, X } from "lucide-react";
import { TransactionPeek } from "@/components/scl/transaction-peek";
import { useLiveContacts } from "@/components/scl/contacts-store";
import { PurchaseOrigin } from "@/components/scl/purchase-origin";
import { isOpenComplaint, useComplaintsStore } from "@/components/scl/complaints-store";

export const Route = createFileRoute("/transactions")({
  // ?tx=<id> opens that order straight away — used by links from elsewhere
  // (e.g. a referral's transaction).
  validateSearch: (search: Record<string, unknown>): { tx?: string } =>
    typeof search.tx === "string" ? { tx: search.tx } : {},
  head: () => ({
    meta: [
      { title: "Transaction Records · Aroma Abadi" },
      { property: "og:title", content: "Transaction Records · Aroma Abadi" },
    ],
  }),
  component: TransactionsPage,
});

/** The Jakarta calendar date an order falls on, as YYYY-MM-DD. Built from
 * epoch milliseconds so it reads the same in Node and in the browser. */
function wibDay(iso: string) {
  return new Date(new Date(iso).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The table lists distinct products. An order can carry the same SKU on two
 * lines, and repeating the name tells the reader nothing — the quantities are
 * summed instead. The peek still shows the real lines. */
function distinctItems(items: Transaction["items"]) {
  const merged = new Map<string, { skuId: string; skuName: string; qty: number }>();
  for (const i of items) {
    const seen = merged.get(i.skuId);
    if (seen) seen.qty += i.qty;
    else merged.set(i.skuId, { skuId: i.skuId, skuName: i.skuName, qty: i.qty });
  }
  return [...merged.values()];
}

/** At most three rows in the cell. Past that the third becomes the way in to
 * the full list rather than an arbitrary third product. */
const ITEM_ROWS = 3;

const PAGE_NAV_BTN =
  "press tap h-7 rounded border border-border bg-card/40 px-2.5 text-[11px] font-medium " +
  "enabled:hover:bg-white enabled:hover:border-gray-300 enabled:hover:text-foreground " +
  "disabled:opacity-40 disabled:cursor-not-allowed transition-colors";

function TransactionsPage() {
  usePreviewGate("transactions");
  // The ledger itself is read-only, but drilling into an order shows every
  // line, its quantities and the customer behind it — that is its own call.
  const detailGate = usePermission("transactions-detail");
  const navigate = useNavigate();
  const { transactions } = useTransactionsStore();
  const { complaints } = useComplaintsStore();
  // A return still running against an order changes what the row means, so
  // the row says so. Odoo puts the order into Complaint for the same reason;
  // this is the CRM showing it rather than owning it.
  const openReturnByTx = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of complaints) if (isOpenComplaint(c)) map.set(c.transactionId, c.returnId);
    return map;
  }, [complaints]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [brand, setBrand] = useState<string>("all");
  const contacts = useLiveContacts();
  const [open, setOpen] = useState<Transaction | null>(null);
  const { tx: linkedTx } = Route.useSearch();
  useEffect(() => {
    if (!linkedTx) return;
    const match = transactions.find((t) => t.id === linkedTx);
    if (match && detailGate.allowed) setOpen(match);
  }, [linkedTx, transactions]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const brands = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => t.brandNames.forEach((b) => set.add(b)));
    return Array.from(set).sort();
  }, [transactions]);

  const filtered = useMemo(
    () =>
      transactions.filter((t) => {
        if (status !== "all" && t.status !== status) return false;
        if (brand !== "all" && !t.brandNames.includes(brand)) return false;
        if (dateFrom) {
          const txDate = new Date(t.date);
          txDate.setHours(0, 0, 0, 0);
          const from = new Date(dateFrom);
          from.setHours(0, 0, 0, 0);
          if (txDate < from) return false;
        }
        if (dateTo) {
          const txDate = new Date(t.date);
          txDate.setHours(23, 59, 59, 999);
          const to = new Date(dateTo);
          to.setHours(23, 59, 59, 999);
          if (txDate > to) return false;
        }
        if (search) {
          const q = search.toLowerCase();
          if (
            !t.invoice.toLowerCase().includes(q) &&
            !t.customerName.toLowerCase().includes(q) &&
            !t.items.some((i) => i.skuName.toLowerCase().includes(q))
          )
            return false;
        }
        return true;
      }),
    [transactions, status, brand, dateFrom, dateTo, search],
  );

  const safePageSize = pageSize === 0 ? filtered.length || 1 : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / safePageSize));
  const safePage = Math.min(page, totalPages);
  const paginated =
    pageSize === 0
      ? filtered
      : filtered.slice((safePage - 1) * safePageSize, safePage * safePageSize);

  // The tiles describe the most recent trading day in the records rather than
  // the wall clock: reading the clock during render would differ between the
  // server render and hydration, and a quiet day would blank all three tiles.
  // The day an order belongs to is its Jakarta calendar date — `toDateString()`
  // would answer differently on the server (UTC) than in the browser (UTC+7)
  // for anything ordered after 5pm, and React would report a mismatch.
  const latestDay = useMemo(() => {
    let latest = "";
    for (const t of transactions) {
      const day = wibDay(t.date);
      if (day > latest) latest = day;
    }
    return latest;
  }, [transactions]);
  const todayTx = transactions.filter((t) => wibDay(t.date) === latestDay);
  const revenue = todayTx.reduce((acc, t) => acc + t.total, 0);
  const aov = todayTx.length ? Math.round(revenue / Math.max(1, todayTx.length)) : 0;
  const dayLabel = latestDay ? fmtDateEN(`${latestDay}T00:00:00Z`) : "No orders yet";
  const topSku = (() => {
    const map = new Map<string, number>();
    transactions.forEach((t) =>
      t.items.forEach((i) => map.set(i.skuName, (map.get(i.skuName) || 0) + i.qty)),
    );
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "Nothing sold yet";
  })();

  const showPagination = pageSize > 0;
  const from = filtered.length === 0 ? 0 : (safePage - 1) * safePageSize + 1;
  const to = Math.min(safePage * safePageSize, filtered.length);

  return (
    <AppShell
      title="Transaction Records"
      subtitle="Every order, from the ARMA chat and from the counters"
    >
      <div className="space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 stagger">
          <StatCard label={`Revenue · ${dayLabel}`} value={formatIDR(revenue)} icon={Wallet} />
          <StatCard label={`Orders · ${dayLabel}`} value={fmtNum(todayTx.length)} icon={Receipt} />
          <StatCard label={`AOV · ${dayLabel}`} value={formatIDR(aov)} icon={TrendingUp} />
          <StatCard label="Top SKU" value={topSku} icon={Package} />
        </div>

        {/* Toolbar */}
        <SectionCard>
          <div className="p-3 flex flex-wrap items-center gap-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search invoice, customer or item…"
                className="h-8 w-64 max-w-full rounded-md border border-gray-200 bg-white pl-8 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40 transition-shadow"
              />
            </div>
            {/* The search leads and everything that narrows it is gathered
                at the far edge: the two selects, then the window they are
                read over. */}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Select
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All Statuses" },
                  ...TX_STATUSES.map((st) => ({ value: st, label: st })),
                ]}
              />
              <Select
                value={brand}
                onChange={(v) => {
                  setBrand(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All Brands" },
                  ...brands.map((c) => ({ value: c, label: c })),
                ]}
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-md border border-gray-200 bg-white px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40 scl-date-input"
                  title="From date"
                  aria-label="From date"
                />
                <span className="text-[12px] text-muted-foreground">–</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-md border border-gray-200 bg-white px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40 scl-date-input"
                  title="To date"
                  aria-label="To date"
                />
                {(dateFrom || dateTo) && (
                  <button
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                      setPage(1);
                    }}
                    aria-label="Clear the date range"
                    className="h-8 w-8 grid place-items-center rounded-md border border-gray-200 text-muted-foreground hover:text-foreground hover:bg-gray-50 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            {/* Fixed columns so the widths are the ones chosen here rather
                than whatever the longest brand chip asks for. Invoice takes
                enough that the date under it never breaks across two lines,
                and the room comes out of Brand, which was holding a third
                of the row for chips that wrap happily. */}
            <table className="min-w-full text-[13px] table-fixed">
              <colgroup>
                <col className="w-[11%]" />
                <col className="w-[12%]" />
                <col className="w-[30%]" />
                <col className="w-[33%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <Th>Invoice</Th>
                  <Th>Customer</Th>
                  <Th>Brand</Th>
                  <Th>Items</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody key={`${safePage}-${pageSize}`} className="stagger">
                {paginated.map((t) => {
                  const contactMatch = contacts.find((c) => c.id === t.customerId);
                  return (
                    <tr
                      key={t.id}
                      title={detailGate.allowed ? undefined : detailGate.reason}
                      className={`border-b border-border hover:bg-gray-50 align-top transition-colors group ${
                        detailGate.allowed ? "cursor-pointer" : "cursor-not-allowed"
                      }`}
                      onClick={() => detailGate.allowed && setOpen(t)}
                    >
                      {/* Invoice + date stacked, and the open return under
                          them when there is one: an order being argued over
                          is not the same as an order that went through. */}
                      <Td>
                        <div className="font-medium text-foreground">{t.invoice}</div>
                        <div className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
                          {fmtDateEN(t.date)}
                        </div>
                        {openReturnByTx.has(t.id) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate({
                                to: "/complaints",
                                search: { ret: openReturnByTx.get(t.id)! },
                              });
                            }}
                            title="A return is open against this order"
                            className="press mt-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 transition-colors hover:border-amber-500 hover:bg-amber-100"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            {openReturnByTx.get(t.id)}
                          </button>
                        )}
                      </Td>

                      {/* Customer — clickable */}
                      <Td>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (contactMatch)
                              navigate({
                                to: "/contacts/$contactId",
                                params: { contactId: contactMatch.id },
                              });
                          }}
                          className={`text-left transition-colors ${contactMatch ? "hover:text-primary hover:underline underline-offset-2 cursor-pointer" : "cursor-default"}`}
                        >
                          {t.customerName}
                        </button>
                      </Td>

                      {/* Multi-brand */}
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {t.brandNames.map((b) => (
                            <span
                              key={b}
                              className="inline-flex items-center rounded-full border border-border bg-white px-2.5 py-0.5 text-[13px] font-medium text-foreground"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      </Td>

                      {/* Items — each clickable to SKU details */}
                      <Td>
                        {(() => {
                          const lines = distinctItems(t.items);
                          const shown =
                            lines.length > ITEM_ROWS ? lines.slice(0, ITEM_ROWS - 1) : lines;
                          const hidden = lines.length - shown.length;
                          return (
                            <ul className="space-y-1">
                              {shown.map((i) => (
                                <li key={i.skuId} className="leading-tight">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigate({
                                        to: "/sku-detail/$skuId",
                                        params: { skuId: i.skuId },
                                      });
                                    }}
                                    className="text-left hover:text-primary hover:underline underline-offset-2 transition-colors text-foreground"
                                  >
                                    {i.skuName}
                                  </button>
                                  <span className="text-muted-foreground"> · {i.qty} pcs</span>
                                </li>
                              ))}
                              {hidden > 0 && (
                                <li className="leading-tight">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (detailGate.allowed) setOpen(t);
                                    }}
                                    disabled={!detailGate.allowed}
                                    title={
                                      detailGate.allowed
                                        ? `${hidden} more item${hidden === 1 ? "" : "s"}, open the order to see them`
                                        : detailGate.reason
                                    }
                                    className="press text-left text-muted-foreground hover:text-primary hover:underline underline-offset-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-muted-foreground disabled:hover:no-underline transition-colors"
                                  >
                                    (See more..)
                                  </button>
                                </li>
                              )}
                            </ul>
                          );
                        })()}
                      </Td>

                      <Td>
                        <span
                          title={txStatusSubtext(t.status)}
                          className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${txStatusBadge(t.status)}`}
                        >
                          {t.status}
                        </span>
                        {/* Under the status, not beside it: how the order
                            ended and where it was taken are two different
                            facts, and the row is already wide. */}
                        <PurchaseOrigin tx={t} />
                      </Td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-muted-foreground text-sm">
                      {transactions.length === 0
                        ? "No orders have come through ARMA yet."
                        : "No transactions match these filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-border text-[11px] text-muted-foreground">
            <div className="flex items-center gap-2.5">
              <label className="flex items-center gap-1">
                <span>Rows</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="h-7 rounded-md border border-gray-200 bg-white pl-2 pr-5 text-xs scl-native-select"
                >
                  {[5, 10, 20, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                  <option value={0}>All</option>
                </select>
              </label>
              <span aria-hidden className="h-3.5 w-px shrink-0 bg-border" />
              <span>
                {filtered.length === 0 ? "0" : `${from}–${to}`} of {filtered.length} transaction
                {filtered.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                title={safePage <= 1 ? "Already on the first page" : "Previous page"}
                className={PAGE_NAV_BTN}
              >
                Previous
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                title={safePage >= totalPages ? "Already on the last page" : "Next page"}
                className={PAGE_NAV_BTN}
              >
                Next
              </button>
            </div>
          </div>
        </SectionCard>
      </div>

      {open && (
        <TransactionPeek
          tx={open}
          onClose={() => {
            setOpen(null);
            // Drop ?tx, or the drawer would reopen on the next store update
            // and on every press of the browser's back button.
            if (linkedTx) navigate({ to: "/transactions", search: {}, replace: true });
          }}
          showOpenInTransactions={false}
        />
      )}
    </AppShell>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={`text-left font-medium px-3 py-2.5 text-xs uppercase tracking-wide ${className}`}
    >
      {children}
    </th>
  );
}
function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-3 ${className}`}>{children}</td>;
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Receipt;
}) {
  return (
    // min-w-0 so a long value can't widen this card's grid track past its
    // share of the row, and shrink-0 so it can't squash the icon tile either —
    // "Real Flawless Feather Matte Powder Foundation" was doing both.
    <div className="min-w-0 rounded-xl border border-border bg-card/60 glass p-4 flex items-start gap-3 lift-sm">
      <div className="h-9 w-9 shrink-0 rounded-md bg-primary/10 grid place-items-center">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="stat-value text-[14px] font-semibold mt-0.5 truncate">{value}</div>
      </div>
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 min-w-[8.5rem] rounded-md border border-gray-200 bg-white pl-2 pr-6 text-xs scl-native-select transition-colors hover:border-gray-300"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
