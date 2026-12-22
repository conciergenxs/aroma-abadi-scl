import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell, SectionCard } from "@/components/scl/app-shell";
import {
  COMPLAINT_KINDS,
  COMPLAINT_KIND_LABEL,
  COMPLAINT_STAGES,
  REVIEW_STAGES,
  complaintStageBadge,
  complaintStageSubtext,
  isOpenComplaint,
  useComplaintsStore,
  type Complaint,
} from "@/components/scl/complaints-store";
import { usePermission, usePreviewGate } from "@/components/scl/permission-preview";
import { fmtDateEN, fmtIDR, fmtNum, fmtPctDec } from "@/lib/fmt";
import { todayWIBUtc } from "@/lib/wib";
import { AlertTriangle, Clock, PackageCheck, Repeat2, Search, Undo2 } from "lucide-react";
import { ComplaintPeek } from "@/components/scl/complaint-peek";

export const Route = createFileRoute("/complaints")({
  // ?ret=<id> opens that return straight away, so the pop-up alert Odoo
  // sends the warehouse can link to the one it is about.
  validateSearch: (search: Record<string, unknown>): { ret?: string } =>
    typeof search.ret === "string" ? { ret: search.ret } : {},
  head: () => ({
    meta: [
      { title: "Complaints · Aroma Abadi" },
      { property: "og:title", content: "Complaints · Aroma Abadi" },
    ],
  }),
  component: ComplaintsPage,
});

const DAY_MS = 86_400_000;
/** What a complaint is supposed to be answered within. The one number on
 *  this page that is a promise rather than an observation. */
const TARGET_HOURS = 24;

/** At most three lines in the Items cell. Past that the third becomes the
 *  way into the full list rather than an arbitrary third product. */
const ITEM_ROWS = 3;

const PAGE_NAV_BTN =
  "press tap h-7 rounded border border-border bg-card/40 px-2.5 text-[11px] font-medium " +
  "enabled:hover:bg-white enabled:hover:border-gray-300 enabled:hover:text-foreground " +
  "disabled:opacity-40 disabled:cursor-not-allowed transition-colors";

/** "1 return", not "1 returns". */
function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmtNum(n)} ${n === 1 ? one : many}`;
}

function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
}

function median(ns: number[]): number {
  if (ns.length === 0) return 0;
  const s = [...ns].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Hours as something a person reads at a glance. */
function hoursLabel(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  // Hours up to two days, because the target these are read against is 24h
  // and "1.0 days" beside "target 24h" makes the reader do the conversion.
  if (h < 48) return `${Math.floor(h)}h ${Math.round((h % 1) * 60)}m`;
  return `${(h / 24).toFixed(1)} days`;
}

function ComplaintsPage() {
  usePreviewGate("transactions");
  const detailGate = usePermission("transactions-detail");
  const navigate = useNavigate();
  const { complaints } = useComplaintsStore();
  const { ret } = Route.useSearch();

  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [kind, setKind] = useState("all");
  const [brand, setBrand] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [open, setOpen] = useState<Complaint | null>(null);

  // A linked alert opens its own return, once. Reading from the list rather
  // than from a copy means the panel follows the record as it changes.
  useEffect(() => {
    if (!ret) return;
    const found = complaints.find((c) => c.returnId === ret || c.id === ret);
    if (found && detailGate.allowed) setOpen(found);
  }, [ret, complaints, detailGate.allowed]);
  // Keep the open panel on the live record after a decision is written.
  const live = open ? (complaints.find((c) => c.id === open.id) ?? null) : null;

  const brands = useMemo(
    () => Array.from(new Set(complaints.flatMap((c) => c.brandNames))).sort(),
    [complaints],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (stage !== "all" && c.stage !== stage) return false;
      if (kind !== "all" && c.kind !== kind) return false;
      if (brand !== "all" && !c.brandNames.includes(brand)) return false;
      if (!q) return true;
      return (
        c.returnId.toLowerCase().includes(q) ||
        c.invoice.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.lines.some((l) => l.skuName.toLowerCase().includes(q))
      );
    });
  }, [complaints, search, stage, kind, brand]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const from = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, filtered.length);

  // ── The five figures ───────────────────────────────────────────────────
  // A returns desk is judged on how fast it answers and how much it has to
  // answer for, so every tile is either a queue, a rate or a clock. Each
  // carries its unit and the window it covers: a bare "68%" on a page like
  // this is a number nobody can act on.
  // Every tile is a reading of right now, so they are all dated today, the
  // way the Transactions tiles are. None of them is an average over a window
  // any more: an average is something you review at the end of a month, and
  // this page is open because somebody is working the queue this morning.
  const today = useMemo(() => fmtDateEN(new Date(todayWIBUtc()).toISOString()), []);

  const stats = useMemo(() => {
    // Resolved to the Jakarta day, not the millisecond, so the figures are
    // the same in the server render and in the hydrated one. Same anchor the
    // seeds count back from.
    const now = todayWIBUtc() + DAY_MS - 1;
    const overdueBefore = new Date(now - TARGET_HOURS * 3_600_000).toISOString();

    const queue = complaints.filter((c) => REVIEW_STAGES.includes(c.stage));
    const overdue = queue.filter((c) => c.loggedAt < overdueBefore);

    // Goods that have left the customer but not yet been settled: with the
    // courier, or sitting at the warehouse waiting to be looked at.
    const inFlight = complaints.filter(
      (c) => c.stage === "Awaiting Return" || c.stage === "Item Under Review",
    );
    const open = complaints.filter(isOpenComplaint);

    return {
      queue: queue.length,
      overdue: overdue.length,
      inFlight: inFlight.length,
      openCount: open.length,
      openValue: open.reduce((sum, c) => sum + c.value, 0),
    };
  }, [complaints]);

  return (
    <AppShell
      title="Complaints"
      subtitle="Every return ARMA has raised, and the two calls that move it"
    >
      <div className="space-y-5">
        {/* Four readings of right now, in the order someone working the
            queue asks for them: what is on my desk, what on it is already
            late, what goods are moving, and how much money is tied up in
            all of it. Each is dated today, because each is true today and
            not of some window behind it. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3 stagger">
          <StatCard
            label={`Needs Review · ${today}`}
            value={plural(stats.queue, "return")}
            icon={AlertTriangle}
            title="Complaints waiting on a decision here. The same number the sidebar carries."
          />
          <StatCard
            label={`Overdue · ${today}`}
            value={plural(stats.overdue, "return")}
            icon={Clock}
            title={`Complaints still waiting more than ${TARGET_HOURS} hours after ARMA logged them, which is what the customer was promised.`}
          />
          <StatCard
            label={`Returns in Flight · ${today}`}
            value={plural(stats.inFlight, "item")}
            icon={Undo2}
            title="Goods that have left the customer and are not settled yet: with the courier, or at the warehouse waiting to be looked at."
          />
          <StatCard
            label={`Open Value · ${today}`}
            value={fmtIDR(stats.openValue)}
            icon={Repeat2}
            title={`Goods on the ${stats.openCount} returns that are still running, at what the customer paid for them.`}
          />
        </div>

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
                placeholder="Search return, order, customer or item…"
                className="h-8 w-72 max-w-full rounded-md border border-gray-200 bg-white pl-8 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40 transition-shadow"
              />
            </div>
            {/* The search leads and everything that narrows it is gathered at
                the far edge, the same order the Transactions page uses. */}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Select
                value={stage}
                onChange={(v) => {
                  setStage(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All Statuses" },
                  ...COMPLAINT_STAGES.map((s) => ({ value: s, label: s })),
                ]}
              />
              <Select
                value={kind}
                onChange={(v) => {
                  setKind(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All Complaints" },
                  ...COMPLAINT_KINDS.map((k) => ({ value: k, label: COMPLAINT_KIND_LABEL[k] })),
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
                  ...brands.map((b) => ({ value: b, label: b })),
                ]}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            {/* Return ID leads and the order's own number is not a column at
                all: it waits in the peek, because a return has an id of its
                own and two id columns side by side is one more than anybody
                reads. Status takes the widest share of the five, since its
                chip can run to "Replacement Shipped". */}
            <table className="min-w-full text-[13px] table-fixed">
              <colgroup>
                <col className="w-[16%]" />
                <col className="w-[13%]" />
                <col className="w-[18%]" />
                <col className="w-[33%]" />
                <col className="w-[20%]" />
              </colgroup>
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <Th>Return ID</Th>
                  <Th>Customer</Th>
                  <Th>Brand</Th>
                  <Th>Claimed Items</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody key={`${safePage}-${pageSize}`} className="stagger">
                {paginated.map((c) => (
                  <tr
                    key={c.id}
                    title={detailGate.allowed ? undefined : detailGate.reason}
                    className={`border-b border-border hover:bg-gray-50 align-top transition-colors group ${
                      detailGate.allowed ? "cursor-pointer" : "cursor-not-allowed"
                    }`}
                    onClick={() => detailGate.allowed && setOpen(c)}
                  >
                    {/* The return's own number leads, and the order it came
                        off sits under it beside the date. It is still not a
                        column of its own, but "which invoice is this stuck
                        to" is the first thing asked of a row here and it was
                        only answerable by opening the panel. */}
                    <Td>
                      <div className="font-medium tabular-nums text-foreground">{c.returnId}</div>
                      <div className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
                        <span className="tabular-nums">{c.invoice}</span> · {fmtDateEN(c.loggedAt)}
                      </div>
                    </Td>

                    <Td>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (c.customerId)
                            navigate({
                              to: "/contacts/$contactId",
                              params: { contactId: c.customerId },
                            });
                        }}
                        className={`text-left transition-colors ${c.customerId ? "hover:text-primary hover:underline underline-offset-2 cursor-pointer" : "cursor-default"}`}
                      >
                        {c.customerName}
                      </button>
                    </Td>

                    {/* Only the brands of the lines being claimed. An order
                        can carry five houses and have one of them complained
                        about, and naming the other four here would put a
                        brand in a returns list that nobody returned. */}
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {c.brandNames.map((b) => (
                          <span
                            key={b}
                            className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-white px-2.5 py-0.5 text-[13px] font-medium text-foreground"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    </Td>

                    <Td>
                      {(() => {
                        const shown =
                          c.lines.length > ITEM_ROWS ? c.lines.slice(0, ITEM_ROWS - 1) : c.lines;
                        const hidden = c.lines.length - shown.length;
                        return (
                          <ul className="space-y-1">
                            {shown.map((l, i) => (
                              <li key={`${l.skuId}-${i}`} className="leading-tight">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate({
                                      to: "/sku-detail/$skuId",
                                      params: { skuId: l.skuId },
                                    });
                                  }}
                                  className="text-left hover:text-primary hover:underline underline-offset-2 transition-colors text-foreground"
                                >
                                  {l.skuName}
                                </button>
                                <span className="text-muted-foreground"> · {l.qty} pcs</span>
                              </li>
                            ))}
                            {hidden > 0 && (
                              <li className="leading-tight">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (detailGate.allowed) setOpen(c);
                                  }}
                                  disabled={!detailGate.allowed}
                                  title={
                                    detailGate.allowed
                                      ? `${hidden} more item${hidden === 1 ? "" : "s"}, open the return to see them`
                                      : detailGate.reason
                                  }
                                  className="press text-left text-muted-foreground hover:text-primary hover:underline underline-offset-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
                        title={complaintStageSubtext(c.stage)}
                        className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${complaintStageBadge(c.stage)}`}
                      >
                        {c.stage}
                      </span>
                      {/* Under the status, where an order's row carries where
                          it was bought: what went wrong and how far it has
                          got are two different facts. */}
                      <span className="mt-3 block text-[12px] font-medium leading-none text-muted-foreground">
                        {c.kind}
                      </span>
                    </Td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-muted-foreground text-sm">
                      {complaints.length === 0
                        ? "No complaints have come through ARMA yet."
                        : "No returns match these filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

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
                  className="h-7 rounded border border-border bg-card/40 px-1.5 text-[11px] scl-native-select"
                  aria-label="Rows per page"
                >
                  {[10, 25, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                {from} to {to} of {fmtNum(filtered.length)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={PAGE_NAV_BTN}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="tabular-nums px-1">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                className={PAGE_NAV_BTN}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </SectionCard>
      </div>

      {live && <ComplaintPeek c={live} onClose={() => setOpen(null)} />}
    </AppShell>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wide">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3 py-3">{children}</td>;
}

/**
 * One figure, with the thing underneath it that makes the figure mean
 * something: its unit, its window, or what it is a share of.
 *
 * `urgent` tints only the queue, and only while the queue has anything in
 * it. A tile that is always amber stops being a signal.
 */
function StatCard({
  label,
  value,
  icon: Icon,
  title,
}: {
  label: string;
  value: string;
  icon: typeof Search;
  title?: string;
}) {
  return (
    // The same card the Transactions tiles wear: one border, one surface,
    // and the mark in the brand's own tint. The Overdue tile used to carry
    // an amber wash of its own, which made one page in the workspace read
    // in a palette none of the others use.
    <div
      title={title}
      className="min-w-0 rounded-xl border border-border bg-card/60 glass p-4 flex items-start gap-3 lift-sm"
    >
      <div className="h-9 w-9 shrink-0 rounded-md bg-primary/10 grid place-items-center">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="stat-value text-[15px] font-semibold mt-1 truncate">{value}</div>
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
