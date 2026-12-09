import { useMemo, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { SclSelect, type SclSelectOption } from "./scl-select";
import { SclMultiSelect } from "./scl-multi-select";
import { STORES, storesOf } from "./contact-profile";
import type { Contact } from "./mock-data";
import { countsAsRevenue, formatIDR, type Transaction } from "./transactions-store";

/**
 * Every threshold picker ends in Custom, so a brief nobody anticipated
 * ("everyone above 3.2 million") does not need a code change to answer.
 * Choosing it reveals a number field; the brackets above it stay because
 * they are the questions people actually ask most days.
 */
const CUSTOM = "custom";

const TOTAL_SPEND_OPTIONS: SclSelectOption[] = [
  { value: "0", label: "Any" },
  { value: "500000", label: "Above Rp 500K" },
  { value: "1000000", label: "Above Rp 1M" },
  { value: "2500000", label: "Above Rp 2.5M" },
  { value: "5000000", label: "Above Rp 5M" },
  { value: CUSTOM, label: "Custom…" },
];

const MONTHLY_SPEND_OPTIONS: SclSelectOption[] = [
  { value: "0", label: "Any" },
  { value: "200000", label: "Above Rp 200K/mo" },
  { value: "500000", label: "Above Rp 500K/mo" },
  { value: "1000000", label: "Above Rp 1M/mo" },
  { value: CUSTOM, label: "Custom…" },
];

const FREQUENCY_OPTIONS: SclSelectOption[] = [
  { value: "0", label: "Any" },
  { value: "1", label: "At least 1x/month" },
  { value: "2", label: "At least 2x/month" },
  { value: "4", label: "At least 4x/month" },
  { value: CUSTOM, label: "Custom…" },
];

const PAGE_SIZE_OPTIONS = [5, 10, 25, 50];

type ContactStats = {
  totalSpend: number;
  avgMonthlySpend: number;
  brands: Set<string>;
  frequencyPerMonth: number;
  orderCount: number;
};

/** A contact with no orders at all — also the fallback for a lookup miss, so a
 * missing entry reads as "hasn't bought anything" instead of throwing. */
const EMPTY_STATS: ContactStats = {
  totalSpend: 0,
  avgMonthlySpend: 0,
  brands: new Set<string>(),
  frequencyPerMonth: 0,
  orderCount: 0,
};

function computeStats(contactId: string, transactions: Transaction[]): ContactStats {
  const txs = transactions.filter((t) => t.customerId === contactId && countsAsRevenue(t.status));
  const brands = new Set<string>();
  for (const t of txs) {
    for (const b of t.brandNames?.length ? t.brandNames : [t.brandName]) brands.add(b);
  }
  const totalSpend = txs.reduce((sum, t) => sum + t.total, 0);
  if (txs.length === 0) {
    return { totalSpend: 0, avgMonthlySpend: 0, brands, frequencyPerMonth: 0, orderCount: 0 };
  }
  const firstPurchase = Math.min(...txs.map((t) => new Date(t.date).getTime()));
  // Measured against the start of today rather than this exact millisecond, so
  // the server render and the browser's hydration compute the same averages.
  const DAY = 1000 * 60 * 60 * 24;
  const today = Math.floor(Date.now() / DAY) * DAY;
  const monthsActive = Math.max(1, (today - firstPurchase) / (DAY * 30));
  return {
    totalSpend,
    avgMonthlySpend: totalSpend / monthsActive,
    brands,
    frequencyPerMonth: txs.length / monthsActive,
    orderCount: txs.length,
  };
}

function BrandChips({ brands }: { brands: string[] }) {
  const [expanded, setExpanded] = useState(false);
  if (brands.length === 0)
    return <span className="text-[10px] text-muted-foreground italic">No purchases yet</span>;
  const shown = expanded ? brands : brands.slice(0, 3);
  const hiddenCount = brands.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((b) => (
        <span
          key={b}
          className="inline-flex items-center rounded-full border border-border bg-card px-1.5 py-0.5 text-[10px] text-foreground"
        >
          {b}
        </span>
      ))}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setExpanded(true);
          }}
          className="text-[10px] text-primary hover:underline transition-colors duration-150"
        >
          &amp; {hiddenCount} other{hiddenCount === 1 ? "" : "s"}
        </button>
      )}
    </div>
  );
}

function Pager({
  page,
  setPage,
  pageSize,
  setPageSize,
  total,
}: {
  page: number;
  setPage: (p: number) => void;
  pageSize: number;
  setPageSize: (n: number) => void;
  total: number;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-border">
      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
        <span>Rows per page</span>
        {/* The browser's own arrow sits hard against the border with only a
            pixel of padding to its right. Ours is drawn in the box's own
            padding instead, so it stands clear of the edge. */}
        <div className="relative">
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="h-6 appearance-none rounded border border-border bg-card pl-1.5 pr-6 text-[10px] text-foreground hover:bg-card/80 focus:outline-none focus:ring-1 focus:ring-primary/40 transition-colors"
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground"
          />
        </div>
      </div>
      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
        <span>{total === 0 ? "0 of 0" : `${start}–${end} of ${total}`}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPage(Math.max(1, page - 1))}
            disabled={page <= 1}
            className="tap h-6 w-6 grid place-items-center rounded border border-border disabled:opacity-40 hover:bg-muted transition-colors text-[11px]"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => setPage(Math.min(totalPages, page + 1))}
            disabled={page >= totalPages}
            className="tap h-6 w-6 grid place-items-center rounded border border-border disabled:opacity-40 hover:bg-muted transition-colors text-[11px]"
          >
            ›
          </button>
        </div>
      </div>
    </div>
  );
}

export function AudienceContactPicker({
  candidates,
  transactions,
  brands,
  staged,
  onToggle,
  onSetMany,
}: {
  candidates: Contact[];
  transactions: Transaction[];
  brands: string[];
  staged: Set<string>;
  onToggle: (id: string) => void;
  /** Select or clear many contacts at once — powers "select all matching". */
  onSetMany: (ids: string[], selected: boolean) => void;
}) {
  const [search, setSearch] = useState("");
  const [stagedSearch, setStagedSearch] = useState("");
  const [minTotalSpend, setMinTotalSpend] = useState("0");
  const [minMonthlySpend, setMinMonthlySpend] = useState("0");
  const [brandFilters, setBrandFilters] = useState<string[]>([]);
  const [minFrequency, setMinFrequency] = useState("0");
  // The typed value behind a Custom choice, one per picker.
  const [customTotalSpend, setCustomTotalSpend] = useState("");
  const [customMonthlySpend, setCustomMonthlySpend] = useState("");
  const [customFrequency, setCustomFrequency] = useState("");
  const [storeFilters, setStoreFilters] = useState<string[]>([]);
  const [browsePage, setBrowsePage] = useState(1);
  const [browsePageSize, setBrowsePageSize] = useState(PAGE_SIZE_OPTIONS[0]);
  const [stagedPage, setStagedPage] = useState(1);
  const [stagedPageSize, setStagedPageSize] = useState(PAGE_SIZE_OPTIONS[1]);

  const nonBa = useMemo(
    () => candidates.filter((c) => !c.labelIds.includes("lb-ba")),
    [candidates],
  );

  const statsById = useMemo(() => {
    const map = new Map<string, ContactStats>();
    for (const c of nonBa) map.set(c.id, computeStats(c.id, transactions));
    return map;
  }, [nonBa, transactions]);

  // A Custom picker with nothing typed yet filters nothing, so the list
  // does not empty itself the moment Custom is chosen.
  const threshold = (choice: string, typed: string) =>
    choice === CUSTOM ? Number(typed) || 0 : Number(choice);

  const eligible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minSpendN = threshold(minTotalSpend, customTotalSpend);
    const minMonthlyN = threshold(minMonthlySpend, customMonthlySpend);
    const minFreqN = threshold(minFrequency, customFrequency);
    return nonBa.filter((c) => {
      const stats = statsById.get(c.id) ?? EMPTY_STATS;
      if (stats.totalSpend < minSpendN) return false;
      if (stats.avgMonthlySpend < minMonthlyN) return false;
      if (stats.frequencyPerMonth < minFreqN) return false;
      // Nothing ticked means the filter is not narrowing; a tick matches a
      // customer who bought that brand, or who shops at that counter.
      if (brandFilters.length && !brandFilters.some((b) => stats.brands.has(b))) return false;
      if (storeFilters.length) {
        const mine = storesOf(c) as string[];
        if (!storeFilters.some((st) => mine.includes(st))) return false;
      }
      if (q && !c.name.toLowerCase().includes(q) && !c.phone.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [
    nonBa,
    statsById,
    search,
    minTotalSpend,
    customTotalSpend,
    minMonthlySpend,
    customMonthlySpend,
    minFrequency,
    customFrequency,
    brandFilters,
    storeFilters,
  ]);

  // Clamp both pages: removing the last contact on a page, or a search that
  // narrows the list, must not strand the view on an empty page.
  const safeBrowsePage = Math.min(
    browsePage,
    Math.max(1, Math.ceil(eligible.length / browsePageSize)),
  );
  const pagedEligible = eligible.slice(
    (safeBrowsePage - 1) * browsePageSize,
    safeBrowsePage * browsePageSize,
  );

  const allStaged = nonBa.filter((c) => staged.has(c.id));
  const stagedQuery = stagedSearch.trim().toLowerCase();
  const stagedContacts = stagedQuery
    ? allStaged.filter(
        (c) =>
          c.name.toLowerCase().includes(stagedQuery) || c.phone.toLowerCase().includes(stagedQuery),
      )
    : allStaged;
  const safeStagedPage = Math.min(
    stagedPage,
    Math.max(1, Math.ceil(stagedContacts.length / stagedPageSize)),
  );
  const pagedStaged = stagedContacts.slice(
    (safeStagedPage - 1) * stagedPageSize,
    safeStagedPage * stagedPageSize,
  );

  // "Select all" acts on everything the current filters + search match, not
  // just the visible page.
  const eligibleSelected = eligible.filter((c) => staged.has(c.id)).length;
  const allEligibleSelected = eligible.length > 0 && eligibleSelected === eligible.length;
  const someEligibleSelected = eligibleSelected > 0 && !allEligibleSelected;

  const brandOptions: SclSelectOption[] = brands.map((b) => ({ value: b, label: b }));
  const storeOptions: SclSelectOption[] = STORES.map((b) => ({ value: b, label: b }));

  return (
    <div className="space-y-4">
      {/* What a customer IS comes first — the brands they buy and the counters
          they buy at, both of which take several answers — then how much and
          how often they spend, which are single thresholds. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 stagger">
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
            Brand Purchased
          </label>
          <SclMultiSelect
            values={brandFilters}
            onChange={(v) => {
              setBrandFilters(v);
              setBrowsePage(1);
            }}
            options={brandOptions}
            allLabel="Any Brand"
            ariaLabel="Filter by brands purchased"
            searchable
            fullWidth
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
            Store
          </label>
          <SclMultiSelect
            values={storeFilters}
            onChange={(v) => {
              setStoreFilters(v);
              setBrowsePage(1);
            }}
            options={storeOptions}
            allLabel="Any Store"
            ariaLabel="Filter by store"
            searchable
            fullWidth
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 stagger">
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
            Total Spend
          </label>
          <SclSelect
            value={minTotalSpend}
            onChange={(v) => {
              setMinTotalSpend(v);
              setBrowsePage(1);
            }}
            options={TOTAL_SPEND_OPTIONS}
          />
          {minTotalSpend === CUSTOM && (
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={customTotalSpend}
              onChange={(e) => {
                setCustomTotalSpend(e.target.value);
                setBrowsePage(1);
              }}
              placeholder="Minimum rupiah, e.g. 3200000"
              aria-label="Custom minimum total spend in rupiah"
              className="mt-1.5 h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
            />
          )}
        </div>
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
            Avg. Monthly Spend
          </label>
          <SclSelect
            value={minMonthlySpend}
            onChange={(v) => {
              setMinMonthlySpend(v);
              setBrowsePage(1);
            }}
            options={MONTHLY_SPEND_OPTIONS}
          />
          {minMonthlySpend === CUSTOM && (
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={customMonthlySpend}
              onChange={(e) => {
                setCustomMonthlySpend(e.target.value);
                setBrowsePage(1);
              }}
              placeholder="Minimum rupiah per month"
              aria-label="Custom minimum average monthly spend in rupiah"
              className="mt-1.5 h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
            />
          )}
        </div>
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
            Purchase Frequency
          </label>
          <SclSelect
            value={minFrequency}
            onChange={(v) => {
              setMinFrequency(v);
              setBrowsePage(1);
            }}
            options={FREQUENCY_OPTIONS}
          />
          {minFrequency === CUSTOM && (
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={customFrequency}
              onChange={(e) => {
                setCustomFrequency(e.target.value);
                setBrowsePage(1);
              }}
              placeholder="Minimum orders per month"
              aria-label="Custom minimum orders per month"
              className="mt-1.5 h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4 animate-fade-in">
        {/* LEFT: search + browse list */}
        <div className="rounded-lg border border-border overflow-hidden">
          <div className="p-3 border-b border-border bg-card/40 flex items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setBrowsePage(1);
                }}
                placeholder="Search by name or phone..."
                className="w-full h-9 rounded-md border border-border bg-background pl-8 pr-3 text-sm transition-shadow focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>
            <label
              className={`shrink-0 inline-flex items-center gap-2 h-9 rounded-md border px-3 text-[12px] font-medium transition-colors ${
                eligible.length === 0
                  ? "border-border text-muted-foreground/50 cursor-not-allowed"
                  : allEligibleSelected
                    ? "border-primary/40 bg-primary/10 text-foreground cursor-pointer"
                    : "border-border bg-background text-foreground hover:bg-muted cursor-pointer"
              }`}
              title="Select every contact that matches the current filters and search"
            >
              <Checkbox
                checked={
                  allEligibleSelected ? true : someEligibleSelected ? "indeterminate" : false
                }
                disabled={eligible.length === 0}
                onCheckedChange={() =>
                  onSetMany(
                    eligible.map((c) => c.id),
                    !allEligibleSelected,
                  )
                }
              />
              Select all {eligible.length} matching
            </label>
          </div>
          <div className="min-h-[360px]">
            {pagedEligible.length === 0 ? (
              <p className="px-3 py-12 text-[13px] text-muted-foreground text-center italic">
                No contacts match your filters
              </p>
            ) : (
              <div className="divide-y divide-border/60">
                {pagedEligible.map((c) => {
                  const checked = staged.has(c.id);
                  const stats = statsById.get(c.id) ?? EMPTY_STATS;
                  return (
                    <label
                      key={c.id}
                      className={`flex items-start gap-2.5 px-3 py-2.5 cursor-pointer hover:bg-muted transition-colors ${checked ? "bg-primary/8" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggle(c.id)}
                        className="accent-[oklch(0.62_0.17_40)] h-3.5 w-3.5 shrink-0 mt-1"
                      />
                      <span className="h-7 w-7 rounded-full bg-muted border border-border grid place-items-center text-[10px] font-semibold shrink-0">
                        {c.avatar}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium truncate">{c.name}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {c.phone}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[11px] text-foreground font-medium">
                              {formatIDR(stats.totalSpend)}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              Avg {formatIDR(stats.avgMonthlySpend)}/mo
                            </div>
                          </div>
                        </div>
                        <BrandChips brands={Array.from(stats.brands)} />
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <Pager
            page={safeBrowsePage}
            setPage={setBrowsePage}
            pageSize={browsePageSize}
            setPageSize={setBrowsePageSize}
            total={eligible.length}
          />
        </div>

        {/* RIGHT: staged/selected panel */}
        <div className="rounded-lg border border-border overflow-hidden flex flex-col">
          <div className="p-3 border-b border-border bg-card/40 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Selected ({allStaged.length})
              </div>
              {allStaged.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onSetMany(
                      allStaged.map((c) => c.id),
                      false,
                    )
                  }
                  className="press text-[11px] text-muted-foreground hover:text-destructive transition-colors"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={stagedSearch}
                onChange={(e) => {
                  setStagedSearch(e.target.value);
                  setStagedPage(1);
                }}
                placeholder="Check if someone is selected..."
                className="w-full h-8 rounded-md border border-border bg-background pl-8 pr-3 text-[12px] transition-shadow focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>
          </div>
          <div className="flex-1">
            {pagedStaged.length === 0 ? (
              <p className="px-3 py-12 text-[12px] text-muted-foreground text-center italic animate-fade-in">
                {allStaged.length === 0
                  ? "No contacts selected yet"
                  : `No selected contact matches "${stagedSearch}"`}
              </p>
            ) : (
              <div className="divide-y divide-border/60">
                {pagedStaged.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 px-3 py-2 animate-fade-in">
                    <span className="h-6 w-6 rounded-full bg-primary/15 border border-primary/30 grid place-items-center text-[9px] font-semibold shrink-0">
                      {c.avatar}
                    </span>
                    <span className="text-[12px] font-medium truncate flex-1">{c.name}</span>
                    <button
                      type="button"
                      onClick={() => onToggle(c.id)}
                      className="h-5 w-5 shrink-0 grid place-items-center rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors duration-150"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <Pager
            page={safeStagedPage}
            setPage={setStagedPage}
            pageSize={stagedPageSize}
            setPageSize={setStagedPageSize}
            total={stagedContacts.length}
          />
        </div>
      </div>
    </div>
  );
}
