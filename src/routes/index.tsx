import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtDec, fmtIDR, fmtNum } from "@/lib/fmt";
import { AppShell, SectionCard } from "@/components/scl/app-shell";
import { useTransactionsStore } from "@/components/scl/transactions-store";
import {
  avgMessagesBetweenTransaction,
  computeAverages,
  computeBroadcastMetrics,
  computeFunnelRates,
  computeOrdersAndSales,
  computeRangeScale,
  getTransactionDateBounds,
  mostAskedProducts,
  mostUnfulfilledProducts,
  scaleRankedProducts,
  scaledTotalConversations,
  clipToMaxWindow,
  computeAudienceReading,
  maxWindowFor,
  MAX_RANGE_MONTHS,
  type TrendMeasure,
  type AudienceReading,
  type BroadcastMetrics,
  type DateRange,
  type OrdersAndSales,
  type RankedProduct,
} from "@/components/scl/overview-metrics";
import { Link } from "@tanstack/react-router";
import {
  Users,
  UserCheck,
  BadgeCheck,
  MoonStar,
  Sparkles,
  Radio,
  Megaphone,
  MessageSquare,
  HelpCircle,
  ShoppingCart,
  PackageX,
  ClipboardList,
  Receipt,
  CircleDollarSign,
  Repeat,
  Wallet,
  Tags,
  ShoppingBasket,
  Reply,
  TrendingUp,
  CheckCheck,
  Eye,
  Calendar,
  ChevronDown,
  Package,
} from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from "recharts";
import {
  chartTooltipStyle,
  chartLabelStyle,
  chartItemStyle,
  axisColor,
  gridColor,
  cursorFill,
  axisTick,
  BRAND_COLORS,
  CAPTION,
  fmtPct,
  useRevealOnScroll,
  useMeasuredWidth,
  trendTicks,
  Reveal,
  InfoHint,
  MetricStat,
  CornerStat,
  StepFunnel,
  type FunnelStage,
  TrendAxisTick,
  trendLabel,
} from "@/components/scl/dashboard-ui";
import { SclMultiSelect } from "@/components/scl/scl-multi-select";
import { useSkuStore } from "@/components/scl/sku-store";
import { CrmLoyaltyAnalytics } from "@/components/scl/loyalty-analytics-section";
import {
  BoundedDateInput,
  fmtDateRange,
  fmtDateWithYear,
} from "@/components/scl/date-range-popover";
import { LITE_MODE, PUBLIC_SITE } from "@/lib/feature-flags";

export const Route = createFileRoute("/")({
  // On the public-site deployment the root belongs to the company page, not
  // to the workspace — see PUBLIC_SITE.
  beforeLoad: () => {
    if (PUBLIC_SITE) throw redirect({ to: "/company" });
  },
  head: () => ({
    meta: [
      { title: "Overview · Aroma Abadi" },
      {
        name: "description",
        content: "WhatsApp engagement platform for Aroma Abadi, makeup and beauty.",
      },
      { property: "og:title", content: "Aroma Abadi · SCL" },
      {
        property: "og:description",
        content: "Manage WhatsApp conversations for Aroma Abadi in one workspace.",
      },
    ],
  }),
  component: Dashboard,
});

// ── Ranked product list — horizontal progress bars (Section C) ───────────
function RankedBarList({ items, color }: { items: RankedProduct[]; color: string }) {
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <div className="p-4 space-y-2">
      {items.map((item, i) => (
        <div key={`${item.brand}-${item.name}`} className="flex items-center gap-2.5">
          <span className="text-[11px] w-3.5 shrink-0 text-muted-foreground tabular-nums">
            {i + 1}
          </span>
          {/* Keyed on brand + name, not name alone: two different products in
              this catalogue are both called "Translucent Loose Setting
              Powder", at Rp 189.000 and Rp 745.000, and React logs a
              duplicate-key error when the name is the only identity. */}
          <span className="text-[12px] flex-1 min-w-0 truncate text-foreground" title={item.name}>
            {item.name}
          </span>
          <div className="w-16 shrink-0 h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full animate-grow-x"
              style={{ width: `${(item.count / max) * 100}%`, background: color }}
            />
          </div>
          <span className="text-[12px] font-semibold text-foreground w-8 text-right shrink-0 tabular-nums">
            {fmtNum(item.count)}
          </span>
        </div>
      ))}
    </div>
  );
}

function RankedListColumn({
  title,
  info,
  icon: Icon,
  items,
  color,
}: {
  title: string;
  info: string;
  icon: React.ElementType;
  items: RankedProduct[];
  color: string;
}) {
  return (
    <div>
      <div className={`flex items-center gap-1.5 px-4 pt-3 pb-0.5 ${CAPTION}`}>
        <Icon className="h-3 w-3" /> {title} <InfoHint text={info} />
      </div>
      <RankedBarList items={items} color={color} />
    </div>
  );
}

// ── A. Audience & Segmentation ───────────────────────────────────────────
/**
 * Every tile here is a standing count, so a date range cannot total it — it
 * can only say where the count stood at each end of the window. The two
 * figures and the two dates are one statement, which is why the dates sit
 * under the number rather than being left to the picker in the header.
 */
function AudienceSection({ audience }: { audience: AudienceReading }) {
  const { ref, inView } = useRevealOnScroll<HTMLDivElement>();
  const { start, end, range, singleDay } = audience;
  // Both dates carry their year, even when it is the same one. A bare
  // "09 Nov" under one figure and "12 Nov 2026" under the next reads as two
  // kinds of date, and the reader has to work out that the first one is
  // this year too.
  const startLabel = fmtDateWithYear(range.start);
  // A one-day window has no span to state, and printing the date twice (once
  // in the picker, once under the figure) says nothing the reader did not
  // just choose. "Per Today" names what the figure is instead.
  const endLabel = singleDay ? "Per Today" : fmtDateWithYear(range.end);
  const tiles = [
    {
      icon: Users,
      label: "Customer Contacts",
      from: start.contacts,
      to: end.contacts,
      info: "Number of contacts you own\n(Total Users).",
    },
    // "Active Customers" and "Active Buyers" count different things — this
    // one everyone who interacted, the next only those who bought. The hint
    // under each label is what settles which is which, so the two never read
    // as the same tile named twice.
    {
      icon: UserCheck,
      label: "Active Customers",
      from: start.activeCustomers,
      to: end.activeCustomers,
      info: "Contacts who interacted in the\nlast 6 months.",
    },
    {
      icon: BadgeCheck,
      label: "Active Buyers",
      from: start.activeBuyers,
      to: end.activeBuyers,
      info: "Contacts who made a transaction in the last 6 months.",
    },
    {
      icon: MoonStar,
      label: "Sleeping Buyers",
      from: start.sleepingBuyers,
      to: end.sleepingBuyers,
      info: "Contacts who made a transaction before, but not in the last 6 months.",
    },
    {
      icon: Sparkles,
      label: "Potential Buyers",
      from: start.potentialBuyers,
      to: end.potentialBuyers,
      info: "Active Customers who have never made a transaction.",
    },
  ];
  return (
    <Reveal innerRef={ref} inView={inView}>
      <SectionCard title="Audience & Segmentation">
        {/* The row fits as many tiles as can hold their contents, rather
            than a column count guessed per breakpoint. Each tile carries two
            figures and two dates, and a cross-year range puts a year on both
            ("02 Sep 2025" beside "28 Feb 2026"), which needs about 163px
            inside the padding. Below 195px the dates broke in half under the
            numbers, so that is the floor and the browser decides the rest:
            five across on a wide screen, two on a tablet, one on a phone.
            Breakpoints were tried first and could not express it — Tailwind
            sorts a min-[1400px] variant, and even a theme breakpoint, ahead
            of sm and lg, so the smaller rule won at every width.
            The floor went 195 -> 210 when the rule gained a little more air
            either side. 200 still fitted five across at 1400, but with two
            pixels to spare, and the labels cannot wrap any more, so the
            next pixel would have been clipped rather than folded. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3 p-4 stagger">
          {tiles.map((t) => (
            <MetricStat
              key={t.label}
              icon={t.icon}
              label={t.label}
              value={fmtNum(t.to)}
              valueRange={
                singleDay
                  ? undefined
                  : {
                      from: fmtNum(t.from),
                      to: fmtNum(t.to),
                      fromLabel: startLabel,
                      toLabel: endLabel,
                    }
              }
              sub={singleDay ? endLabel : undefined}
              subDim
              info={t.info}
            />
          ))}
        </div>
      </SectionCard>
    </Reveal>
  );
}

// ── B. Broadcast & Messaging ─────────────────────────────────────────────
function BroadcastSection({ broadcast }: { broadcast: BroadcastMetrics }) {
  const { ref, inView } = useRevealOnScroll<HTMLDivElement>();
  const stages: FunnelStage[] = [
    { label: "Broadcast Sent", value: broadcast.broadcastSent, color: "var(--chart-1)" },
    { label: "Broadcast Reach", value: broadcast.reach, color: "var(--chart-2)" },
    { label: "Read", value: broadcast.read, color: "var(--chart-3)" },
  ];
  return (
    <Reveal innerRef={ref} inView={inView}>
      <SectionCard title="Broadcast & Messaging">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 stagger">
          <MetricStat
            icon={Radio}
            label="Broadcast Sent"
            value={fmtNum(broadcast.broadcastSent)}
            sub={`across ${fmtNum(broadcast.campaignsSent)} broadcasts`}
            subDim
            info={"Number of broadcast\nmessages sent."}
          />
          <MetricStat
            icon={Megaphone}
            label="Broadcast Reach"
            value={fmtNum(broadcast.reach)}
            info={"Number of broadcast\nmessage recipients."}
          />
          <MetricStat
            icon={MessageSquare}
            label="Message Received"
            value={fmtNum(broadcast.messageReceived)}
            info="Number of messages received from conversations started by customers."
          />
        </div>
        {inView && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 border-t border-border p-4">
            <div className="lg:col-span-2 rounded-xl border border-border bg-card/60 glass">
              <StepFunnel stages={stages} />
            </div>
            <div className="grid grid-cols-1 gap-3">
              <MetricStat
                icon={CheckCheck}
                label="Delivery Rate"
                value={fmtPct(broadcast.deliveryRate)}
                info={"Rate of broadcast messages received\nby contacts (Reach ÷ Sent)."}
              />
              <MetricStat
                icon={Eye}
                label="Read Rate"
                value={fmtPct(broadcast.readRate)}
                info={"Rate of broadcast messages\nread by contacts."}
              />
            </div>
          </div>
        )}
      </SectionCard>
    </Reveal>
  );
}

// ── C. Conversation & Product Intelligence ───────────────────────────────
function ConversationSection({
  orders,
  scale,
  totalConversations,
}: {
  orders: OrdersAndSales;
  scale: number;
  totalConversations: number;
}) {
  const { ref, inView } = useRevealOnScroll<HTMLDivElement>();
  return (
    <Reveal innerRef={ref} inView={inView}>
      <SectionCard
        title="Conversation & Product Intelligence"
        action={
          <CornerStat
            value={fmtNum(totalConversations)}
            label="Total Conversations"
            info="Number of conversations that took place."
          />
        }
      >
        {inView && (
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-border border-t border-border">
            <RankedListColumn
              title="Most Asked"
              info="Products asked about the most."
              icon={HelpCircle}
              items={scaleRankedProducts(mostAskedProducts, scale)}
              color="var(--chart-1)"
            />
            <RankedListColumn
              title="Most Added to Cart"
              info="Products added to cart the most."
              icon={ShoppingCart}
              items={orders.mostAddedToCart}
              color="var(--chart-2)"
            />
            <RankedListColumn
              title="Most Unfulfilled"
              info="Products asked about the most but not fulfilled because they are out of stock or not available."
              icon={PackageX}
              items={scaleRankedProducts(mostUnfulfilledProducts, scale)}
              color="var(--chart-3)"
            />
          </div>
        )}
      </SectionCard>
    </Reveal>
  );
}

// ── D. Orders & Sales ─────────────────────────────────────────────────────
function OrdersSection({
  orders,
  trendMeasure,
  setTrendMeasure,
  brandFilter,
  setBrandFilter,
  brandOptions,
}: {
  orders: OrdersAndSales;
  trendMeasure: TrendMeasure;
  setTrendMeasure: (m: TrendMeasure) => void;
  /** Held by the page, not here: the brands change what is computed, not
   *  just what is drawn. */
  brandFilter: string[];
  setBrandFilter: (b: string[]) => void;
  /** Every brand the workspace carries, in catalogue order. */
  brandOptions: string[];
}) {
  const { ref, inView } = useRevealOnScroll<HTMLDivElement>();
  const { ref: trendRef, width: trendWidth } = useMeasuredWidth<HTMLDivElement>();
  // Until the axis has been measured, Recharts' own thinning stands in — one
  // frame of its spacing beats a frame of two labels.
  const xTicks = trendTicks(
    orders.salesTrend.map((p) => p.bucket),
    orders.trendGranularity,
    trendWidth,
  );
  // One series under a fixed key, rather than four keys on one row. Recharts
  // only tweens a line when its points change under the same dataKey:
  // switching the key swapped the path in a single frame, and re-mounting
  // the Area left the panel blank for a third of a second before it drew
  // itself back in. This way the line travels from the old shape to the new
  // one, which is the thing the tab is claiming to do.
  const trendData = useMemo(
    () => orders.salesTrend.map((p) => ({ bucket: p.bucket, v: p[trendMeasure] })),
    [orders.salesTrend, trendMeasure],
  );
  const narrowed = brandFilter.length > 0;
  // One or two brands are named outright; past that the names cost more room
  // than they buy, and the filter itself is one glance away.
  const brandsNamed = brandFilter.join(" + ");
  const brandLabel = brandFilter.length <= 2 ? brandsNamed : `${brandFilter.length} brands`;
  // Repeated under all three figures on purpose: a tile read on its own has
  // to carry its own scope.
  const brandScope = narrowed ? `${brandLabel} only` : undefined;
  // A brand the range holds no orders for is a real answer, not a blank
  // panel — say so instead of drawing a flat line along zero.
  const trendEmpty = orders.salesTrend.every(
    (p) => !p.value && !p.orders && !p.transactions && !p.buyers && !p.pcs,
  );
  // Hue follows the brand, never its rank in the bar chart: the catalogue
  // fixes the order, so a date range that drops a brand cannot repaint the
  // ones that remain.
  const brandHue = (brand: string) => {
    const i = brandOptions.indexOf(brand);
    return BRAND_COLORS[(i < 0 ? brandOptions.length : i) % BRAND_COLORS.length];
  };
  return (
    <Reveal innerRef={ref} inView={inView}>
      <SectionCard
        title="Orders & Sales"
        action={
          // -mr-1 so the trigger's right edge lands on the tiles' and the
          // measure group's, not 4px inside them: the card header carries
          // px-5 and the body p-4, and three right edges in a column have to
          // be one line.
          <div className="-mr-1">
            <SclMultiSelect
              values={brandFilter}
              options={brandOptions.map((b) => ({ value: b, label: b }))}
              onChange={setBrandFilter}
              allLabel="All Brands"
              pageSize={5}
              ariaLabel="Read this section through one or more brands"
              menuWidth={224}
            />
          </div>
        }
      >
        {/* Five figures, and the five tabs under them read in the same
            order: Sales, Orders, Transactions, Buyers, Pcs. The row fits as
            many across as 210px apiece allows and wraps the rest, so the
            rupiah figure never has to break mid-number on a narrow window. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3 p-4 stagger">
          <MetricStat
            icon={CircleDollarSign}
            label="Total Sales"
            value={fmtIDR(orders.totalSales)}
            valueSize="md"
            sub={brandScope}
            subDim
            info={
              // Two sentences, two lines. As one run it wrapped to three
              // centred lines that broke mid-clause; the break goes where the
              // thought does. The hint used to read "Total sales (IDR)",
              // which only said the label again: what a reader needs is which
              // orders are in it and what is already counted.
              narrowed
                ? `Rupiah value of the ${brandsNamed} lines in every paid order in the range.\nTax, payment fees and order-level discounts stay out, so the brands do not add back up to the unfiltered figure.`
                : "Rupiah taken on every order in the selected range, chat orders and counter sales alike.\nDiscounts are off, PPN and payment fees are in. Cancelled orders and orders awaiting payment are out."
            }
          />
          <MetricStat
            icon={ClipboardList}
            label="Total Orders"
            value={fmtNum(orders.totalOrders)}
            valueSize="md"
            sub={brandScope}
            subDim
            info={
              narrowed
                ? `Number of incoming orders holding at least one ${brandsNamed} item, paid or not (total count).`
                : "Number of incoming orders, paid or not\n(total count)."
            }
          />
          <MetricStat
            icon={Receipt}
            label="Total Transactions"
            value={fmtNum(orders.totalTransactions)}
            valueSize="md"
            sub={brandScope}
            subDim
            info={
              narrowed
                ? `Number of transactions made / paid holding at least one ${brandsNamed} item (total count).`
                : "Number of transactions made / paid (total count)."
            }
          />
          <MetricStat
            icon={Users}
            label="Total Buyers"
            value={fmtNum(orders.totalBuyers)}
            valueSize="md"
            sub={brandScope}
            subDim
            info={
              narrowed
                ? `Number of customers who paid for ${brandsNamed} in this period. One person buying four times is one buyer.`
                : "Number of customers who paid in this period. One person buying four times is one buyer."
            }
          />
          <MetricStat
            icon={Package}
            label="Total Pcs"
            value={fmtNum(orders.totalQty)}
            valueSize="md"
            sub={brandScope}
            subDim
            info={
              narrowed
                ? `Number of ${brandsNamed} pieces sold (total units).`
                : "Number of pieces sold (total units)."
            }
          />
        </div>
        <div className="border-t border-border p-4">
          {/* The caption leads and the measure closes the row at the far
              edge, flush with the tiles above it. The brands the figures are
              read through now sit in the section header, where they govern
              the tiles as well as the line. */}
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {/* Keyed so the caption fades through rather than swapping
                  under the eye: the tab and the words have to read as one
                  move, or the chart looks like it changed on its own. */}
              <span key={trendMeasure} className={`${CAPTION} animate-fade-in`}>
                {TREND_MEASURES[trendMeasure].caption}
              </span>
              {narrowed && (
                <span
                  key={brandLabel}
                  className="animate-fade-in text-[12px] text-foreground/70"
                  title={brandsNamed}
                >
                  {brandLabel}
                </span>
              )}
            </div>
            <MeasureToggle value={trendMeasure} onChange={setTrendMeasure} />
          </div>
          <div className="h-52" ref={trendRef}>
            {trendEmpty && narrowed ? (
              <div className="grid h-full place-items-center rounded-lg border border-dashed border-border bg-card/30 px-6 text-center">
                <div>
                  <div className="text-[13px] font-medium text-foreground">
                    No {brandsNamed} orders in this range
                  </div>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    Widen the date range, or pick a brand that sold in it.
                  </p>
                </div>
              </div>
            ) : null}
            {inView && !(trendEmpty && narrowed) && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesTrend" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="bucket"
                    stroke={axisColor}
                    tickLine={false}
                    axisLine={false}
                    // Evenly stepped labels, chosen against the measured
                    // width — see trendTicks. Recharts' own thinning only
                    // stands in for the frame before the axis is measured.
                    ticks={xTicks.length ? xTicks : undefined}
                    interval={xTicks.length ? 0 : "preserveStartEnd"}
                    minTickGap={16}
                    tick={<TrendAxisTick granularity={orders.trendGranularity} />}
                  />
                  <YAxis
                    stroke={axisColor}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    tickFormatter={(v: number) =>
                      trendMeasure === "value" && v >= 1_000_000
                        ? `${fmtDec(v / 1_000_000)}jt`
                        : fmtNum(v)
                    }
                  />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    labelStyle={chartLabelStyle}
                    itemStyle={chartItemStyle}
                    labelFormatter={(b: string) => trendLabel(b, orders.trendGranularity)}
                    formatter={(v: number) => [
                      TREND_MEASURES[trendMeasure].format(Number(v)),
                      TREND_MEASURES[trendMeasure].label,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="v"
                    stroke="var(--chart-1)"
                    fill="url(#salesTrend)"
                    strokeWidth={2}
                    isAnimationActive
                    animationDuration={560}
                    animationEasing="ease-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="border-t border-border p-4">
          <div className={`${CAPTION} mb-2 inline-flex items-center gap-1`}>
            Qty Sold by Brand{" "}
            <InfoHint
              text={
                narrowed
                  ? "Number of items sold (per brand). Every brand stays on the chart whatever the filter holds. The ones not picked are dimmed, so a brand can still be read against the rest."
                  : "Number of items sold (per brand)."
              }
            />
          </div>
          {/* The row pitch is what is held fixed here, not the panel height: a
              bar plus the air around it comes to 35px whether the range turned
              up two brands or five, so the bars never crowd at one filter and
              drift apart at another. The 36px covers the value axis beneath
              them and the top margin. */}
          <div style={{ height: Math.max(1, orders.qtyByBrand.length) * 35 + 36 }}>
            {inView && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={orders.qtyByBrand}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis
                    type="number"
                    stroke={axisColor}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  {/* 120, not 100. A brand name is one line and has to stay
                      one line, and at 100 the axis gave "Dolce & Gabbana"
                      exactly the 90px it measures — flush against the edge
                      with nothing to spare, so the next name a brand
                      manager adds would have been cut off rather than
                      wrapped. The width comes out of the bars, which have
                      it. */}
                  <YAxis
                    type="category"
                    dataKey="brand"
                    stroke={axisColor}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    width={120}
                  />
                  <Tooltip
                    cursor={{ fill: cursorFill }}
                    contentStyle={chartTooltipStyle}
                    labelStyle={chartLabelStyle}
                    itemStyle={chartItemStyle}
                    formatter={(v: number) => [fmtNum(Number(v)), "Units sold"]}
                  />
                  <Bar
                    dataKey="qty"
                    radius={[0, 6, 6, 0]}
                    barSize={18}
                    isAnimationActive
                    animationDuration={700}
                  >
                    {orders.qtyByBrand.map((d) => (
                      <Cell
                        key={d.brand}
                        fill={brandHue(d.brand)}
                        fillOpacity={!narrowed || brandFilter.includes(d.brand) ? 1 : 0.25}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </SectionCard>
    </Reveal>
  );
}

// ── E. Averages / Basket Economics ───────────────────────────────────────
function AveragesSection({ averages }: { averages: ReturnType<typeof computeAverages> }) {
  const { ref, inView } = useRevealOnScroll<HTMLDivElement>();
  return (
    <Reveal innerRef={ref} inView={inView}>
      <SectionCard title="Averages & Basket Economics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 stagger">
          <MetricStat
            icon={Repeat}
            label="Avg. Messages Between Transactions"
            value={fmtDec(avgMessagesBetweenTransaction)}
            info="Average number of messages sent between transactions."
          />
          <MetricStat
            icon={Wallet}
            label="Avg. Order Value"
            value={fmtIDR(averages.avgOrderValue)}
            info={"Average order value\n(Sales ÷ Orders)."}
          />
          <MetricStat
            icon={Tags}
            label="Avg. Selling Price"
            value={fmtIDR(averages.avgSellingPrice)}
            info="Average selling price per item (Sales ÷ Qty Sold)."
          />
          <MetricStat
            icon={ShoppingBasket}
            label="Avg. Basket Size"
            value={fmtDec(averages.avgBasketSize)}
            sub="items / order"
            subInline
            info="Average number of items per order (Qty Sold ÷ Orders)."
          />
        </div>
      </SectionCard>
    </Reveal>
  );
}

// ── F. Funnel & Conversion ───────────────────────────────────────────────
function ConversionSection({
  broadcast,
  orders,
  funnelRates,
  totalConversations,
}: {
  broadcast: BroadcastMetrics;
  orders: OrdersAndSales;
  funnelRates: ReturnType<typeof computeFunnelRates>;
  totalConversations: number;
}) {
  const { ref, inView } = useRevealOnScroll<HTMLDivElement>();
  const stages: FunnelStage[] = [
    { label: "Broadcast Sent", value: broadcast.broadcastSent, color: "var(--chart-1)" },
    { label: "Conversations", value: totalConversations, color: "var(--chart-2)" },
    { label: "Transactions", value: orders.totalTransactions, color: "var(--chart-3)" },
  ];
  return (
    <Reveal innerRef={ref} inView={inView}>
      <SectionCard title="Funnel & Conversion">
        {inView && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 p-4">
            <div className="lg:col-span-2 rounded-xl border border-border bg-card/60 glass">
              <StepFunnel stages={stages} />
            </div>
            <div className="grid grid-cols-1 gap-3">
              <MetricStat
                icon={Reply}
                label="Conversation Rate"
                value={fmtPct(funnelRates.conversationRate)}
                info="Rate of conversations after a broadcast is sent (Total Replies ÷ Total Broadcast)."
              />
              <MetricStat
                icon={TrendingUp}
                label="Conversion Rate"
                value={fmtPct(funnelRates.conversionRate)}
                info="Rate of transactions from conversations (Transactions ÷ Conversations)."
              />
            </div>
          </div>
        )}
      </SectionCard>
    </Reveal>
  );
}

// ── Date range popover — filters every metric on the page down to the
// selected window (presets or a custom from/to pair). ──────────────────────
// Both helpers work directly on the "YYYY-MM-DD" components — parsing via
// `new Date(iso)` interprets local vs. UTC differently depending on whether
// a time component is present, which can silently shift the date by a day
// depending on the machine's timezone (and SSR/client can disagree too).
function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The one window the Overview names. Everything else is a custom range.
 *
 * There were trailing windows here, and before them a Lifetime view. Both
 * went at the owner's call: the trailing ones because a reader who wants a
 * period can say which, and Lifetime because every segment on this page is
 * defined against the last six months, so an all-time view answered a
 * different question than its tiles were labelled with. Six months is still
 * the cap a custom range is held to.
 *
 * "By Today" is the last day the data has, not the wall clock's today, so it
 * always lands on real trading.
 */
/**
 * What each trend reading is called and how its numbers read.
 *
 * The caption changes with the measure rather than staying "Sales Trend"
 * over a line counting people: a chart whose title disagrees with its axis
 * is worse than one with no title. It names the tile the line is drawn
 * from and says it is over time, because that is the pairing — one tab per tile, same order, so a
 * tab is "this figure over time" rather than a fifth thing to learn.
 */
const TREND_MEASURES: Record<
  TrendMeasure,
  { label: string; caption: string; format: (v: number) => string }
> = {
  value: { label: "Sales", caption: "Total Sales Over Time", format: (v) => fmtIDR(v) },
  orders: {
    label: "Orders",
    caption: "Total Orders Over Time",
    format: (v) => `${fmtNum(v)} ${v === 1 ? "order" : "orders"}`,
  },
  transactions: {
    label: "Transactions",
    caption: "Total Transactions Over Time",
    format: (v) => `${fmtNum(v)} ${v === 1 ? "transaction" : "transactions"}`,
  },
  buyers: {
    label: "Buyers",
    caption: "Total Buyers Over Time",
    format: (v) => `${fmtNum(v)} ${v === 1 ? "buyer" : "buyers"}`,
  },
  pcs: { label: "Pcs", caption: "Total Pcs Over Time", format: (v) => `${fmtNum(v)} pcs` },
};

/**
 * The measure tabs. One pill travels to the tab you picked instead of a
 * background appearing under it: the movement is what says the two are the
 * same control, and it points at where the reading came from.
 */
function MeasureToggle({
  value,
  onChange,
}: {
  value: TrendMeasure;
  onChange: (m: TrendMeasure) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const place = () => {
      const tab = group.querySelector<HTMLElement>(`[data-measure="${value}"]`);
      if (tab) setPill({ left: tab.offsetLeft, width: tab.offsetWidth });
    };
    place();
    // The labels are text, so a font that arrives late or a window that
    // narrows moves them after the first measurement. Without this the pill
    // stays where the tab used to be.
    const ro = new ResizeObserver(place);
    ro.observe(group);
    return () => ro.disconnect();
  }, [value]);

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label="Trend measure"
      className="relative ml-auto inline-flex items-center rounded-md border border-border bg-card/40 p-0.5"
    >
      {pill && (
        <span
          aria-hidden
          // It mounts already in place, so the first paint does not slide in
          // from the left edge; every move after that is the transition.
          className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded bg-primary/15 transition-[transform,width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
        />
      )}
      {(Object.keys(TREND_MEASURES) as TrendMeasure[]).map((m) => {
        const on = value === m;
        return (
          <button
            key={m}
            type="button"
            data-measure={m}
            aria-pressed={on}
            onClick={() => onChange(m)}
            className={`press relative z-10 h-7 rounded px-2.5 text-[12px] font-medium transition-colors duration-200 ${
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {TREND_MEASURES[m].label}
          </button>
        );
      })}
    </div>
  );
}

function overviewPresets(fullRange: DateRange): { label: string; range: DateRange }[] {
  return [{ label: "By Today", range: { start: fullRange.end, end: fullRange.end } }];
}

function DateRangePopover({
  requested,
  range,
  clipped,
  fullRange,
  selectedLabel,
  onChange,
}: {
  /** What the user asked for — the custom pair as typed, before the
   *  six-month rule has had its say. */
  requested: DateRange;
  /** What the page is actually reading. */
  range: DateRange;
  clipped: boolean;
  fullRange: DateRange;
  selectedLabel: string | null;
  onChange: (range: DateRange, presetLabel: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const label = selectedLabel ?? fmtDateRange(range.start, range.end);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 h-9 rounded-md border border-border bg-card/60 px-3 text-[13px] text-muted-foreground hover:text-foreground hover:bg-card transition-colors duration-150"
      >
        <Calendar className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[210px] truncate">{label}</span>
        {clipped && (
          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[12px] font-medium text-amber-700 leading-none">
            6 mo
          </span>
        )}
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-border bg-popover shadow-xl p-2 animate-scale-in origin-top-left">
          <div className="space-y-0.5">
            {overviewPresets(fullRange).map((p) => {
              const active = selectedLabel === p.label;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    onChange(p.range, p.label);
                    setOpen(false);
                  }}
                  className={`w-full text-left h-8 px-3 rounded-md text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? "bg-primary/15 text-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="my-2 border-t border-border" />
          <div className="px-1 pb-1 space-y-1.5">
            <div className="text-[12px] uppercase tracking-wider text-muted-foreground px-2">
              Custom Range
            </div>
            {/* Bound to the clipped dates, not to what was typed: these two
                fields have to agree with the figures on the page, and the
                badge below is what explains the difference. */}
            <BoundedDateInput
              value={range.start}
              min={fullRange.start}
              max={range.end}
              label="From date"
              onCommit={(iso) => onChange({ start: iso, end: requested.end }, null)}
            />
            <BoundedDateInput
              value={range.end}
              min={fullRange.start}
              max={fullRange.end}
              label="To date"
              onCommit={(iso) => onChange({ start: requested.start, end: iso }, null)}
            />
            {/* What the data covers, which is the one fact you need before
                picking a date. The six-month rule used to be spelled out
                here too, which put two different spans in one line and the
                second one named years this control will not use; it is said
                by the amber line below instead, and only when a range
                really was shortened. */}
            {!clipped && (
              <p className="px-2 pt-0.5 text-[12px] leading-snug text-muted-foreground">
                Data runs {fmtDateRange(fullRange.start, fullRange.end)}.
              </p>
            )}
            {clipped && (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[12px] leading-snug text-amber-700">
                You asked for {fmtDateWithYear(requested.start)} – {fmtDateWithYear(requested.end)}.
                Every segment here is defined over 6 months, so the last {MAX_RANGE_MONTHS} months
                of it are shown.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────
function Dashboard() {
  const txState = useTransactionsStore();
  const { brands } = useSkuStore();

  const fullRange = useMemo(
    () => getTransactionDateBounds(txState.transactions),
    [txState.transactions],
  );
  // What was asked for, which is not always what gets read: a custom range
  // longer than six months is shortened to its last six. Both are kept so
  // the picker can show the dates in force and still say which ones were
  // typed.
  const [requested, setRequested] = useState<DateRange>(() => ({
    start: fullRange.end,
    end: fullRange.end,
  }));
  // The only window the page still names, so it is the one it opens on.
  const [selectedLabel, setSelectedLabel] = useState<string | null>("By Today");
  const { range, clipped } = useMemo(() => clipToMaxWindow(requested), [requested]);

  const applyRange = (next: DateRange, presetLabel: string | null) => {
    // Pulling the end date back behind the start leaves a window that runs
    // backwards, and every tile on the page empties with no explanation. The
    // date the user just set is the one they meant, so the other end follows
    // it rather than the page breaking.
    const ordered = next.end < next.start ? { start: next.end, end: next.end } : next;
    setRequested(ordered);
    setSelectedLabel(presetLabel);
  };

  const scale = useMemo(
    () => computeRangeScale(txState.transactions, range, fullRange),
    [txState.transactions, range, fullRange],
  );
  const audience = useMemo(
    () => computeAudienceReading(txState.transactions, range),
    [txState.transactions, range],
  );
  // The trend answers four questions over one set of buckets. Which one is
  // being asked, and whose brand is being asked about, are the reader's to
  // choose — the UAT asked for both, and a chart that only ever draws
  // rupiah makes "did more people buy?" unanswerable.
  const [trendMeasure, setTrendMeasure] = useState<TrendMeasure>("value");
  const [brandFilter, setBrandFilter] = useState<string[]>([]);
  // Two readings, deliberately: the brand filter belongs to Orders & Sales,
  // so the sections that only borrow a total from it — Averages, the funnel,
  // Most Added to Cart — keep reading the whole business.
  const ordersAll = useMemo(
    () => computeOrdersAndSales(txState.transactions, range),
    [txState.transactions, range],
  );
  const orders = useMemo(
    () => computeOrdersAndSales(txState.transactions, range, brandFilter),
    [txState.transactions, range, brandFilter],
  );
  // Every brand the workspace carries, catalogue order. A brand that sold
  // nothing in the range is still a brand the reader can ask about — the
  // chart says so in words rather than being quietly unaskable.
  const brandOptions = useMemo(() => brands.map((b) => b.name), [brands]);
  const broadcast = useMemo(() => computeBroadcastMetrics(range, scale), [range, scale]);
  const averages = useMemo(() => computeAverages(ordersAll), [ordersAll]);
  const conversationsCount = useMemo(() => scaledTotalConversations(scale), [scale]);
  const funnelRates = useMemo(
    () => computeFunnelRates(broadcast, conversationsCount, ordersAll.totalTransactions),
    [broadcast, conversationsCount, ordersAll.totalTransactions],
  );

  return (
    <TooltipProvider delayDuration={150}>
      <AppShell
        title="Overview"
        subtitle="ARMA Workspace"
        titleAside={
          <DateRangePopover
            requested={requested}
            range={range}
            clipped={clipped}
            fullRange={fullRange}
            selectedLabel={selectedLabel}
            onChange={applyRange}
          />
        }
      >
        <div className="space-y-5 pb-[50px]">
          {/* Header row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="text-lg font-semibold">Hello, Aria 👋</div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/inbox"
                className="press inline-flex items-center h-9 rounded-md bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Open Inbox
              </Link>
              <Link
                to="/broadcasts"
                className="inline-flex items-center h-9 rounded-md border border-border bg-card/60 px-4 text-[14px] font-medium hover:bg-card transition-colors"
              >
                New Broadcast
              </Link>
            </div>
          </div>

          <AudienceSection audience={audience} />
          <BroadcastSection broadcast={broadcast} />
          <ConversationSection
            orders={ordersAll}
            scale={scale}
            totalConversations={conversationsCount}
          />
          <OrdersSection
            orders={orders}
            trendMeasure={trendMeasure}
            setTrendMeasure={setTrendMeasure}
            brandFilter={brandFilter}
            setBrandFilter={setBrandFilter}
            brandOptions={brandOptions}
          />
          <AveragesSection averages={averages} />
          <ConversionSection
            broadcast={broadcast}
            orders={ordersAll}
            funnelRates={funnelRates}
            totalConversations={conversationsCount}
          />

          {!LITE_MODE && <CrmLoyaltyAnalytics />}
        </div>
      </AppShell>
    </TooltipProvider>
  );
}
