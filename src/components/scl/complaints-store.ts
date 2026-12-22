import { useSyncExternalStore } from "react";
import { rng } from "@/lib/seed-rng";
import { todayWIBUtc } from "@/lib/wib";
import { brandFromSkuCode } from "./overview-metrics";
import { transactionsStore, type Transaction } from "./transactions-store";

/**
 * Returns, as the return policy actually runs them.
 *
 * The policy has two flows and they are not variations on one another: a
 * parcel that never arrived has nothing to send back, so the warehouse
 * decides on the evidence alone and ships a replacement. A wrong or damaged
 * item does come back, so there is a courier leg and a second decision after
 * someone has held the thing. Every field below exists to serve one of those
 * two paths; where a field belongs to only one, its type says so.
 *
 * Odoo owns these records. The dashboard reads them and writes exactly three
 * things back: the complaint decision, the returned-item decision, and the
 * replacement's tracking link. Nothing else here is the dashboard's to set.
 */

/** What the customer said went wrong. One per complaint, picked in the chat. */
export const COMPLAINT_KINDS = ["Not Received", "Wrong or Damaged"] as const;
export type ComplaintKind = (typeof COMPLAINT_KINDS)[number];

/** The same two, spelled out, for the places that have room to be clear. */
export const COMPLAINT_KIND_LABEL: Record<ComplaintKind, string> = {
  "Not Received": "Order not arrived or lost",
  "Wrong or Damaged": "Incorrect or damaged item",
};

/** What the customer has to show before the complaint is logged. The chat
 *  will not raise one without it, which is why every record carries one. */
export const COMPLAINT_EVIDENCE: Record<ComplaintKind, "Screenshot" | "Unboxing video"> = {
  "Not Received": "Screenshot",
  "Wrong or Damaged": "Unboxing video",
};

/**
 * Where a return has got to.
 *
 * Two of these are queues: a complaint waiting to be judged, and a returned
 * item waiting to be judged. They are the only two states where the warehouse
 * is the one holding things up, and the chip colour says so. Everything else
 * is either moving, finished, or waiting on the customer.
 */
export type ComplaintStage =
  | "Awaiting Review"
  | "Rejected"
  | "Awaiting Pickup"
  | "In Transit to Warehouse"
  | "Item Under Review"
  | "Item Rejected"
  | "Awaiting Replacement"
  | "Replacement Shipped"
  | "Resolved";

/** Every stage a filter lists, in the order a return travels through them,
 *  with the two exits last. A stage added to the union without a line in
 *  COMPLAINT_STAGE_SUBTEXT below is a compile error. */
export const COMPLAINT_STAGES: ComplaintStage[] = [
  "Awaiting Review",
  "Awaiting Pickup",
  "In Transit to Warehouse",
  "Item Under Review",
  "Awaiting Replacement",
  "Replacement Shipped",
  "Resolved",
  "Rejected",
  "Item Rejected",
];

/** What each stage means, for the hint beside the chip. Written for whoever
 *  is reading the queue, so each one says who is being waited on. */
export const COMPLAINT_STAGE_SUBTEXT: Record<ComplaintStage, string> = {
  "Awaiting Review": "Waiting on you. Read the evidence, then approve or reject the complaint.",
  Rejected: "You rejected this complaint. ARMA has told the customer why.",
  "Awaiting Pickup": "Waiting on the customer to consent and pack the item for the courier.",
  "In Transit to Warehouse": "The courier has the item and is bringing it in.",
  "Item Under Review": "Waiting on you. The item is here, so inspect it and approve or reject it.",
  "Item Rejected": "The returned item failed inspection. ARMA has told the customer why.",
  "Awaiting Replacement": "Approved. Odoo is raising the replacement order and its tracking link.",
  "Replacement Shipped": "The replacement is with the courier and the customer has the link.",
  Resolved: "The replacement arrived. Nothing left to do.",
};

/** The sentence for a stage, or nothing for one this build has not heard of. */
export function complaintStageSubtext(stage: ComplaintStage | string): string {
  return COMPLAINT_STAGE_SUBTEXT[stage as ComplaintStage] ?? "";
}

/**
 * The chip a stage wears.
 *
 * Colour encodes who is holding the return up rather than how far along it
 * is, because that is the question someone opening this page is asking.
 * Amber is your queue, slate is the customer's, violet is moving, sky is
 * yours to ship, emerald is done, rose is an exit. Both amber stages carry
 * their own words, so the shared colour groups them without hiding which.
 */
export function complaintStageBadge(stage: string) {
  if (stage === "Awaiting Review" || stage === "Item Under Review")
    return "border-amber-600 bg-amber-500 text-white";
  if (stage === "Awaiting Pickup") return "border-slate-600 bg-slate-500 text-white";
  if (stage === "In Transit to Warehouse" || stage === "Replacement Shipped")
    return "border-violet-700 bg-violet-600 text-white";
  if (stage === "Awaiting Replacement") return "border-sky-700 bg-sky-600 text-white";
  if (stage === "Rejected" || stage === "Item Rejected")
    return "border-rose-700 bg-rose-600 text-white";
  return "border-emerald-700 bg-emerald-600 text-white"; // Resolved
}

/** The two stages that are waiting on somebody here to look and decide. The
 *  sidebar counter and the first tile both read this, so the number beside
 *  the nav item and the number on the page can never disagree. Shipping the
 *  replacement is not on the list: Odoo does that. */
export const REVIEW_STAGES: ComplaintStage[] = ["Awaiting Review", "Item Under Review"];

/** Still running: not yet at either exit and not yet resolved. */
export function isOpenComplaint(c: Complaint): boolean {
  return c.stage !== "Resolved" && c.stage !== "Rejected" && c.stage !== "Item Rejected";
}

/** One complained-about line of the order. A complaint can name one line, a
 *  few, or all of them; "Not Received" always names all of them, because the
 *  parcel is what went missing rather than anything inside it. */
export type ComplaintLine = {
  skuId: string;
  skuCode: string;
  skuName: string;
  brand: string;
  /** How many of that line the customer is complaining about. Never more
   *  than the order holds: the chat checks the order before it asks. */
  qty: number;
  unitPrice: number;
};

/** What the customer sent to back the complaint up: the headline file, which
 *  is a video on one flow and a screenshot on the other. */
export type ComplaintEvidence = {
  kind: "Screenshot" | "Unboxing video";
  /** What the file is called where it landed. */
  name: string;
  /** Video only. */
  duration?: string;
};

/** One image the customer sent with the complaint. Every complaint has at
 *  least one, because the chat will not raise one without a picture, and
 *  most have two or three: people send the parcel, the label and the item. */
export type ComplaintPhoto = {
  name: string;
  /** What it shows, in the words the reviewer needs. */
  caption: string;
};

/** The courier leg of a return, which only a Wrong or Damaged complaint has:
 *  there is nothing to collect when the parcel never arrived. */
export type ReturnPickup = {
  /** When the customer agreed to share their number with the courier. */
  consentAt?: string;
  courier?: string;
  awb?: string;
  /** When the warehouse booked it in. */
  receivedAt?: string;
};

/** The replacement going back out, entered here by the warehouse. */
export type Replacement = {
  courier: string;
  awb: string;
  trackingUrl: string;
  shippedAt: string;
};

export type Complaint = {
  id: string;
  /** What this page is a list of, and the first thing a row shows. Odoo
   *  creates it as a child of the order, so it is the handle everyone from
   *  the customer to the courier quotes. */
  returnId: string;
  /** The order it came off. It lives in the peek rather than the row: a
   *  return has its own number now, and two id columns side by side is one
   *  more than anybody reads. */
  transactionId: string;
  invoice: string;
  orderDate: string;
  customerId?: string;
  customerName: string;
  kind: ComplaintKind;
  stage: ComplaintStage;
  /** Only the lines being complained about, which is why this page's Brand
   *  column is not the order's brand list. */
  lines: ComplaintLine[];
  /** The brands those lines belong to, deduplicated, in order. */
  brandNames: string[];
  /** The customer's own words, as the chat recorded them. */
  reason: string;
  evidence: ComplaintEvidence;
  /** Everything the customer photographed, newest first. */
  photos: ComplaintPhoto[];
  /** When the chat logged it and the row appeared here. */
  loggedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  /** Why it was turned down, in the words ARMA passed on. */
  rejectionReason?: string;
  /** Wrong or Damaged only. */
  pickup?: ReturnPickup;
  itemReviewedAt?: string;
  itemRejectionReason?: string;
  replacement?: Replacement;
  /** Not Received only: the date the order was promised by, which is the
   *  test the chat applies before it will raise a complaint at all. */
  slaDate?: string;
  /** When the parcel was handed to the courier, for the same flow. */
  shippedAt?: string;
  /** Rupiah value of the complained lines. Not the order total: a one-line
   *  complaint against a five-line order is not a five-line loss. */
  value: number;
};

const DAY_MS = 86_400_000;

const COURIERS = ["JNE", "SiCepat", "AnterAja", "J&T Express"];

/** Reasons a customer gives, per flow, in their own register. Indonesian,
 *  because that is what they typed into WhatsApp; the dashboard's own
 *  furniture stays English. */
const REASONS: Record<ComplaintKind, string[]> = {
  "Not Received": [
    "Udah lewat estimasi tapi barang belum sampai, tracking-nya juga gak gerak dari kemarin.",
    "Statusnya delivered tapi saya gak terima apa-apa, di satpam juga gak ada titipan.",
    "Paketnya nyangkut di sortir center hampir seminggu, belum jalan lagi sampai sekarang.",
    "Kurirnya bilang alamat gak ketemu padahal saya di rumah seharian.",
    "Sudah lewat tanggal maksimal pengiriman, belum ada kabar sama sekali.",
  ],
  "Wrong or Damaged": [
    "Shade-nya beda sama yang saya pesan, di invoice benar tapi yang dikirim salah.",
    "Botolnya pecah pas dibuka, isinya tumpah ke dalam box.",
    "Segelnya sudah terbuka dan isinya tinggal setengah.",
    "Yang datang varian 50 mL padahal saya order yang 100 mL.",
    "Kotaknya penyok parah dan produknya ikut rusak di dalam.",
    "Saya pesan dua item, yang sampai cuma satu dan yang satunya beda produk.",
  ],
};

/** What the customer photographs, per flow. A missing parcel is argued from
 *  screens: the tracking page, the courier's reply, the address they gave. A
 *  wrong or damaged item is argued from the thing itself. */
const PHOTO_SETS: Record<ComplaintKind, string[]> = {
  "Not Received": [
    "Courier tracking page, last scan",
    "Chat with the courier",
    "Delivery address on the order",
  ],
  "Wrong or Damaged": [
    "The item as it came out of the box",
    "Shipping label on the parcel",
    "The outer box",
    "Seal and batch code",
  ],
};

const REJECTIONS = [
  "Unboxing video does not show the parcel sealed before it was opened.",
  "Tracking shows the parcel was signed for at the delivery address.",
  "The item matches the order line, so this is not a wrong item.",
  "Complaint raised after the 3x24 hour window closed.",
];

const ITEM_REJECTIONS = [
  "Item came back used, so it cannot be replaced under the policy.",
  "Returned item is not the one the complaint named.",
  "Seal and batch code do not match the order.",
];

/**
 * Every pair of flow and stage the page can draw, with one return in the
 * seed for each.
 *
 * Fourteen of them, because the two flows do not share a stage list: there
 * is no pickup, no item inspection and no item rejection on a parcel that
 * never arrived. Rolling for these would leave whichever stage the dice
 * missed looking like a state the product does not have, and this workspace
 * is the spec the team builds from.
 *
 * Split in two because a live stage is a statement about now. The seven
 * running returns come off the last few weeks of orders; the seven settled
 * ones are spread back across the year.
 */
const LIVE_COVER: [ComplaintKind, ComplaintStage][] = [
  ["Not Received", "Awaiting Review"],
  ["Wrong or Damaged", "Awaiting Review"],
  ["Wrong or Damaged", "Awaiting Pickup"],
  ["Wrong or Damaged", "In Transit to Warehouse"],
  ["Wrong or Damaged", "Item Under Review"],
  ["Not Received", "Awaiting Replacement"],
  ["Wrong or Damaged", "Awaiting Replacement"],
];

const SETTLED_COVER: [ComplaintKind, ComplaintStage][] = [
  ["Not Received", "Rejected"],
  ["Wrong or Damaged", "Rejected"],
  ["Wrong or Damaged", "Item Rejected"],
  ["Not Received", "Replacement Shipped"],
  ["Wrong or Damaged", "Replacement Shipped"],
  ["Not Received", "Resolved"],
  ["Wrong or Damaged", "Resolved"],
];

/** Where a finished return ended up, by cumulative weight. Most are put
 *  right; a desk that never turns anything down is not telling the truth
 *  about returns, so roughly a fifth are refused at one gate or the other. */
function settledStage(roll: number, kind: ComplaintKind): ComplaintStage {
  if (kind === "Not Received") {
    if (roll < 0.17) return "Rejected";
    if (roll < 0.38) return "Replacement Shipped";
    return "Resolved";
  }
  if (roll < 0.14) return "Rejected";
  if (roll < 0.22) return "Item Rejected";
  if (roll < 0.42) return "Replacement Shipped";
  return "Resolved";
}

/** Whether a stage is past the complaint decision. Everything but the queue
 *  itself is, which is what fills in reviewedAt. */
function isPastComplaintReview(stage: ComplaintStage): boolean {
  return stage !== "Awaiting Review";
}

function isPastItemReview(stage: ComplaintStage): boolean {
  return (
    stage === "Item Rejected" ||
    stage === "Awaiting Replacement" ||
    stage === "Replacement Shipped" ||
    stage === "Resolved"
  );
}

const REVIEWERS = ["Aria Kapoor", "Dewi Lestari", "Rizal Pratama"];

/** The stretch of trading the live returns are drawn from, in orders. Short
 *  enough that all seven were raised inside a few weeks, so "oldest waiting"
 *  reads like a fortnight rather than like somebody forgot. */
const LIVE_WINDOW_ORDERS = 30;

/** `n` items spread evenly across a list, oldest first. */
function spread<T>(list: T[], n: number): T[] {
  if (n <= 0 || list.length === 0) return [];
  if (list.length <= n) return list;
  const step = list.length / n;
  return Array.from({ length: n }, (_, i) => list[Math.floor(i * step)]);
}

type Draft = Omit<Complaint, "stage"> & { stage?: ComplaintStage };

function seed(): Complaint[] {
  const orders = transactionsStore.state.transactions;
  const rand = rng(20260401);
  const today = todayWIBUtc();

  // A year of orders to draw on. A return desk works recent orders, but one
  // quarter does not hold enough of them to show a rate against.
  const since = new Date(today - 365 * DAY_MS).toISOString();
  // Orders have to be old enough to have gone wrong. Three days covers the
  // fastest a parcel arrives and is opened, and without it the newest live
  // returns came out raised the same day the order was placed, which is a
  // complaint about an item nobody had yet received.
  const settledBy = new Date(today - 3 * DAY_MS).toISOString();
  const eligible = orders
    .filter((t) => t.date >= since && t.date <= settledBy)
    .filter((t) => t.status !== "Order Cancelled" && t.status !== "Waiting for Payment")
    .sort((a, b) => a.date.localeCompare(b.date));
  if (eligible.length === 0) return [];

  // The returns still in flight come off the last few weeks of orders; the
  // settled ones are spread across the year behind them. Sampling the whole
  // year evenly would have put an unreviewed complaint on an order from
  // five months ago, which is not a thing that happens.
  const tail = eligible.slice(-LIVE_WINDOW_ORDERS);
  const body = eligible.slice(0, Math.max(0, eligible.length - LIVE_WINDOW_ORDERS));
  const settledWanted = Math.min(34, Math.max(16, Math.round(body.length * 0.04)));

  // Flow and stage are settled before anything else, because what a
  // complaint names and what evidence backs it both follow from the flow.
  const plan: { order: Transaction; kind: ComplaintKind; stage: ComplaintStage }[] = [];
  spread(tail, LIVE_COVER.length).forEach((order, i) => {
    plan.push({ order, kind: LIVE_COVER[i][0], stage: LIVE_COVER[i][1] });
  });

  // The settled covers go at the newest end of the sample, not spread across
  // the year. Two reasons: the first page of the list then shows a rejection
  // and a resolved return beside the live ones, and the decision tiles read
  // over 90 days, so a rejection eleven months back would leave "Approved"
  // sitting at 100% with nothing to balance it.
  const settledOrders = spread(body, settledWanted);
  const coverSlots = new Map<number, [ComplaintKind, ComplaintStage]>();
  SETTLED_COVER.forEach((pair, i) => {
    const slot = Math.max(0, settledOrders.length - 1 - i * 2);
    coverSlots.set(slot, pair);
  });
  settledOrders.forEach((order, i) => {
    const cover = coverSlots.get(i);
    if (cover) {
      plan.push({ order, kind: cover[0], stage: cover[1] });
      return;
    }
    const rolled: ComplaintKind = rand() < 0.42 ? "Not Received" : "Wrong or Damaged";
    plan.push({ order, kind: rolled, stage: settledStage(rand(), rolled) });
  });

  const drafts: Draft[] = [];
  for (let i = 0; i < plan.length; i++) {
    const { order, kind, stage } = plan[i];
    if (!order) continue;

    // Which lines the customer named. A missing parcel takes the whole order
    // with it; a wrong item is usually one line out of several.
    const all = order.items;
    const lines: ComplaintLine[] =
      kind === "Not Received"
        ? all.map(lineOf)
        : (() => {
            const take = all.length === 1 || rand() < 0.68 ? 1 : Math.min(all.length, 2);
            const start = Math.floor(rand() * all.length);
            return Array.from({ length: take }, (_, k) => lineOf(all[(start + k) % all.length]));
          })();

    const value = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
    const brandNames = Array.from(new Set(lines.map((l) => l.brand)));

    // The complaint is raised days after the order, not on the same day: a
    // parcel has to be late before anybody notices it is late.
    // A missing parcel takes a week or two to be missed; a wrong item is
    // noticed the day it is opened. Both stay inside the 3-day policy window
    // the chat applies, except the ones that are meant to fall outside it.
    const lag = kind === "Not Received" ? 6 + Math.floor(rand() * 7) : 1 + Math.floor(rand() * 3);
    const loggedMs = Math.min(today, new Date(order.date).getTime() + lag * DAY_MS);

    drafts.push({
      id: `cmp-${String(1000 + i)}`,
      returnId: `RET-${String(40120 + i * 7).padStart(5, "0")}`,
      transactionId: order.id,
      invoice: order.invoice,
      orderDate: order.date,
      customerId: order.customerId,
      customerName: order.customerName,
      kind,
      stage,
      lines,
      brandNames,
      reason: pick(REASONS[kind], rand()),
      evidence:
        kind === "Not Received"
          ? { kind: "Screenshot", name: `tracking-${order.invoice}.jpg` }
          : {
              kind: "Unboxing video",
              name: `unboxing-${order.invoice}.mp4`,
              duration: `0:${String(18 + Math.floor(rand() * 40)).padStart(2, "0")}`,
            },
      // Two or three pictures, which is what people send: one is never
      // enough to settle a complaint and nobody sends ten.
      photos: PHOTO_SETS[kind].slice(0, 2 + Math.floor(rand() * 2)).map((caption, k) => ({
        name: `${kind === "Not Received" ? "scr" : "img"}-${order.invoice}-${k + 1}.jpg`,
        caption,
      })),
      loggedAt: new Date(loggedMs).toISOString(),
      value,
    });
  }

  // Newest first, the order the page and its peek expect.
  drafts.sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  return drafts.map((d) => fillTimestamps(d as Complaint, rand));
}

/** The dates behind a stage. Derived rather than rolled independently, so a
 *  return can never be received before it was collected. */
function fillTimestamps(c: Complaint, rand: () => number): Complaint {
  const loggedMs = new Date(c.loggedAt).getTime();
  const stage = c.stage;

  if (c.kind === "Not Received") {
    const shippedMs = new Date(c.orderDate).getTime() + DAY_MS;
    c.shippedAt = new Date(shippedMs).toISOString();
    c.slaDate = new Date(shippedMs + (4 + Math.floor(rand() * 3)) * DAY_MS).toISOString();
  }

  if (isPastComplaintReview(stage)) {
    c.reviewedAt = new Date(loggedMs + (3 + Math.floor(rand() * 30)) * 3_600_000).toISOString();
    c.reviewedBy = pick(REVIEWERS, rand());
    if (stage === "Rejected") c.rejectionReason = pick(REJECTIONS, rand());
  }

  if (c.kind === "Wrong or Damaged" && stage !== "Awaiting Review" && stage !== "Rejected") {
    const reviewed = new Date(c.reviewedAt ?? c.loggedAt).getTime();
    const pickup: ReturnPickup = {};
    if (stage !== "Awaiting Pickup") {
      pickup.consentAt = new Date(reviewed + 5 * 3_600_000).toISOString();
      pickup.courier = pick(COURIERS, rand());
      pickup.awb = `${900_000_000 + Math.floor(rand() * 89_999_999)}`;
    }
    if (stage !== "Awaiting Pickup" && stage !== "In Transit to Warehouse") {
      pickup.receivedAt = new Date(
        reviewed + (36 + Math.floor(rand() * 40)) * 3_600_000,
      ).toISOString();
    }
    c.pickup = pickup;
  }

  if (isPastItemReview(stage)) {
    const received = new Date(c.pickup?.receivedAt ?? c.reviewedAt ?? c.loggedAt).getTime();
    c.itemReviewedAt = new Date(received + (2 + Math.floor(rand() * 20)) * 3_600_000).toISOString();
    if (stage === "Item Rejected") c.itemRejectionReason = pick(ITEM_REJECTIONS, rand());
  }

  if (stage === "Replacement Shipped" || stage === "Resolved") {
    const base = new Date(c.itemReviewedAt ?? c.reviewedAt ?? c.loggedAt).getTime();
    const awb = `${700_000_000 + Math.floor(rand() * 89_999_999)}`;
    c.replacement = {
      courier: pick(COURIERS, rand()),
      awb,
      trackingUrl: `https://cekresi.com/?noresi=${awb}`,
      shippedAt: new Date(base + (4 + Math.floor(rand() * 20)) * 3_600_000).toISOString(),
    };
  }

  return c;
}

function lineOf(i: Transaction["items"][number]): ComplaintLine {
  return {
    skuId: i.skuId,
    skuCode: i.skuCode,
    skuName: i.skuName,
    brand: brandFromSkuCode(i.skuCode),
    qty: i.qty,
    unitPrice: i.unitPrice,
  };
}

function pick<T>(list: T[], roll: number): T {
  return list[Math.floor(roll * list.length) % list.length];
}

// v1: the returns list, its two flows and the three decisions the warehouse
// writes back (complaint, returned item, replacement tracking).
// v2: live stages go to the newest returns rather than being rolled, so the
// queue is always something that could plausibly be waiting today.
const STORAGE_KEY = "aroma_complaints_v7";

function load(): { complaints: Complaint[] } {
  if (typeof window === "undefined") return { complaints: seed() };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as { complaints: Complaint[] };
  } catch {
    /* ignore */
  }
  const initial = { complaints: seed() };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch {
    /* ignore */
  }
  return initial;
}

let state = load();
const listeners = new Set<() => void>();
const emit = () => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const getSnapshot = () => state;

// What SSR rendered: a stable reference distinct from `state`, so
// useSyncExternalStore can tell the client's localStorage-backed value apart
// and re-render after hydration. Same mechanism as the transactions store.
const SERVER_SNAPSHOT: { complaints: Complaint[] } = { complaints: seed() };
const getServerSnapshot = () => SERVER_SNAPSHOT;

function update(id: string, patch: (c: Complaint) => Complaint) {
  const next = state.complaints.map((c) => (c.id === id ? patch(c) : c));
  state = { complaints: next };
  emit();
}

export const complaintsStore = {
  get state() {
    return state;
  },

  /**
   * The warehouse's verdict on the complaint itself.
   *
   * Approving sends the return down its flow's own path: a missing parcel
   * goes straight to the replacement queue because there is nothing to
   * collect, while a wrong item has to come back first. Both outcomes are
   * what ARMA then tells the customer, which is why the caller is expected
   * to say so rather than leaving the decision silent.
   */
  reviewComplaint(id: string, verdict: "approve" | "reject", by: string, reason?: string) {
    update(id, (c) => {
      const at = new Date().toISOString();
      if (verdict === "reject") {
        return { ...c, stage: "Rejected", reviewedAt: at, reviewedBy: by, rejectionReason: reason };
      }
      return {
        ...c,
        stage: c.kind === "Not Received" ? "Awaiting Replacement" : "Awaiting Pickup",
        reviewedAt: at,
        reviewedBy: by,
        rejectionReason: undefined,
      };
    });
  },

  /** The second verdict, on the item that came back. Wrong or Damaged only:
   *  nothing is ever returned on a parcel that never arrived. */
  reviewItem(id: string, verdict: "approve" | "reject", reason?: string) {
    update(id, (c) => ({
      ...c,
      stage: verdict === "approve" ? "Awaiting Replacement" : "Item Rejected",
      itemReviewedAt: new Date().toISOString(),
      itemRejectionReason: verdict === "reject" ? reason : undefined,
    }));
  },

  reseed() {
    state = { complaints: seed() };
    emit();
  },
};

export function useComplaintsStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** How many returns are waiting on a decision here. */
export function reviewCount(complaints: Complaint[]): number {
  return complaints.filter((c) => REVIEW_STAGES.includes(c.stage)).length;
}
