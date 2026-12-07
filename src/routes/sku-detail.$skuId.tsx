import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { AppShell } from "@/components/scl/app-shell";
import { useSkuStore } from "@/components/scl/sku-store";
import {
  countsAsRevenue,
  txStatusBadge,
  txStatusSubtext,
  TX_JOURNEY,
  formatIDR,
  type TxStatus,
  useTransactionsStore,
} from "@/components/scl/transactions-store";
import { fmtDateEN as formatDate } from "@/lib/fmt";
import { SclMultiSelect } from "@/components/scl/scl-multi-select";
import {
  addDaysIso,
  DateRangePopover,
  type RangePreset,
} from "@/components/scl/date-range-popover";
import type { DateRange } from "@/components/scl/overview-metrics";
import { Fragment, useMemo, useState } from "react";
import {
  Package,
  TrendingUp,
  ShoppingCart,
  DollarSign,
  Hash,
  ImageIcon,
  ChevronRight,
  Search,
  ChevronLeft,
} from "lucide-react";

export const Route = createFileRoute("/sku-detail/$skuId")({
  head: () => ({ meta: [{ title: "SKU Details — Aroma Abadi" }] }),
  component: SkuDetailPage,
});

/**
 * What the picker may reach: the first and last day this SKU actually sold
 * on. Offering dates the SKU has no rows for only produces empty tables.
 * A SKU that has never sold falls back to today, so the control still has
 * a valid range to show.
 */
function skuBounds(dates: string[]): DateRange {
  if (dates.length === 0) {
    const today = new Date().toISOString().slice(0, 10);
    return { start: today, end: today };
  }
  const sorted = [...dates].sort();
  return { start: sorted[0], end: sorted[sorted.length - 1] };
}

/** All Time leads, then the two windows a product manager actually asks for. */
function skuPresets(bounds: DateRange): RangePreset[] {
  const clamp = (iso: string) => (iso < bounds.start ? bounds.start : iso);
  return [
    { label: "All Time", range: bounds },
    { label: "Last 7 Days", range: { start: clamp(addDaysIso(bounds.end, -6)), end: bounds.end } },
    {
      label: "Last 30 Days",
      range: { start: clamp(addDaysIso(bounds.end, -29)), end: bounds.end },
    },
  ];
}

function SkuDetailPage() {
  const { skuId } = useParams({ from: "/sku-detail/$skuId" });
  const navigate = useNavigate();
  const { brands } = useSkuStore();
  const { transactions } = useTransactionsStore();

  // ── Filters ────────────────────────────────────────────────────────────
  const [search, setSearch] = useState("");
  // Every status starts ticked. A row of tabs could only ever ask one
  // question at a time — "show me the two that are still in transit" was
  // not expressible — and it spent the width of the toolbar saying so.
  const [statuses, setStatuses] = useState<TxStatus[]>(() => [...TX_JOURNEY]);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // ── Find SKU ───────────────────────────────────────────────────────────
  const found = useMemo(() => {
    for (const b of brands)
      for (const c of b.categories)
        for (const s of c.skus) if (s.id === skuId) return { sku: s, brand: b, category: c };
    return null;
  }, [brands, skuId]);

  // ── All tx for this SKU ────────────────────────────────────────────────
  const allRelatedTx = useMemo(
    () => transactions.filter((t) => t.items.some((i) => i.skuId === skuId)),
    [transactions, skuId],
  );

  // ── Date range ─────────────────────────────────────────────────────────
  const bounds = useMemo(
    () => skuBounds(allRelatedTx.map((t) => t.date.slice(0, 10))),
    [allRelatedTx],
  );
  const presets = useMemo(() => skuPresets(bounds), [bounds]);
  // Null until the reader picks: the page opens on the last 30 days, and
  // that window is read off the bounds of the moment rather than frozen at
  // mount, so it stays right if the store loads its rows a tick later.
  const [picked, setPicked] = useState<DateRange | null>(null);
  const [selectedLabel, setSelectedLabel] = useState<string | null>("Last 30 Days");
  const range = picked ?? presets[2].range;

  const applyRange = (next: DateRange, presetLabel: string | null) => {
    // An end behind its start empties the table with no explanation. The
    // date just set is the one that was meant, so the other end follows it.
    const ordered = next.end < next.start ? { start: next.end, end: next.end } : next;
    setPicked(ordered);
    setSelectedLabel(presetLabel);
    setPage(1);
  };

  // ── Filtered tx ────────────────────────────────────────────────────────
  const filteredTx = useMemo(() => {
    // Compared as ISO day strings: building a Date per row per keystroke
    // also drags the browser's timezone into a question about calendar days.
    let list = allRelatedTx.filter((t) => {
      const day = t.date.slice(0, 10);
      return day >= range.start && day <= range.end;
    });
    list = list.filter((t) => statuses.includes(t.status));
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (t) =>
          t.invoice.toLowerCase().includes(q) ||
          t.customerName.toLowerCase().includes(q) ||
          t.city.toLowerCase().includes(q),
      );
    }
    return list;
  }, [allRelatedTx, range.start, range.end, statuses, search]);

  // ── Metrics from filtered data ─────────────────────────────────────────
  const metrics = useMemo(() => {
    let unitsSold = 0,
      revenue = 0;
    filteredTx.forEach((t) => {
      if (countsAsRevenue(t.status))
        t.items.forEach((i) => {
          if (i.skuId === skuId) {
            unitsSold += i.qty;
            revenue += i.qty * i.unitPrice;
          }
        });
    });
    return {
      unitsSold,
      revenue,
      avgTransactionValue: filteredTx.length ? Math.round(revenue / filteredTx.length) : 0,
      txCount: filteredTx.length,
    };
  }, [filteredTx, skuId]);

  // ── Pagination ─────────────────────────────────────────────────────────
  const totalPages = Math.max(1, Math.ceil(filteredTx.length / PAGE_SIZE));
  const pagedTx = filteredTx.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!found) {
    return (
      <AppShell backTo="/sku" title="SKU Details">
        <div className="flex flex-col items-center justify-center py-24 text-sm text-muted-foreground gap-3">
          <Package className="h-10 w-10 text-muted-foreground/30" />
          <div>SKU not found.</div>
        </div>
      </AppShell>
    );
  }

  const { sku, brand, category } = found;

  return (
    <AppShell backTo="/sku" title="SKU Details" subtitle={sku.name}>
      <div className="space-y-5 animate-fade-in">
        {/* Breadcrumb — all clickable */}
        <nav className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap">
          <button
            type="button"
            onClick={() => navigate({ to: "/sku" })}
            className="hover:text-foreground transition-colors hover:underline underline-offset-2"
          >
            SKU & Knowledge
          </button>
          <ChevronRight className="h-3 w-3 opacity-40 shrink-0" />
          <button
            type="button"
            onClick={() => navigate({ to: "/sku" })}
            className="hover:text-foreground transition-colors hover:underline underline-offset-2"
          >
            {brand.name}
          </button>
          <ChevronRight className="h-3 w-3 opacity-40 shrink-0" />
          <button
            type="button"
            onClick={() => navigate({ to: "/sku" })}
            className="hover:text-foreground transition-colors hover:underline underline-offset-2"
          >
            {category.name}
          </button>
          <ChevronRight className="h-3 w-3 opacity-40 shrink-0" />
          <span className="text-foreground font-medium truncate">{sku.name}</span>
        </nav>

        {/* SKU Header — full width */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 flex items-start gap-5 shadow-sm">
          <div className="h-24 w-24 rounded-lg bg-gray-50 border border-gray-200 grid place-items-center overflow-hidden shrink-0">
            {sku.photoUrl ? (
              <img src={sku.photoUrl} alt={sku.name} className="h-full w-full object-cover" />
            ) : (
              <ImageIcon className="h-8 w-8 text-primary/40" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-lg font-semibold">{sku.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5 font-mono">{sku.code}</div>
              </div>
              <div className="text-xl font-bold text-primary shrink-0">{formatIDR(sku.price)}</div>
            </div>
            {sku.description && (
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed max-w-3xl">
                {sku.description}
              </p>
            )}
            <div className="flex items-center gap-3 mt-3 text-xs text-muted-foreground">
              <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">
                {brand.name}
              </span>
              <span className="text-muted-foreground/60">·</span>
              <span>{category.name}</span>
            </div>
          </div>
        </div>

        {/* ── Filters row ── */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search invoice, customer, BA…"
              className="h-9 w-56 rounded-md border border-border bg-card/60 pl-9 pr-3 text-[13px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
            />
          </div>

          {/* Status filter — a checklist, so more than one status can be
              asked for at once. */}
          <SclMultiSelect
            values={statuses}
            options={TX_JOURNEY.map((st) => ({ value: st, label: st }))}
            onChange={(v) => {
              setStatuses(v as TxStatus[]);
              setPage(1);
            }}
            allLabel="All Status"
            emptyLabel="No Status"
            allWhenEvery
            pageSize={6}
            menuWidth={220}
            ariaLabel="Filter by status"
          />

          {/* Date range — the same control the Overview header wears: one
              button that states the window, a popover that changes it. */}
          <div className="ml-auto">
            <DateRangePopover
              range={range}
              bounds={bounds}
              presets={presets}
              selectedLabel={selectedLabel}
              onChange={applyRange}
              labelWithYear
            />
          </div>
        </div>

        {/* Metrics — full width 4 cols */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 stagger">
          {[
            {
              label: "Units Sold",
              value: String(metrics.unitsSold),
              icon: ShoppingCart,
              color: "text-sky-600",
              bg: "bg-sky-50",
            },
            {
              label: "Total Revenue",
              value: formatIDR(metrics.revenue),
              icon: DollarSign,
              color: "text-emerald-600",
              bg: "bg-emerald-50",
            },
            {
              label: "Transactions",
              value: String(metrics.txCount),
              icon: Hash,
              color: "text-violet-600",
              bg: "bg-violet-50",
            },
            {
              label: "Average Transaction",
              value: formatIDR(metrics.avgTransactionValue),
              icon: TrendingUp,
              color: "text-amber-600",
              bg: "bg-amber-50",
            },
          ].map((m) => (
            <div
              key={m.label}
              className="card-hover rounded-xl border border-gray-200 bg-white p-4 flex items-start gap-3 shadow-sm transition-all duration-300"
            >
              <div className={`h-9 w-9 rounded-md ${m.bg} grid place-items-center shrink-0`}>
                <m.icon className={`h-4 w-4 ${m.color}`} />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-muted-foreground">{m.label}</div>
                <div className="stat-value text-[15px] font-semibold mt-0.5 truncate">
                  {m.value}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Transaction Table — full width */}
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Transaction History</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {filteredTx.length} transactions
                {allRelatedTx.length !== filteredTx.length && (
                  <span className="ml-1 opacity-60">· {allRelatedTx.length} total</span>
                )}
              </div>
            </div>
          </div>

          {filteredTx.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Tidak ada transaksi di periode ini.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50/60">
                      {["Invoice", "Customer", "Ship To", "Qty", "Subtotal", "Status"].map((h) => (
                        <th
                          key={h}
                          className={`px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground ${h === "Qty" || h === "Subtotal" ? "text-right" : "text-left"}`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 stagger">
                    {pagedTx.map((t) => {
                      const line = t.items.find((i) => i.skuId === skuId)!;
                      return (
                        <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="text-[13px] font-medium">{t.invoice}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {formatDate(t.date)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[13px]">{t.customerName}</td>
                          <td className="px-4 py-3 text-[13px] text-muted-foreground">{t.city}</td>
                          <td className="px-4 py-3 text-right text-[13px] font-medium tabular-nums">
                            {line.qty}
                          </td>
                          <td className="px-4 py-3 text-right text-[13px] font-medium tabular-nums">
                            {formatIDR(line.qty * line.unitPrice)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              title={txStatusSubtext(t.status)}
                              className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium ${txStatusBadge(t.status)}`}
                            >
                              {t.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    Menampilkan {(page - 1) * PAGE_SIZE + 1}–
                    {Math.min(page * PAGE_SIZE, filteredTx.length)} dari {filteredTx.length}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="tap h-7 w-7 grid place-items-center rounded border border-gray-200 bg-white disabled:opacity-40 hover:bg-gray-50 transition-colors duration-150"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                      .map((p, idx, arr) => (
                        <Fragment key={p}>
                          {idx > 0 && arr[idx - 1] !== p - 1 && (
                            <span className="px-1 text-muted-foreground">…</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPage(p)}
                            className={`h-7 w-7 rounded border text-[11px] ${p === page ? "border-primary/40 bg-primary/15 text-foreground" : "border-gray-200 bg-white hover:bg-gray-50"}`}
                          >
                            {p}
                          </button>
                        </Fragment>
                      ))}
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      className="tap h-7 w-7 grid place-items-center rounded border border-gray-200 bg-white disabled:opacity-40 hover:bg-gray-50 transition-colors duration-150"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
