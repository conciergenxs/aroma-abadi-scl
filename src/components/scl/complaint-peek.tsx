import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Check, Download, ExternalLink, Info, Maximize2, Pause, Play, X } from "lucide-react";
import { fmtDateTimeEN, fmtIDR } from "@/lib/fmt";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useEscapeKey } from "@/lib/use-escape-key";
import { useCurrentUser } from "./session-store";
import {
  COMPLAINT_KIND_LABEL,
  complaintStageBadge,
  complaintStageSubtext,
  complaintsStore,
  type Complaint,
  type ComplaintPhoto,
} from "./complaints-store";

const LABEL = "text-[12px] uppercase tracking-wide text-muted-foreground";

/** The small controls that sit beside a heading. Given a surface and an edge
 *  of their own so they read as things to press rather than as decoration on
 *  the label next to them. */
const ICON_BTN =
  "press grid h-7 w-7 place-items-center rounded-md border border-border bg-card text-muted-foreground " +
  "shadow-sm transition-all duration-150 hover:-translate-y-px hover:border-primary/40 " +
  "hover:text-primary hover:shadow focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-primary/40";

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

/** A rule between the panel's sections. The detail rows, the evidence and
 *  the history answer three different questions, and running them together
 *  down one column left the reader to find the seams themselves. */
function Divider() {
  return <div className="-mx-5 border-t border-border" />;
}

/** The plate a photograph sits on until Odoo hands the file over. Plain on
 *  purpose: it carries what the picture shows, and does not pretend to be
 *  the picture. */
function PhotoPlate({ photo, className = "" }: { photo: ComplaintPhoto; className?: string }) {
  return (
    <span
      className={`relative block overflow-hidden bg-gradient-to-br from-[#efe6e4] to-[#e2d2cf] ${className}`}
    >
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent p-2.5 text-left">
        <span className="block text-[12px] font-medium leading-snug text-white">
          {photo.caption}
        </span>
      </span>
    </span>
  );
}

/** Play, timecode and a seek bar that really seeks, so scrubbing to the
 *  moment the box opens works the way a reviewer expects it to. */
function Transport({
  at,
  total,
  playing,
  setPlaying,
  setAt,
  compact = false,
}: {
  at: number;
  total: number;
  playing: boolean;
  setPlaying: (f: (v: boolean) => boolean) => void;
  setAt: (v: number) => void;
  compact?: boolean;
}) {
  const pct = total ? (at / total) * 100 : 0;
  return (
    <div className={`flex items-center gap-2.5 ${compact ? "px-3 py-2.5" : "px-5 py-3"}`}>
      <button
        type="button"
        onClick={() => setPlaying((v) => !v)}
        aria-label={playing ? "Pause" : "Play"}
        className="press grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
      >
        {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 translate-x-px" />}
      </button>
      <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{clock(at)}</span>
      <div
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.round(at)}
        tabIndex={0}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(Math.max(0, Math.min(total, ((e.clientX - box.left) / box.width) * total)));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setAt(Math.min(total, at + 1));
          if (e.key === "ArrowLeft") setAt(Math.max(0, at - 1));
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
  );
}

type Showing = { kind: "video" } | { kind: "photo"; index: number };

/**
 * The evidence, full size.
 *
 * The one window where the reviewer is looking at the evidence alone, so it
 * carries the Return ID and the customer's name: evidence with no case
 * number on it is how the wrong complaint gets decided.
 */
function EvidenceViewer({
  c,
  show,
  onClose,
}: {
  c: Complaint;
  show: Showing;
  onClose: () => void;
}) {
  const total = durationSeconds(c.evidence?.duration);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(show.kind === "video");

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

  const name = show.kind === "video" ? c.evidence?.name : c.photos?.[show.index]?.name;

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/75 p-6 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold">{name}</div>
            <div className="text-[12px] text-muted-foreground">
              {c.returnId} · {c.customerName}
            </div>
          </div>
          {/* Beside what it downloads rather than in a bar at the foot. The
              file is named here, so the control for it belongs here, and a
              rule keeps it from reading as part of the close control. */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => toast.info("Downloading the evidence", { description: name })}
              className="press inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-[12px] font-medium shadow-sm transition-all duration-150 hover:-translate-y-px hover:border-primary/40 hover:text-primary hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </button>
            <span aria-hidden className="h-5 w-px bg-border" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="press h-8 w-8 grid place-items-center rounded hover:bg-gray-100 text-muted-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {show.kind === "video" ? (
          <>
            <div className="relative aspect-video bg-[#141013]">
              <div className="absolute bottom-3 left-4 right-4">
                <div className="text-[13px] font-medium text-white/80">
                  Unboxing, {c.lines[0]?.brand ?? "the order"}
                </div>
                <div className="mt-0.5 text-[12px] text-white/45">
                  {c.evidence?.duration} · 1080x1920 · {c.invoice}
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
            <Transport
              at={at}
              total={total}
              playing={playing}
              setPlaying={setPlaying}
              setAt={setAt}
            />
          </>
        ) : (
          <div className="bg-[#f6f3f1] p-6">
            <PhotoPlate
              photo={c.photos[show.index]}
              className="mx-auto aspect-[4/3] w-full max-w-xl rounded-lg border border-border"
            />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The unboxing video, playable where it sits.
 *
 * The whole Wrong or Damaged decision turns on whether the seal was unbroken
 * when the camera started, so the reviewer should be able to watch it
 * without opening anything first. Download and full screen sit at the right
 * of the heading, out of the way of the picture.
 */
function InlineVideo({ c, onExpand }: { c: Complaint; onExpand: () => void }) {
  const total = durationSeconds(c.evidence?.duration);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);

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

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className={LABEL}>Unboxing Video</span>
        <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              toast.info("Downloading the evidence", { description: c.evidence?.name })
            }
            aria-label="Download the video"
            title="Download"
            className={ICON_BTN}
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onExpand}
            aria-label="Open the video full screen"
            title="Full screen"
            className={ICON_BTN}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
      <div className="overflow-hidden rounded-md border border-border">
        <div className="relative aspect-video bg-[#141013]">
          <div className="absolute bottom-2.5 left-3 right-3">
            <div className="text-[12px] font-medium text-white/75">
              Unboxing, {c.lines[0]?.brand ?? "the order"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPlaying((v) => !v)}
            aria-label={playing ? "Pause" : "Play"}
            className="absolute inset-0 grid place-items-center transition-colors hover:bg-white/[0.04]"
          >
            <span className="grid h-11 w-11 place-items-center rounded-full bg-white/15 backdrop-blur transition-transform hover:scale-105">
              {playing ? (
                <Pause className="h-5 w-5 text-white" />
              ) : (
                <Play className="h-5 w-5 translate-x-0.5 text-white" />
              )}
            </span>
          </button>
        </div>
        <Transport
          compact
          at={at}
          total={total}
          playing={playing}
          setPlaying={setPlaying}
          setAt={setAt}
        />
      </div>
    </div>
  );
}

/** What the customer photographed: the one they are making their case with,
 *  and the rest small underneath. Pressing a small one brings it up. */
function Photos({
  photos,
  active,
  setActive,
  onExpand,
}: {
  photos: ComplaintPhoto[];
  active: number;
  setActive: (i: number) => void;
  onExpand: () => void;
}) {
  if (photos.length === 0) return null;
  const shown = photos[Math.min(active, photos.length - 1)];
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className={LABEL}>Photos ({photos.length})</span>
        <button
          type="button"
          onClick={onExpand}
          aria-label="Open the photo full screen"
          title="Full screen"
          className={ICON_BTN}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <button
        type="button"
        onClick={onExpand}
        className="press block w-full overflow-hidden rounded-md border border-border transition-colors hover:border-primary/40"
      >
        <PhotoPlate photo={shown} className="aspect-[4/3] w-full" />
      </button>
      {photos.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {photos.map((ph, i) => (
            <button
              key={ph.name}
              type="button"
              onClick={() => setActive(i)}
              aria-label={ph.caption}
              title={ph.caption}
              aria-pressed={i === active}
              className={`press h-14 w-16 overflow-hidden rounded border transition-all ${
                i === active
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border opacity-70 hover:opacity-100"
              }`}
            >
              <span className="block h-full w-full bg-gradient-to-br from-[#efe6e4] to-[#e2d2cf]" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Event = { at: string; title: string };

/** The return's own history, built from the record rather than stored
 *  separately, so it cannot drift from the fields the page reads. What each
 *  step meant is not spelled out under it: the titles are the story, and a
 *  sentence under every one of them turned a timeline into a transcript. */
function timelineOf(c: Complaint): Event[] {
  const out: Event[] = [{ at: c.loggedAt, title: "Complaint logged" }];
  if (c.reviewedAt) {
    out.push({
      at: c.reviewedAt,
      title: c.stage === "Rejected" ? "Complaint rejected" : "Complaint approved",
    });
  }
  if (c.pickup?.bookedAt) out.push({ at: c.pickup.bookedAt, title: "Courier booked" });
  if (c.pickup?.receivedAt) {
    out.push({ at: c.pickup.receivedAt, title: "Item received at warehouse" });
  }
  if (c.itemReviewedAt) {
    out.push({
      at: c.itemReviewedAt,
      title: c.stage === "Item Rejected" ? "Returned item rejected" : "Returned item approved",
    });
  }
  if (c.replacement) out.push({ at: c.replacement.shippedAt, title: "Replacement shipped" });
  return out;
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
  const [photo, setPhoto] = useState(0);
  const [showing, setShowing] = useState<Showing | null>(null);
  const events = useMemo(() => timelineOf(c), [c]);
  const isVideoFlow = c.kind === "Wrong or Damaged";
  // Whichever leg is the live one. The courier that collects the item is
  // booked when the complaint is approved, so a return has a waybill to
  // follow from that moment; once the replacement goes out, that is the
  // shipment the customer is waiting on instead.
  const shipment = c.replacement ?? c.pickup;
  // A payload written before photos existed would otherwise take the panel
  // down on a property of undefined.
  const photos = c.photos ?? [];

  // Escape closes the viewer first and the panel only once it is gone.
  useEscapeKey(showing === null, onClose);
  // A different return in the same panel starts clean: a reason typed
  // against one complaint must never be submitted against another.
  useEffect(() => {
    setPhoto(0);
    setShowing(null);
  }, [c.id]);

  const approve = () => {
    complaintsStore.reviewComplaint(c.id, "approve", user.name);
    toast.success(`${c.returnId} approved`, {
      description: isVideoFlow
        ? `ARMA has sent ${c.customerName} the pickup instructions.`
        : `ARMA has told ${c.customerName} a replacement is coming.`,
    });
  };
  const reject = () => {
    complaintsStore.reviewComplaint(c.id, "reject", user.name);
    toast.success(`${c.returnId} rejected`, {
      description: `ARMA has sent ${c.customerName} the standard rejection message.`,
    });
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
            <div className="text-[12px] text-muted-foreground mt-1">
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

          {/* Always a row, even before there is anything to put in it. A
              field that shows up only once it is filled leaves the reader
              wondering whether it exists at all; a dash says it is coming.
              Odoo writes it, on both flows, once the replacement goes out. */}
          <PeekRow label="Tracking Link">
            {shipment ? (
              <a
                href={shipment.trackingUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium tabular-nums text-primary hover:underline"
              >
                {shipment.courier} {shipment.awb}
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="text-muted-foreground">-</span>
            )}
          </PeekRow>

          <div>
            <div className={`${LABEL} mb-2`}>
              {isVideoFlow ? "Claimed Items" : "Everything in the parcel"}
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

          <Divider />

          <div className="space-y-3 pt-1">
            <div className={LABEL}>Complaint Details</div>
            <p className="rounded-md border border-border bg-card/40 px-3 py-2.5 text-[13px] leading-relaxed text-foreground/90">
              {c.reason}
            </p>
            {isVideoFlow && <InlineVideo c={c} onExpand={() => setShowing({ kind: "video" })} />}
            <Photos
              photos={photos}
              active={photo}
              setActive={setPhoto}
              onExpand={() => setShowing({ kind: "photo", index: photo })}
            />
          </div>

          <Divider />

          <div className="pt-1">
            <div className={`${LABEL} mb-2`}>Return Journey</div>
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
                    <div className="text-[12px] text-muted-foreground">{fmtDateTimeEN(e.at)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* The decision rides at the foot of the panel, always in reach and
            always visible however far the evidence above has been scrolled.
            It appears only when there is a decision to make here: a return
            waiting on a courier, or on Odoo to raise the replacement, has
            nothing for anyone on this page to press. */}
        <ActionBar c={c} onApprove={approve} onReject={reject} />
      </div>
      {showing && <EvidenceViewer c={c} show={showing} onClose={() => setShowing(null)} />}
    </div>,
    document.body,
  );
}

const BAR = "shrink-0 border-t border-border bg-background/95 backdrop-blur px-5 py-4";

/**
 * The panel's controls, raised off the surface.
 *
 * Both decisions carry their own fill and their own coloured shadow rather
 * than one being solid and the other an outline. They are not a safe choice
 * and a risky one: the reviewer has to pick one, and an outlined Reject read
 * as the lesser option on a panel where refusing is as ordinary as
 * approving. The shadow takes its hue from the button, so each sits in its
 * own light instead of a grey one borrowed from the card behind it.
 */
const BTN_BASE =
  "press inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-4 text-[13px] " +
  "font-medium transition-all duration-150 hover:-translate-y-px " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 " +
  "disabled:opacity-40 disabled:cursor-not-allowed disabled:translate-y-0 disabled:shadow-none";
const PRIMARY =
  `${BTN_BASE} flex-1 bg-emerald-600 text-white ring-1 ring-inset ring-white/20 ` +
  "shadow-[0_8px_18px_-8px_rgba(5,150,105,0.65)] hover:bg-emerald-700 " +
  "hover:shadow-[0_12px_22px_-8px_rgba(5,150,105,0.8)] focus-visible:ring-emerald-500/60";
const DANGER =
  `${BTN_BASE} flex-1 bg-rose-600 text-white ring-1 ring-inset ring-white/20 ` +
  "shadow-[0_8px_18px_-8px_rgba(225,29,72,0.65)] hover:bg-rose-700 " +
  "hover:shadow-[0_12px_22px_-8px_rgba(225,29,72,0.8)] focus-visible:ring-rose-500/60";
/**
 * The one decision this dashboard makes.
 *
 * Let the complaint in, or turn it away. Everything after that happens in
 * Odoo: inspecting the item that came back, the call on it, and raising the
 * replacement. There is nothing to type either way, because ARMA sends the
 * same message for each outcome every time.
 */
function ActionBar({
  c,
  onApprove,
  onReject,
}: {
  c: Complaint;
  onApprove: () => void;
  onReject: () => void;
}) {
  if (c.stage === "Awaiting Review") {
    return (
      <div className={BAR}>
        <div className="flex items-center gap-2">
          <button type="button" className={DANGER} onClick={onReject}>
            <X className="h-3.5 w-3.5" /> Reject Complaint
          </button>
          <button type="button" className={PRIMARY} onClick={onApprove}>
            <Check className="h-3.5 w-3.5" /> Approve Complaint
          </button>
        </div>
      </div>
    );
  }

  // Nothing to press here. The note is not filler, it is the answer to why
  // there is no button, so it gets a panel of its own rather than a line of
  // grey text that reads like a caption for the empty space.
  return (
    <div className={BAR}>
      <div className="flex items-start gap-2.5 rounded-md border border-primary/25 bg-primary/[0.06] px-3 py-2.5">
        <Info className="mt-px h-4 w-4 shrink-0 text-primary" />
        <p className="text-[12px] leading-relaxed text-foreground/80">
          {complaintStageSubtext(c.stage)}
        </p>
      </div>
    </div>
  );
}
