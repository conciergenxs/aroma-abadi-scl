import sclIconAsset from "@/assets/aroma-abadi-icon-sand.png";
import sclLogoAsset from "@/assets/aroma-abadi-logo-sand.png";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect, useMemo, type ReactNode, type ComponentProps } from "react";
import { useEscapeKey } from "@/lib/use-escape-key";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  LayoutDashboard,
  Inbox,
  Users,
  Megaphone,
  FileText,
  Settings,
  Bell,
  User,
  LogOut,
  ChevronDown,
  ChevronLeft,
  UserPlus,
  Radio,
  PackageX,
  Receipt,
  Package,
  BadgeCheck,
  ChevronsLeft,
  Eye,
  ChevronsRight,
  Menu,
  MessageCircle,
  ShoppingBag,
  Megaphone as MegaphoneIcon,
  CheckCheck,
  X as XIcon,
  Tag,
  Share2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InviteModal } from "@/components/scl/invite-modal";

// ── Mock Notifications ───────────────────────────────────────────────────────
type MockNotif = {
  id: string;
  title: string;
  body: string;
  time: string;
  icon: typeof Bell;
  iconBg: string;
  iconColor: string;
  /** Where pressing it goes, for the ones that are about something the
   *  reader can open. A notification you cannot act on is only noise. */
  to?: { path: "/complaints"; ret: string };
};

/** How long ago, in the register a notification list uses. */
function agoLabel(iso: string, now: number): string {
  const mins = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
const MOCK_NOTIFS: MockNotif[] = [
  {
    id: "n1",
    title: "New message from Dewi Lestari",
    body: "Hi Arma! A customer is asking about the 12.12 promo, how should I explain it?",
    time: "2 minutes ago",
    icon: MessageCircle,
    iconBg: "bg-sky-500/15",
    iconColor: "text-sky-400",
  },
  {
    id: "n2",
    title: "New transaction INV-2024-0089",
    body: "Putri Anggraini just checked out Velvet Rouge Shade 03 · Rp 485.000",
    time: "15 minutes ago",
    icon: ShoppingBag,
    iconBg: "bg-emerald-500/15",
    iconColor: "text-emerald-400",
  },
  {
    id: "n3",
    title: "Broadcast 'Promo Harbolnas' sent",
    body: "Successfully sent to 248 contacts. Delivery rate 96.4%.",
    time: "1 hour ago",
    icon: MegaphoneIcon,
    iconBg: "bg-primary/15",
    iconColor: "text-primary",
  },
  {
    id: "n4",
    title: "New message from Hesti Andriani",
    body: "Arma, which shade is best-selling at Pakuwon this month?",
    time: "2 hours ago",
    icon: MessageCircle,
    iconBg: "bg-sky-500/15",
    iconColor: "text-sky-400",
  },
  {
    id: "n5",
    title: "New transaction INV-2024-0088",
    body: "Bayu Hartanto checked out Glow Serum (3 pcs) + Vitamin C Serum · Rp 1.240.000",
    time: "3 hours ago",
    icon: ShoppingBag,
    iconBg: "bg-emerald-500/15",
    iconColor: "text-emerald-400",
  },
  {
    id: "n6",
    title: "Template 'Cart Reminder' approved",
    body: "Your WhatsApp message template has been approved and is ready to use.",
    time: "Yesterday",
    icon: CheckCheck,
    iconBg: "bg-violet-500/15",
    iconColor: "text-violet-400",
  },
];

type NavItem = {
  to:
    | "/"
    | "/inbox"
    | "/contacts"
    | "/broadcasts"
    | "/templates"
    | "/transactions"
    | "/complaints"
    | "/sku"
    | "/promo-codes"
    | "/referral"
    | "/settings";
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  badge?: number;
  /** Hidden from anyone whose role doesn't carry this. */
  needs?: Capability;
  /** Only in the full build — the lite deployment doesn't carry this page. */
  full?: boolean;
  /** The permission that opens this page, for the preview links. */
  perm?: string;
};
const topNav: NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard, exact: true },
  { to: "/inbox", label: "Inbox", icon: Inbox, needs: "inbox", perm: "inbox" },
  { to: "/contacts", label: "Contacts", icon: Users, needs: "contacts", perm: "contacts" },
  {
    to: "/broadcasts",
    label: "Broadcast",
    icon: Megaphone,
    needs: "broadcast.view",
    perm: "broadcast",
  },
  {
    to: "/templates",
    label: "Templates",
    icon: FileText,
    needs: "templates.view",
    perm: "templates",
  },
  {
    to: "/sku",
    label: "SKU & Knowledge",
    icon: Package,
    needs: "knowledge.view",
    perm: "knowledge",
  },
  {
    to: "/transactions",
    label: "Transactions",
    icon: Receipt,
    needs: "transactions",
    perm: "transactions",
  },
  // Directly under Transactions, because a return is an order that went
  // wrong and whoever is looking for one has just looked at the other. Its
  // counter is filled in at render time, not here: the number is however
  // many returns are sitting in the warehouse's queues right now.
  {
    to: "/complaints",
    label: "Complaints",
    icon: PackageX,
    needs: "transactions",
    perm: "transactions",
  },
  { to: "/promo-codes", label: "Promo Codes", icon: Tag, needs: "promo", perm: "promo" },
  {
    to: "/referral",
    label: "Referral",
    icon: Share2,
    needs: "promo",
    full: true,
    perm: "promo",
  },
];
const bottomNav: NavItem[] = [
  { to: "/settings", label: "Settings", icon: Settings, needs: "settings" },
];

/** Whether the sidebar is expanded, remembered per browser. */
const SIDEBAR_KEY = "aroma_sidebar_expanded";

export function AppShell({
  children,
  title,
  subtitle,
  titleAside,
  actions,
  noPadding,
  backTo,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  /** Sits immediately beside the title block, behind a separator — for a
   *  control that scopes the page itself, such as Overview's date range.
   *  `actions` is the far-right group instead. */
  titleAside?: ReactNode;
  actions?: ReactNode;
  noPadding?: boolean;
  backTo?: string;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // A page nobody in this role may open shouldn't be offered in the first
  // place — a Leader has no business on the commercial pages.
  const currentUser = useCurrentUser();
  const previewed = usePreviewedCondition();
  const invite = usePermission("settings-users");
  const canSee = (i: NavItem) =>
    (!i.needs || roleCan(currentUser.role, i.needs)) &&
    !(i.full && LITE_MODE) &&
    !(i.perm && previewed?.id === i.perm);
  const visibleTopNav = topNav.filter(canSee);
  // The counter beside Complaints: how many returns are waiting on somebody
  // here to look and decide, and nothing else. Read from the store rather
  // than written into the nav table, so it is the real queue and not a
  // number someone has to remember to update.
  const { complaints } = useComplaintsStore();
  const complaintQueue = reviewCount(complaints);
  const badgeFor = (i: NavItem) => (i.to === "/complaints" ? complaintQueue : i.badge);
  const visibleBottomNav = bottomNav.filter(canSee);
  const navigate = useNavigate();
  const [inviteOpen, setInviteOpen] = useState(false);
  // AppShell remounts on every route change, so this has to outlive it or the
  // sidebar springs back open each time the user navigates.
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    try {
      setExpanded(localStorage.getItem(SIDEBAR_KEY) !== "0");
    } catch {
      /* private mode — keep the default */
    }
  }, []);
  const toggleExpanded = () =>
    setExpanded((v) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const notifRef = useRef<HTMLDivElement>(null);
  const notifBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (notifRef.current?.contains(t) || notifBtnRef.current?.contains(t)) return;
      setNotifOpen(false);
    };
    window.addEventListener("mousedown", handler);
    return () => window.removeEventListener("mousedown", handler);
  }, [notifOpen]);

  // Below md the sidebar is hidden, so the same nav opens as a drawer from the
  // header — otherwise a narrow window strands the user on the current page.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);
  useEscapeKey(mobileNavOpen, () => setMobileNavOpen(false));

  // A complaint is the one thing in this workspace that arrives needing a
  // decision from whoever sees it, so every return still waiting for one
  // gets an alert of its own, above the rest, and opens straight onto the
  // return it names rather than onto the list.
  const notifs: MockNotif[] = useMemo(() => {
    const now = Date.now();
    const alerts = complaints
      .filter((c) => c.stage === "Awaiting Review")
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
      .map<MockNotif>((c) => ({
        id: `cmp-${c.id}`,
        title: `New complaint ${c.returnId}`,
        body: `${c.customerName} reported ${c.kind === "Not Received" ? "an order that never arrived" : "a wrong or damaged item"}. Needs a decision.`,
        time: agoLabel(c.loggedAt, now),
        icon: PackageX,
        iconBg: "bg-amber-500/15",
        iconColor: "text-amber-400",
        to: { path: "/complaints", ret: c.returnId },
      }));
    return [...alerts, ...MOCK_NOTIFS];
  }, [complaints]);

  const markAllRead = () => setReadIds(new Set(notifs.map((n) => n.id)));
  const unreadCount = notifs.filter((n) => !readIds.has(n.id)).length;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Sidebar */}
      <aside
        className={`hidden md:flex h-full shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-200 ${
          expanded ? "w-56" : "w-[68px]"
        }`}
      >
        <div
          className={`flex flex-col w-full border-b border-sidebar-border py-[15px] gap-2 ${expanded ? "px-4" : "px-2 items-center"}`}
        >
          <div
            className={`flex w-full items-center ${expanded ? "justify-between" : "justify-center"}`}
          >
            {expanded && (
              <img
                src={sclIconAsset}
                alt="Aroma Abadi"
                className="h-[22px] w-auto object-contain"
                title="Aroma Abadi"
              />
            )}
            <button
              type="button"
              onClick={toggleExpanded}
              aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
              className="grid h-7 w-7 place-items-center rounded-md text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-white/[0.08] transition-colors"
            >
              {expanded ? (
                <ChevronsLeft className="h-4 w-4" />
              ) : (
                <ChevronsRight className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <nav
          className={`flex-1 w-full py-5 flex flex-col gap-1.5 ${expanded ? "px-2" : "items-center"}`}
        >
          {visibleTopNav.map((item) => {
            const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <SidebarLink
                key={item.to}
                to={item.to}
                label={item.label}
                active={active}
                badge={badgeFor(item)}
                Icon={Icon}
                expanded={expanded}
              />
            );
          })}
        </nav>
        <nav
          className={`w-full pb-3 pt-2 flex flex-col gap-1.5 border-t border-sidebar-border ${expanded ? "px-2" : "items-center"}`}
        >
          <SidebarButton
            label="Invite Workspace Members"
            disabled={!invite.allowed}
            disabledReason={invite.reason}
            Icon={UserPlus}
            onClick={() => setInviteOpen(true)}
            expanded={expanded}
          />
          {visibleBottomNav.map((item) => {
            const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <SidebarLink
                key={item.to}
                to={item.to}
                label={item.label}
                active={active}
                badge={badgeFor(item)}
                Icon={Icon}
                expanded={expanded}
              />
            );
          })}
        </nav>
      </aside>

      {/* Mobile navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden animate-fade-in">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative flex h-full w-64 flex-col border-r border-sidebar-border bg-sidebar slide-in-panel-left">
            <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-[15px]">
              <img
                src={sclIconAsset}
                alt="Aroma Abadi"
                className="h-[22px] w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="press grid h-7 w-7 place-items-center rounded-md text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-white/[0.08] transition-colors"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-2 py-4 flex flex-col gap-1.5">
              {visibleTopNav.map((item) => (
                <SidebarLink
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  active={item.exact ? pathname === item.to : pathname.startsWith(item.to)}
                  badge={badgeFor(item)}
                  Icon={item.icon}
                  expanded
                />
              ))}
            </nav>
            <nav className="border-t border-sidebar-border px-2 pb-3 pt-2 flex flex-col gap-1.5">
              <SidebarButton
                label="Invite Workspace Members"
                disabled={!invite.allowed}
                disabledReason={invite.reason}
                Icon={UserPlus}
                onClick={() => {
                  setMobileNavOpen(false);
                  setInviteOpen(true);
                }}
                expanded
              />
              {visibleBottomNav.map((item) => (
                <SidebarLink
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  active={item.exact ? pathname === item.to : pathname.startsWith(item.to)}
                  badge={badgeFor(item)}
                  Icon={item.icon}
                  expanded
                />
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex h-full flex-col flex-1 min-w-0 overflow-hidden">
        {/* z-40, not z-20. A positioned element with a z-index starts its own
            stacking context, so the notifications panel's z-50 only ranked it
            inside this header; against the page the whole header counted as
            20, and the Inbox's conversation header is 30, which painted over
            the panel. 40 clears the page's own chrome and still sits under
            the modals and overlays at 50 and above. */}
        <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-border bg-background/70 backdrop-blur px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
            className="press md:hidden -ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors"
          >
            <Menu className="h-4.5 w-4.5" />
          </button>
          <div className="flex items-center gap-1.5 min-w-0">
            {backTo && (
              <Link
                to={backTo as ComponentProps<typeof Link>["to"]}
                className="tap -ml-1.5 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-white/[0.06] h-7 w-7 transition-colors shrink-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </Link>
            )}
            {backTo ? (
              <Link
                to={backTo as ComponentProps<typeof Link>["to"]}
                className="flex flex-col hover:opacity-75 transition-opacity"
              >
                {title ? (
                  <h1
                    className={`font-semibold tracking-tight leading-tight ${subtitle ? "text-base" : "text-[15px]"}`}
                  >
                    {title}
                  </h1>
                ) : null}
                {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
              </Link>
            ) : (
              <div className="flex flex-col">
                {title ? (
                  <h1
                    className={`font-semibold tracking-tight leading-tight ${subtitle ? "text-base" : "text-[15px]"}`}
                  >
                    {title}
                  </h1>
                ) : null}
                {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
              </div>
            )}
            {titleAside ? (
              <>
                {/* A rule, not a pipe character: a glyph is only as tall as its
                    line box, so it stopped short of the control beside it. */}
                <span aria-hidden className="ml-1.5 h-9 w-px shrink-0 bg-border" />
                <div className="shrink-0">{titleAside}</div>
              </>
            ) : null}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {/* Notification Bell */}
            <div className="relative">
              <button
                ref={notifBtnRef}
                onClick={() => setNotifOpen((v) => !v)}
                className={`relative h-9 w-9 grid place-items-center rounded-md border border-border bg-card/60 hover:bg-card transition-colors ${notifOpen ? "border-primary/40 bg-primary/10" : ""}`}
                aria-label="Notifications"
              >
                <Bell
                  className={`h-4 w-4 ${notifOpen ? "text-primary" : "text-muted-foreground"}`}
                />
                {unreadCount > 0 && (
                  <span
                    key={unreadCount}
                    className="badge-new absolute -top-1 -right-1 h-4 min-w-4 px-0.5 rounded-full bg-primary text-[9px] font-bold text-primary-foreground grid place-items-center tabular-nums"
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  ref={notifRef}
                  className="fixed inset-x-2 top-[4.25rem] w-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[360px] rounded-xl border border-border bg-popover shadow-2xl z-50 overflow-hidden animate-scale-in origin-top-right"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <span className="text-sm font-semibold">Notifications</span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-[11px] text-primary hover:underline inline-flex items-center gap-1 transition-colors duration-150"
                        >
                          <CheckCheck className="h-3 w-3" /> Mark all as read
                        </button>
                      )}
                      <button
                        onClick={() => setNotifOpen(false)}
                        className="tap h-6 w-6 grid place-items-center rounded text-muted-foreground hover:text-foreground hover:bg-white/[0.05] transition-colors duration-150"
                      >
                        <XIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {/* List */}
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-border/60 stagger">
                    {notifs.map((n) => {
                      const isRead = readIds.has(n.id);
                      const Icon = n.icon;
                      return (
                        <button
                          key={n.id}
                          onClick={() => {
                            setReadIds((prev) => new Set([...prev, n.id]));
                            if (!n.to) return;
                            setNotifOpen(false);
                            navigate({ to: n.to.path, search: { ret: n.to.ret } });
                          }}
                          className={`w-full flex items-start gap-3 px-4 py-3.5 text-left hover:bg-white/[0.04] transition-colors ${!isRead ? "bg-primary/[0.04]" : ""}`}
                        >
                          <div
                            className={`mt-0.5 h-8 w-8 shrink-0 rounded-full grid place-items-center ${n.iconBg}`}
                          >
                            <Icon className={`h-3.5 w-3.5 ${n.iconColor}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p
                              className={`text-[13px] leading-snug ${isRead ? "text-foreground/70" : "text-foreground font-medium"}`}
                            >
                              {n.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                              {n.body}
                            </p>
                            <p className="text-[10px] text-muted-foreground/60 mt-1">{n.time}</p>
                          </div>
                          {!isRead && (
                            <span className="mt-2 h-2 w-2 rounded-full bg-primary shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* A page's own action is not workspace chrome like the bell and
                the account menu, so a rule keeps the two groups apart. */}
            {actions && <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />}
            {actions}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 pl-1 pr-2 h-9 rounded-md border border-border bg-card/60 hover:bg-card transition-colors">
                  <div className="h-6 w-6 rounded-full bg-gradient-to-br from-primary to-orange-700 flex items-center justify-center text-[10px] font-semibold text-primary-foreground">
                    {currentUser.name
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </div>
                  <span className="text-[13px] font-medium text-foreground hidden lg:block">
                    {currentUser.name}
                  </span>
                  <span className="text-[12px] text-muted-foreground hidden xl:block">
                    · {currentUser.role}
                  </span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground hidden lg:block" />
                </button>
              </DropdownMenuTrigger>
              {/* The default highlight here is the tan accent, which is a
                  louder thing than a menu row being pointed at. The Settings
                  rail already settled this for lists of links: a pale grey
                  fill and the text going full strength. */}
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  asChild
                  className="text-[15px] focus:bg-gray-50 focus:text-foreground"
                >
                  <Link to="/settings" className="cursor-pointer flex items-center gap-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    Profile Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer text-destructive focus:bg-gray-50 focus:text-destructive text-[15px]"
                  onClick={() => setLogoutOpen(true)}
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {previewed && (
          <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 sm:px-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-900">
              <Eye className="h-3 w-3" /> Permission preview
            </span>
            <span className="text-[13px] text-foreground">
              <span className="font-medium">{previewed.label}</span> is switched off.
            </span>
            <span className="text-[12px] text-muted-foreground">{previewed.effect}</span>
            <button
              onClick={() => permissionPreview.exit()}
              className="press ml-auto h-7 rounded-md border border-amber-500/40 bg-white/60 px-2.5 text-[12px] font-medium hover:bg-white transition-colors duration-150"
            >
              Exit Preview
            </button>
          </div>
        )}

        <main
          className={
            noPadding
              ? "flex-1 min-h-0 overflow-y-auto page-enter"
              : // 60px of run-off under the last element so a page never ends
                // flush against the viewport edge. noPadding pages own their
                // own layout (viewport-locked panes, sticky action bars) and
                // add the same run-off at their real scroll container instead.
                "flex-1 px-4 pt-4 sm:px-6 sm:pt-6 pb-[60px] overflow-y-auto page-enter"
          }
        >
          {children}
        </main>
      </div>
      {inviteOpen && <InviteModal onClose={() => setInviteOpen(false)} />}

      <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        {/* Narrower than the shared default. This one asks a single short
            question and the extra width was only making the line look lost
            in it. Set here rather than on AlertDialogContent itself, which
            every other dialog in the app also uses. */}
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave workspace?</AlertDialogTitle>
            {/* Broken after the first sentence rather than wherever 425px
                runs out. Left to wrap on its own the second line was the
                single word "saved.", which reads as a mistake rather than a
                sentence. */}
            <AlertDialogDescription className="whitespace-pre-line">
              {"You will be logged out of ARMA Dashboard.\nMake sure all work is saved."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors duration-150"
              onClick={() => {
                if (typeof window !== "undefined") window.localStorage.removeItem("scl_authed");
                sessionStore.signOut();
                navigate({ to: "/auth" });
              }}
            >
              Logout
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SidebarLink({
  to,
  label,
  active,
  badge,
  Icon,
  expanded,
}: {
  to: NavItem["to"];
  label: string;
  active: boolean;
  badge?: number;
  Icon: typeof LayoutDashboard;
  expanded: boolean;
}) {
  if (expanded) {
    return (
      <Link
        to={to}
        aria-label={label}
        className={`relative flex items-center gap-3 h-10 px-2.5 rounded-lg text-sm nav-item ${active ? "active" : ""} transition-all duration-150 ${
          active
            ? "bg-sidebar-accent text-sidebar-accent-foreground border border-white/10 shadow-[inset_0_1px_0_oklch(1_0_0/10%)]"
            : "text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-white/[0.06] border border-transparent hover:translate-x-0.5"
        }`}
      >
        <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-sidebar-primary" : ""}`} />
        <span className="flex-1 truncate">{label}</span>
        {badge ? (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-sidebar-primary text-[10px] font-semibold text-sidebar-primary-foreground grid place-items-center">
            {badge}
          </span>
        ) : null}
      </Link>
    );
  }
  return (
    <div className="group/nav relative">
      <Link
        to={to}
        aria-label={label}
        className={`relative grid h-11 w-11 place-items-center rounded-lg transition-colors ${
          active
            ? "bg-sidebar-accent text-sidebar-accent-foreground border border-white/10"
            : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-white/[0.06] border border-transparent"
        }`}
      >
        <Icon className={`h-[18px] w-[18px] ${active ? "text-sidebar-primary" : ""}`} />
        {badge ? (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-sidebar-primary text-[9px] font-semibold text-sidebar-primary-foreground grid place-items-center">
            {badge}
          </span>
        ) : null}
        {active && (
          <span className="absolute left-0 -ml-2 top-1/2 -translate-y-1/2 h-6 w-0.5 rounded-r bg-sidebar-primary" />
        )}
      </Link>
      <span className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs font-medium text-foreground shadow-lg opacity-0 translate-x-[-4px] transition-all group-hover/nav:opacity-100 group-hover/nav:translate-x-0 z-50">
        {label}
      </span>
    </div>
  );
}

function SidebarButton({
  label,
  Icon,
  onClick,
  expanded,
  disabled,
  disabledReason,
}: {
  label: string;
  Icon: typeof LayoutDashboard;
  onClick: () => void;
  expanded: boolean;
  disabled?: boolean;
  disabledReason?: string;
}) {
  if (expanded) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className="flex items-center gap-3 min-h-10 px-2.5 py-1.5 rounded-lg transition-colors text-sm text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-white/[0.06] border border-transparent disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {/* Wraps rather than truncates. This is the rail's one action, and
            "Invite Workspace Members" needs 192px where the rail leaves 166 —
            truncating it to "Invite Workspace Me…" loses the only word that
            says who is being invited. The nav links above are all short
            enough to stay on one line regardless. */}
        <span className="flex-1 text-left whitespace-normal leading-[1.2]">{label}</span>
      </button>
    );
  }
  return (
    <div className="group/nav relative">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className="relative grid h-11 w-11 place-items-center rounded-lg transition-colors text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-white/[0.06] border border-transparent disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <Icon className="h-[18px] w-[18px]" />
      </button>
      <span className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs font-medium text-foreground shadow-lg opacity-0 translate-x-[-4px] transition-all group-hover/nav:opacity-100 group-hover/nav:translate-x-0 z-50">
        {label}
      </span>
    </div>
  );
}

export function SectionCard({
  title,
  description,
  action,
  className = "",
  children,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-xl border border-border bg-card/60 glass ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-border">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-medium">{title}</h3>}
            {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

import { ChannelIcon } from "./channel-badge";

export function ChannelDot({ channel }: { channel: "whatsapp" }) {
  void channel;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <ChannelIcon channel="whatsapp" className="h-4 w-4" />
      WhatsApp
    </span>
  );
}

import { sessionStore, useCurrentUser, roleCan, type Capability } from "./session-store";
import { reviewCount, useComplaintsStore } from "./complaints-store";
import { LITE_MODE } from "@/lib/feature-flags";
import {
  usePreviewedCondition,
  usePermission,
  permissionPreview,
} from "@/components/scl/permission-preview";
import type { LabelColor, ContactLabel } from "./mock-data";
import { X } from "lucide-react";

export const labelColorClass: Record<LabelColor, string> = {
  indigo: "bg-indigo-500/10 text-indigo-700 border-indigo-500/30",
  pink: "bg-pink-500/10 text-pink-700 border-pink-500/30",
  emerald: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-800 border-amber-500/30",
  sky: "bg-sky-500/10 text-sky-700 border-sky-500/30",
  violet: "bg-violet-500/10 text-violet-700 border-violet-500/30",
  slate: "bg-slate-500/10 text-slate-700 border-slate-500/30",
};

/** Status pills — solid fill, white text. The Templates list and the Broadcast
 * list were already moved to this treatment when the pale tinted version
 * turned out to be unreadable on the light surface; this map exists so the
 * next status chip can't drift back to the pale one. Label chips keep their
 * soft tint on purpose, so a status reads louder than the labels beside it. */
export const statusTone = {
  neutral: "border-slate-600 bg-slate-500 text-white",
  positive: "border-emerald-700 bg-emerald-600 text-white",
  info: "border-sky-700 bg-sky-600 text-white",
  accent: "border-violet-700 bg-violet-600 text-white",
  warning: "border-amber-700 bg-amber-600 text-white",
  danger: "border-red-700 bg-red-600 text-white",
} as const;

export function StatusPill({
  tone,
  children,
}: {
  tone: keyof typeof statusTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`badge-animate inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${statusTone[tone]}`}
    >
      {children}
    </span>
  );
}

export const labelColorDot: Record<LabelColor, string> = {
  indigo: "bg-indigo-400",
  pink: "bg-pink-400",
  emerald: "bg-emerald-400",
  amber: "bg-amber-400",
  sky: "bg-sky-400",
  violet: "bg-violet-400",
  slate: "bg-slate-400",
};

/**
 * The chip and dot classes for a label's colour, whatever it turns out to be.
 *
 * Read straight off the map, a colour the palette does not know returns
 * undefined, and the chip loses its background, its text colour and its dot
 * in one go. A pale label then renders as white text on a white card: the
 * chip is still there, still removable, and completely invisible. That is
 * worse than a wrong colour, because nothing tells the reader a label is
 * even there.
 *
 * Slate is the fallback because it is the palette's own neutral, so an
 * unrecognised colour reads as a label with no colour set rather than as a
 * label that belongs to some other category.
 *
 * `color` is typed loosely on purpose: the union only constrains what this
 * app writes, and a label can also arrive from storage or an import written
 * by a build that allowed colours this one has never heard of.
 */
const FALLBACK_LABEL_COLOR: LabelColor = "slate";

export function labelChipClass(color: LabelColor | string): string {
  return labelColorClass[color as LabelColor] ?? labelColorClass[FALLBACK_LABEL_COLOR];
}

export function labelDotClass(color: LabelColor | string): string {
  return labelColorDot[color as LabelColor] ?? labelColorDot[FALLBACK_LABEL_COLOR];
}

/** The count that rides along in a tab label — a soft primary disc with the
 * number in the brand red. Shared so the promo and referral tab strips can't
 * drift into two different-looking badges. */
export function TabCount({ value }: { value: number }) {
  return (
    <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-primary/15 px-1.5 text-[10.5px] font-semibold text-primary tabular-nums">
      {value}
    </span>
  );
}

export function LabelChip({ label, onRemove }: { label: ContactLabel; onRemove?: () => void }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] font-medium ${labelChipClass(label.color)}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${labelDotClass(label.color)}`} />
      {label.name}
      {onRemove && (
        <button
          onClick={onRemove}
          className="ml-0.5 -mr-1 grid h-3.5 w-3.5 place-items-center rounded hover:bg-white/10 transition-colors duration-150"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      )}
    </span>
  );
}

export function ListChip({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-foreground/80">
      <span className="h-1.5 w-1.5 rounded-sm bg-primary/70" />
      {name}
      {onRemove && (
        <button
          onClick={onRemove}
          className="ml-0.5 -mr-1 grid h-3.5 w-3.5 place-items-center rounded hover:bg-white/10 transition-colors duration-150"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      )}
    </span>
  );
}
