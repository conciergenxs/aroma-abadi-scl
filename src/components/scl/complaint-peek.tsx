import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Check,
  Download,
  ExternalLink,
  FileImage,
  Info,
  Pause,
  Play,
  PlayCircle,
  Truck,
  X,
} from "lucide-react";
import { fmtDateTimeEN, fmtIDR } from "@/lib/fmt";
import { todayWIBUtc } from "@/lib/wib";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useEscapeKey } from "@/lib/use-escape-key";
import { useCurrentUser } from "./session-store";
import {
  COMPLAINT_KIND_LABEL,
  complaintStageBadge,
  complaintStageSubtext,
  complaintsStore,
  type Complaint,
} from "./complaints-store";

const DAY_MS = 86_400_000;
const LABEL = "text-[11px] uppercase tracking-wide text-muted-foreground";

/** Whole days between two instants, floored, never negative. */
function daysBetween(from: string | number, to: string | number): number {
  const a = typeof from === "string" ? new Date(from).getTime() : from;
  const b = typeof to === "string" ? new Date(to).getTime() : to;
  return Math.max(0, Math.floor((b - a) / DAY_MS));
}

function dayLabel(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

/**
 * What a stage means, a hover away from the chip. Carries its own provider
 * because the panel is portaled to <body>, away from any the page has.
 */
function StageHint({ stage }: { stage: string }) {
  const text = complaintStageSubtext(stage);
  if (!text) return null;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`What ${stage} means`}
            className="tap inline-flex items-center justify-center text-muted-foreground/60 hover:text-primary transition-colors duration-150"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="left"
          align="start"
          collisionPadding={12}
          className="max-w-[260px] text-left leading-snug bg-popover text-popover-foreground border border-border shadow-lg"
        >
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function PeekRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className={`${LABEL} shrink-0`}>{label}</span>
      <div className="text-[13px] text-right">{children}</div>
    </div>
  );
}

/**
 * One figure about this return.
 *
 * Each carries its own unit and, where the number only means something
 * against a target, the target with it: "4 days past" is a fact, "4 days
 * past, promised in 5" is a judgement someone can act on.
 */
function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card/50 px-3 py-2.5">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 truncate text-[15px] font-semibold tabular-nums text-foreground">
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

/**
 * The four figures at the top of the panel, which are not the same four for
 * both flows.
 *
 * A missing parcel is a question about time: how long ago it shipped, what
 * it was promised by, and how far past that it now is. A wrong item is a
 * question about goods: which of them came back, what they are worth, and
 * how long the evidence runs. Showing one flow's four on the other would
 * mean showing blanks, so each gets its own.
 */
function Figures({ c }: { c: Complaint }) {
  // End of the Jakarta day rather than the exact instant: a day count that
  // reads 9 on the server and 8 in the browser tears the hydration.
  const now = todayWIBUtc() + DAY_MS - 1;
  if (c.kind === "Not Received") {
    const promised = c.slaDate ? new Date(c.slaDate).getTime() : null;
    const over = promised ? daysBetween(promised, now) : 0;
    return (
      <div className="grid grid-cols-2 gap-2">
        <Figure
          label="Shipped"
          value={c.shippedAt ? dayLabel(daysBetween(c.shippedAt, now)) + " ago" : "Not recorded"}
          sub={c.shippedAt ? fmtDateTimeEN(c.shippedAt).split(",")[0] : undefined}
        />
        <Figure
          label="Promised By"
          value={promised ? fmtDateTimeEN(c.slaDate!).split(",")[0] : "Not recorded"}
          sub={promised ? "delivery SLA on the order" : undefined}
        />
        <Figure
          label="Past SLA"
          value={promised ? dayLabel(over) : "Unknown"}
          sub={promised ? "when the chat raised it" : undefined}
        />
        <Figure
          label="Order Value"
          value={fmtIDR(c.value)}
          sub={`${c.lines.length} line${c.lines.length === 1 ? "" : "s"}, the whole parcel`}
        />
      </div>
    );
  }
  const pcs = c.lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="grid grid-cols-2 gap-2">
      <Figure
        label="Items Claimed"
        value={`${pcs} pcs`}
        sub={`across ${c.lines.length} line${c.lines.length === 1 ? "" : "s"}`}
      />
      <Figure label="Return Value" value={fmtIDR(c.value)} sub="the claimed lines only" />
      <Figure
        label="Evidence"
        value={c.evidence.duration ?? "Attached"}
        sub="unboxing video, unbroken seal"
      />
      <Figure
        label="Raised"
        value={dayLabel(daysBetween(c.orderDate, c.loggedAt)) + " after order"}
        sub="policy window is 3 days"
      />
    </div>
  );
}

type Event = { at: string; title: string; body?: string; arma?: string };

/** The return's own history, built from the record rather than stored
 *  separately, so it cannot drift from the fields the page reads. */
function timelineOf(c: Complaint): Event[] {
  const out: Event[] = [
    {
      at: c.loggedAt,
      title: "Complaint logged",
      body: `ARMA verified order ${c.invoice} and opened ${c.returnId}.`,
      arma: "Told the customer the complaint is in review.",
    },
  ];
  if (c.reviewedAt) {
    const rejected = c.stage === "Rejected";
    out.push({
      at: c.reviewedAt,
      title: rejected ? "Complaint rejected" : "Complaint approved",
      body: c.rejectionReason ?? `Reviewed by ${c.reviewedBy ?? "the warehouse"}.`,
      arma: rejected
        ? "Told the customer it was turned down, and why."
        : c.kind === "Not Received"
          ? "Told the customer a replacement is on its way."
          : "Sent the pickup instructions and asked for consent to share the number.",
    });
  }
  if (c.pickup?.consentAt) {
    out.push({
      at: c.pickup.consentAt,
      title: "Pickup arranged",
      body: `${c.pickup.courier} collecting, AWB ${c.pickup.awb}. Return shipping paid by Aroma Abadi.`,
    });
  }
  if (c.pickup?.receivedAt) {
    out.push({ at: c.pickup.receivedAt, title: "Item received at warehouse" });
  }
  if (c.itemReviewedAt) {
    const rejected = c.stage === "Item Rejected";
    out.push({
      at: c.itemReviewedAt,
      title: rejected ? "Returned item rejected" : "Returned item approved",
      body: c.itemRejectionReason,
      arma: rejected ? "Told the customer the item failed inspection." : undefined,
    });
  }
  if (c.replacement) {
    out.push({
      at: c.replacement.shippedAt,
      title: "Replacement shipped",
      body: `${c.replacement.courier}, AWB ${c.replacement.awb}.`,
      arma: "Sent the customer the tracking link.",
    });
  }
  return out;
}

/** A duration like "0:44" as seconds. */
function durationSeconds(d?: string): number {
  if (!d) return 30;
  const [m, sec] = d.split(":").map(Number);
  return (m || 0) * 60 + (sec || 0);
}

function clock(total: number): string {
  const m = Math.floor(total / 60);
  const sec = Math.floor(total % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/**
 * The evidence, full size.
 *
 * The deck asks for a player on this flow in particular, and it is the right
 * ask: the whole Wrong or Damaged decision turns on whether the seal was
 * unbroken when the camera started, which is something you watch rather than
 * read. The transport is real, so scrubbing to the moment the box opens
 * works the way a reviewer expects it to.
 *
 * The frame carries the Return ID and the customer's name, because this is
 * the one window where the reviewer is looking at the evidence alone, and
 * evidence with no case number on it is how the wrong complaint gets decided.
 */
function EvidenceViewer({ c, onClose }: { c: Complaint; onClose: () => void }) {
  const isVideo = c.evidence.kind === "Unboxing video";
  const total = durationSeconds(c.evidence.duration);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);

  useEscapeKey(true, onClose);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setAt((t) => {
        if (t + 0.25 >= total) {
          setPlaying(false);
          return total;
        }
        return t + 0.25;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [playing, total]);

  const pct = total ? (at / total) * 100 : 0;
  const scrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(total, ((e.clientX - box.left) / box.width) * total)));
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-6 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold">{c.evidence.name}</div>
            <div className="text-[12px] text-muted-foreground">
              {c.returnId} · {c.customerName} · sent on WhatsApp
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="press h-8 w-8 shrink-0 grid place-items-center rounded hover:bg-gray-100 text-muted-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isVideo ? (
          <>
            <div className="relative aspect-video bg-[#141013]">
              {/* Down in the corner, not in the middle: the play control
                  owns the centre of a video frame, and a caption behind it
                  is a caption nobody can read. */}
              <div className="absolute bottom-3 left-4 right-4">
                <div className="text-[13px] font-medium text-white/80">
                  Unboxing, {c.lines[0]?.brand ?? "the order"}
                </div>
                <div className="mt-0.5 text-[12px] text-white/45">
                  {c.evidence.duration} · 1080x1920 · {c.invoice}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPlaying((v) => !v)}
                aria-label={playing ? "Pause" : "Play"}
                className="absolute inset-0 grid place-items-center transition-colors hover:bg-white/[0.04]"
              >
                <span className="grid h-14 w-14 place-items-center rounded-full bg-white/15 backdrop-blur transition-transform hover:scale-105">
                  {playing ? (
                    <Pause className="h-6 w-6 text-white" />
                  ) : (
                    <Play className="h-6 w-6 translate-x-0.5 text-white" />
                  )}
                </span>
              </button>
            </div>
            <div className="flex items-center gap-3 px-5 py-3">
              <button
                type="button"
                onClick={() => setPlaying((v) => !v)}
                aria-label={playing ? "Pause" : "Play"}
                className="press grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
              >
                {playing ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 translate-x-px" />
                )}
              </button>
              <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
                {clock(at)}
              </span>
              <div
                role="slider"
                aria-label="Seek"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={Math.round(at)}
                tabIndex={0}
                onClick={scrub}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") setAt((t) => Math.min(total, t + 1));
                  if (e.key === "ArrowLeft") setAt((t) => Math.max(0, t - 1));
                }}
                className="h-1.5 flex-1 cursor-pointer rounded-full bg-border"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
                {clock(total)}
              </span>
            </div>
          </>
        ) : (
          <div className="bg-[#f6f3f1] p-6">
            {/* The courier's own tracking page, which is what a Not Received
                complaint is argued on. */}
            <div className="mx-auto max-w-sm rounded-lg border border-border bg-white p-4 shadow-sm">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Courier tracking
              </div>
              <div className="mt-1 text-[15px] font-semibold tabular-nums">{c.invoice}</div>
              <div className="mt-4 space-y-3">
                {[
                  { t: "In transit, sorting centre", d: "no movement since this scan" },
                  { t: "Departed origin hub", d: "" },
                  { t: "Picked up by courier", d: "" },
                ].map((row, i) => (
                  <div key={i} className="flex gap-2.5">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary/70" />
                    <div className="min-w-0">
                      <div className="text-[13px] text-foreground">{row.t}</div>
                      {row.d && <div className="text-[12px] text-muted-foreground">{row.d}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
          <p className="min-w-0 text-[12px] text-muted-foreground">
            {isVideo
              ? "The seal has to be unbroken when the camera starts."
              : "Compare the last scan with the promised delivery date."}
          </p>
          <button
            type="button"
            onClick={() => toast.info("Downloading the evidence", { description: c.evidence.name })}
            className="press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-3 text-[12px] font-medium transition-colors hover:bg-gray-50"
          >
            <Download className="h-3.5 w-3.5" /> Download
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * One return, opened from the list.
 *
 * Portaled to <body> because the page's cards are backdrop-filtered, which
 * would otherwise become the containing block for a fixed overlay and clip
 * it. The same reason the transaction peek is.
 */
export function ComplaintPeek({ c, onClose }: { c: Complaint; onClose: () => void }) {
  const user = useCurrentUser();
  const [mode, setMode] = useState<"idle" | "reject" | "reject-item" | "ship">("idle");
  const [reason, setReason] = useState("");
  const [courier, setCourier] = useState("JNE");
  const [awb, setAwb] = useState("");
  const [viewing, setViewing] = useState(false);
  const events = useMemo(() => timelineOf(c), [c]);

  useEscapeKey(true, onClose);
  // A different return in the same panel starts from a clean bar: a reason
  // typed against one complaint must never be submitted against another.
  useEffect(() => {
    setMode("idle");
    setReason("");
    setAwb("");
  }, [c.id]);

  const approve = () => {
    complaintsStore.reviewComplaint(c.id, "approve", user.name);
    toast.success(`${c.returnId} approved`, {
      description:
        c.kind === "Not Received"
          ? `ARMA has told ${c.customerName} a replacement is coming.`
          : `ARMA has sent ${c.customerName} the pickup instructions.`,
    });
  };
  const reject = () => {
    if (!reason.trim()) return;
    complaintsStore.reviewComplaint(c.id, "reject", user.name, reason.trim());
    toast.success(`${c.returnId} rejected`, {
      description: `ARMA has told ${c.customerName} why.`,
    });
    setMode("idle");
    setReason("");
  };
  const approveItem = () => {
    complaintsStore.reviewItem(c.id, "approve");
    toast.success("Returned item approved", {
      description: `${c.returnId} is ready for a replacement.`,
    });
  };
  const rejectItem = () => {
    if (!reason.trim()) return;
    complaintsStore.reviewItem(c.id, "reject", reason.trim());
    toast.success("Returned item rejected", {
      description: `ARMA has told ${c.customerName} why.`,
    });
    setMode("idle");
    setReason("");
  };
  const ship = () => {
    if (!awb.trim()) return;
    complaintsStore.shipReplacement(
      c.id,
      courier,
      awb.trim(),
      `https://cekresi.com/?noresi=${awb.trim()}`,
    );
    toast.success("Replacement shipped", {
      description: `ARMA has sent ${c.customerName} the tracking link.`,
    });
    setMode("idle");
    setAwb("");
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex animate-fade-in">
      <div className="flex-1 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="flex w-full max-w-md flex-col bg-background border-l border-border slide-in-right shadow-2xl">
        <div className="shrink-0 p-5 border-b border-border flex items-start justify-between gap-3">
          <div>
            <div className={LABEL}>Return ID</div>
            <div className="text-base font-semibold tabular-nums">{c.returnId}</div>
            <div className="text-[11px] text-muted-foreground mt-1">
              Logged {fmtDateTimeEN(c.loggedAt)}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="press h-8 w-8 grid place-items-center rounded hover:bg-gray-100 text-muted-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4 text-[13px]">
          {/* The figures lead, because the decision the bar below asks for is
              made on them. Which four they are depends on the flow. */}
          <Figures c={c} />

          <PeekRow label="Status">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium ${complaintStageBadge(c.stage)}`}
              >
                {c.stage}
              </span>
              <StageHint stage={c.stage} />
            </span>
          </PeekRow>

          <PeekRow label="Complaint">
            <span className="font-medium">{COMPLAINT_KIND_LABEL[c.kind]}</span>
          </PeekRow>

          <PeekRow label="Customer">
            {c.customerId ? (
              <Link
                to="/contacts/$contactId"
                params={{ contactId: c.customerId }}
                onClick={onClose}
                className="font-medium text-primary hover:underline transition-colors"
              >
                {c.customerName}
              </Link>
            ) : (
              <span className="font-medium">{c.customerName}</span>
            )}
          </PeekRow>

          {/* The order's own number lives here rather than in the row: the
              return has an id of its own now, and two id columns side by
              side is one more than anybody reads. */}
          <PeekRow label="Order">
            <Link
              to="/transactions"
              search={{ tx: c.transactionId }}
              onClick={onClose}
              className="inline-flex items-center gap-1 font-medium tabular-nums text-primary hover:underline transition-colors"
            >
              {c.invoice}
              <ExternalLink className="h-3 w-3" />
            </Link>
          </PeekRow>

          <div>
            <div className={`${LABEL} mb-2`}>
              {c.kind === "Not Received" ? "Everything in the parcel" : "Claimed items"}
            </div>
            <ul className="divide-y divide-border rounded-md border border-border overflow-hidden">
              {c.lines.map((l, idx) => (
                <li key={`${l.skuId}-${idx}`} className="px-3 py-2.5 flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <Link
                      to="/sku-detail/$skuId"
                      params={{ skuId: l.skuId }}
                      onClick={onClose}
                      className="font-medium text-[13px] hover:text-primary hover:underline transition-colors"
                    >
                      {l.skuName}
                    </Link>
                    <div className="text-[12px] text-muted-foreground">
                      {l.skuCode} · {l.brand} · {l.qty} pcs
                    </div>
                  </div>
                  <span className="shrink-0 text-[13px] tabular-nums">
                    {fmtIDR(l.unitPrice * l.qty)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className={`${LABEL} mb-1.5`}>What the customer said</div>
            <p className="rounded-md border border-border bg-card/40 px-3 py-2.5 text-[13px] leading-relaxed text-foreground/90">
              {c.reason}
            </p>
          </div>

          {/* The evidence is the whole basis for the decision, so it gets a
              panel of its own rather than a line in a list. */}
          <div>
            <div className={`${LABEL} mb-1.5`}>{c.evidence.kind}</div>
            <button
              type="button"
              onClick={() => setViewing(true)}
              className="press group flex w-full items-center gap-3 rounded-md border border-border bg-card/40 px-3 py-3 text-left transition-colors hover:border-primary/40 hover:bg-card"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                {c.evidence.kind === "Unboxing video" ? (
                  <PlayCircle className="h-5 w-5" />
                ) : (
                  <FileImage className="h-5 w-5" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-foreground">
                  {c.evidence.name}
                </span>
                <span className="block text-[12px] text-muted-foreground">
                  {c.evidence.duration
                    ? `${c.evidence.duration} long, sent on WhatsApp`
                    : "Sent on WhatsApp"}
                </span>
              </span>
            </button>
          </div>

          {c.replacement && (
            <div>
              <div className={`${LABEL} mb-1.5`}>Replacement</div>
              <div className="rounded-md border border-border bg-card/40 px-3 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] font-medium">{c.replacement.courier}</span>
                  <span className="text-[13px] tabular-nums text-muted-foreground">
                    {c.replacement.awb}
                  </span>
                </div>
                <a
                  href={c.replacement.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline"
                >
                  Track the replacement
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          <div>
            <div className={`${LABEL} mb-2`}>Return journey</div>
            <ol className="space-y-3">
              {events.map((e, i) => (
                <li key={i} className="flex gap-3">
                  <span className="relative mt-1 flex w-3 shrink-0 justify-center">
                    <span className="h-2 w-2 rounded-full bg-primary" />
                    {i < events.length - 1 && (
                      <span className="absolute top-3 h-[calc(100%+0.4rem)] w-px bg-border" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 pb-0.5">
                    <div className="text-[13px] font-medium text-foreground">{e.title}</div>
                    <div className="text-[11px] text-muted-foreground">{fmtDateTimeEN(e.at)}</div>
                    {e.body && (
                      <div className="mt-1 text-[12px] leading-relaxed text-foreground/80">
                        {e.body}
                      </div>
                    )}
                    {e.arma && (
                      <div className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                        ARMA: {e.arma}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* The decision rides at the foot of the panel, always in reach of
            the thumb and always visible however far the evidence above has
            been scrolled. It only appears when there is a decision to make:
            a return waiting on the customer or on a courier has nothing for
            anyone here to press. */}
        <ActionBar
          c={c}
          mode={mode}
          setMode={setMode}
          reason={reason}
          setReason={setReason}
          courier={courier}
          setCourier={setCourier}
          awb={awb}
          setAwb={setAwb}
          onApprove={approve}
          onReject={reject}
          onApproveItem={approveItem}
          onRejectItem={rejectItem}
          onShip={ship}
        />
      </div>
      {viewing && <EvidenceViewer c={c} onClose={() => setViewing(false)} />}
    </div>,
    document.body,
  );
}

const BAR = "shrink-0 border-t border-border bg-background/95 backdrop-blur px-5 py-4";
const PRIMARY =
  "press inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 " +
  "text-[13px] font-medium text-white transition-colors hover:bg-emerald-700 " +
  "disabled:opacity-40 disabled:cursor-not-allowed";
const DANGER =
  "press inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border border-rose-300 " +
  "px-4 text-[13px] font-medium text-rose-700 transition-colors hover:bg-rose-50 " +
  "disabled:opacity-40 disabled:cursor-not-allowed";
const QUIET =
  "press inline-flex h-9 items-center justify-center rounded-md border border-border px-3 " +
  "text-[13px] font-medium text-muted-foreground transition-colors hover:bg-gray-50";
const FIELD =
  "h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] " +
  "focus:outline-none focus:ring-1 focus:ring-primary/40";

function ActionBar({
  c,
  mode,
  setMode,
  reason,
  setReason,
  courier,
  setCourier,
  awb,
  setAwb,
  onApprove,
  onReject,
  onApproveItem,
  onRejectItem,
  onShip,
}: {
  c: Complaint;
  mode: "idle" | "reject" | "reject-item" | "ship";
  setMode: (m: "idle" | "reject" | "reject-item" | "ship") => void;
  reason: string;
  setReason: (v: string) => void;
  courier: string;
  setCourier: (v: string) => void;
  awb: string;
  setAwb: (v: string) => void;
  onApprove: () => void;
  onReject: () => void;
  onApproveItem: () => void;
  onRejectItem: () => void;
  onShip: () => void;
}) {
  // A reason is not optional. The customer is told why within the minute, so
  // "Rejected" with nothing after it would reach them as an empty message.
  if (mode === "reject" || mode === "reject-item") {
    const item = mode === "reject-item";
    return (
      <div className={BAR}>
        <label className="block text-[12px] font-medium text-foreground">
          Why is this being turned down?
          <input
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (item ? onRejectItem() : onReject())}
            placeholder={
              item ? "e.g. item came back used" : "e.g. tracking shows it was signed for"
            }
            className={`mt-1.5 ${FIELD}`}
          />
        </label>
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          ARMA sends this to {c.customerName} as the reason.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" className={QUIET} onClick={() => setMode("idle")}>
            Back
          </button>
          <button
            type="button"
            className={DANGER}
            disabled={!reason.trim()}
            onClick={item ? onRejectItem : onReject}
          >
            Send Rejection
          </button>
        </div>
      </div>
    );
  }

  if (mode === "ship") {
    return (
      <div className={BAR}>
        <div className="grid grid-cols-[110px_1fr] gap-2">
          <label className="block text-[12px] font-medium text-foreground">
            Courier
            <select
              value={courier}
              onChange={(e) => setCourier(e.target.value)}
              className={`mt-1.5 ${FIELD} scl-native-select`}
            >
              {["JNE", "SiCepat", "AnterAja", "J&T Express"].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="block text-[12px] font-medium text-foreground">
            Tracking number
            <input
              autoFocus
              value={awb}
              onChange={(e) => setAwb(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onShip()}
              placeholder="e.g. 760412938845"
              className={`mt-1.5 ${FIELD} tabular-nums`}
            />
          </label>
        </div>
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          ARMA sends {c.customerName} the tracking link as soon as this is saved.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" className={QUIET} onClick={() => setMode("idle")}>
            Back
          </button>
          <button type="button" className={PRIMARY} disabled={!awb.trim()} onClick={onShip}>
            <Truck className="h-3.5 w-3.5" /> Save and Notify
          </button>
        </div>
      </div>
    );
  }

  if (c.stage === "Awaiting Review") {
    return (
      <div className={BAR}>
        <p className="mb-2.5 text-[12px] text-muted-foreground">
          Either way, ARMA tells {c.customerName} the outcome straight after.
        </p>
        <div className="flex items-center gap-2">
          <button type="button" className={DANGER} onClick={() => setMode("reject")}>
            <X className="h-3.5 w-3.5" /> Reject Complaint
          </button>
          <button type="button" className={PRIMARY} onClick={onApprove}>
            <Check className="h-3.5 w-3.5" /> Approve Complaint
          </button>
        </div>
      </div>
    );
  }

  if (c.stage === "Item Under Review") {
    return (
      <div className={BAR}>
        <p className="mb-2.5 text-[12px] text-muted-foreground">
          The item is here. Approving it clears the replacement to go out.
        </p>
        <div className="flex items-center gap-2">
          <button type="button" className={DANGER} onClick={() => setMode("reject-item")}>
            <X className="h-3.5 w-3.5" /> Reject Item
          </button>
          <button type="button" className={PRIMARY} onClick={onApproveItem}>
            <Check className="h-3.5 w-3.5" /> Approve Item
          </button>
        </div>
      </div>
    );
  }

  if (c.stage === "Awaiting Replacement") {
    return (
      <div className={BAR}>
        <p className="mb-2.5 text-[12px] text-muted-foreground">
          Hand the replacement to the courier, then put its tracking number in here.
        </p>
        <button type="button" className={`${PRIMARY} w-full`} onClick={() => setMode("ship")}>
          <Truck className="h-3.5 w-3.5" /> Enter Tracking Number
        </button>
      </div>
    );
  }

  // Nothing to press. Say who is being waited on rather than showing a dead
  // bar or, worse, nothing at all.
  return (
    <div className={`${BAR} text-[12px] text-muted-foreground`}>
      {complaintStageSubtext(c.stage)}
    </div>
  );
}
