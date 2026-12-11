import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { fmtDateEN, fmtNum } from "@/lib/fmt";
import { SidebarPager } from "@/components/scl/sidebar-pager";
import {
  AppShell,
  SectionCard,
  ChannelDot,
  LabelChip,
  ListChip,
  labelChipClass,
  labelDotClass,
} from "@/components/scl/app-shell";
import { ChannelIcon } from "@/components/scl/channel-badge";
import { maskPhone, useCan, useCurrentUser } from "@/components/scl/session-store";
import {
  type Contact,
  type Channel,
  type ContactLabel,
  type ContactList,
  type LabelColor,
  type LifecycleStage,
} from "@/components/scl/mock-data";
import {
  contactsStore,
  useContactsStore,
  PROPERTY_TYPE_LABELS,
  DEFAULT_PROPERTIES,
  type ContactProperty,
  type LifecycleStageDef,
  LIFECYCLE_COLORS,
  getStageStyle,
} from "@/components/scl/contacts-store";
import { useBaStore, type BA } from "@/components/scl/ba-store";
import { useSkuStore } from "@/components/scl/sku-store";
import { useTransactionsStore } from "@/components/scl/transactions-store";
import {
  cityOf,
  isNewMember,
  memberAgeLabel,
  provinceOf,
  NEW_MEMBER_DAYS,
  storesOf,
} from "@/components/scl/contact-profile";
import { toast } from "sonner";
import {
  Search,
  Plus,
  MoreHorizontal,
  Users,
  UserCircle2,
  Inbox as InboxIcon,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
  X,
  Tag as TagIcon,
  ListPlus,
  Check,
  RotateCcw,
  GripVertical,
  LayoutGrid,
  Rows3,
  Info,
  Phone,
  Mail,
  Hash,
  Eye,
  EyeOff,
  Copy,
} from "lucide-react";
import { SclSelect } from "@/components/scl/scl-select";
import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/scl/confirm-dialog";
import { usePermission, usePreviewGate } from "@/components/scl/permission-preview";
import { Toggle } from "@/components/scl/toggle";

/**
 * How the list is ordered.
 *
 * Newest first by default. The reason is the New Member mark: someone in
 * their first week is the row a person opening this page most often wants,
 * and under the seed's own order they sat at the bottom of the last page,
 * where nobody would meet them. Ordering by join date puts this week's
 * customers where they are useful and makes the mark worth having.
 */
const SORT_OPTIONS = [
  { value: "newest", label: "Newest Members" },
  { value: "oldest", label: "Longest Members" },
  { value: "name", label: "Name A to Z" },
  { value: "name-desc", label: "Name Z to A" },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]["value"];

/** Join date as a number, with "never recorded" sorted to the end whichever
 *  way the list runs rather than pretending to be the oldest member. */
function joinedTime(c: Contact): number | null {
  if (!c.joinedAt) return null;
  const t = new Date(c.joinedAt).getTime();
  return Number.isNaN(t) ? null : t;
}

function sortContacts(list: Contact[], key: SortKey): Contact[] {
  const out = list.slice();
  if (key === "name" || key === "name-desc") {
    out.sort((a, b) => a.name.localeCompare(b.name));
    if (key === "name-desc") out.reverse();
    return out;
  }
  out.sort((a, b) => {
    const at = joinedTime(a);
    const bt = joinedTime(b);
    if (at === null && bt === null) return a.name.localeCompare(b.name);
    if (at === null) return 1;
    if (bt === null) return -1;
    if (at === bt) return a.name.localeCompare(b.name);
    return key === "newest" ? bt - at : at - bt;
  });
  return out;
}

export const Route = createFileRoute("/contacts")({
  head: () => ({ meta: [{ title: "Contacts · SCL" }] }),
  // ?view=ba opens the BA Contacts view, so a link can land on it.
  validateSearch: (search: Record<string, unknown>): { audience?: string; view?: string } => ({
    ...(typeof search.audience === "string" ? { audience: search.audience } : {}),
    ...(typeof search.view === "string" ? { view: search.view } : {}),
  }),
  component: ContactsPage,
});

const COLORS: LabelColor[] = ["indigo", "pink", "emerald", "amber", "sky", "violet", "slate"];

function ContactsPage() {
  usePreviewGate("contacts");
  // Without the Beauty Advisors module there is no BA view and no BA in the
  // list at all — Contacts reads as customers only.
  const baGate = usePermission("ba", useCan("ba.view"));
  const baSeen = baGate.allowed;
  const createGate = usePermission("contacts-create");
  const deleteGate = usePermission("contacts-delete");
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isChildRoute = pathname !== "/contacts";

  const { contacts, labels, lists, properties } = useContactsStore();
  const lifecycleStages = useContactsStore().lifecycleStages;
  const { brands } = useSkuStore();
  const { transactions } = useTransactionsStore();
  const setContacts = contactsStore.setContacts;
  const setLabels = contactsStore.setLabels;
  const setLists = contactsStore.setLists;
  const setProperties = contactsStore.setProperties;
  const navigate = useNavigate();
  const [showFilterProps, setShowFilterProps] = useState(false);
  /** A brand's contacts are the BAs who sell it and the customers who buy it
   *  — two different questions, so the brand view can be narrowed to either. */
  // A brand view always answers for one audience. "All" mixed the two into a
  // single list whose columns measured differently each way, and the left
  // rail already carries the unsplit counts.
  const [brandAudience, setBrandAudience] = useState<"customer" | "ba">("customer");
  const [audienceModalId, setAudienceModalId] = useState<string | null>(null);
  const [audienceSearch, setAudienceSearch] = useState("");
  const [audiencePage, setAudiencePage] = useState(1);
  const safeAudiencePage = clampPage(audiencePage, lists.length);
  const [infoContact, setInfoContact] = useState<Contact | null>(null);
  const { audience: audienceParam, view: viewParam } = Route.useSearch();
  const [activeView, setActiveView] = useState<string>(() => viewParam ?? audienceParam ?? "all"); // "all" | "mine" | listId | brand:id
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [showNewList, setShowNewList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // These hooks must run on every render of this component — including when
  // isChildRoute is true and we're about to bail out to <Outlet /> below.
  // Conditionally skipping them (e.g. by placing them after an early return)
  // violates the Rules of Hooks: this same component instance re-renders with
  // a different hook count as the user navigates between /contacts and its
  // child routes, which React detects as "Rendered fewer hooks than expected."
  const visibleContacts = useMemo(() => {
    let base: Contact[];
    const live = contacts.filter((c) => !c.deleted && (baSeen || !c.labelIds.includes("lb-ba")));
    if (activeView === "all") base = live;
    else if (activeView === "mine") base = live.filter((c) => !c.labelIds.includes("lb-ba"));
    else if (activeView === "ba") base = live.filter((c) => c.labelIds.includes("lb-ba"));
    else if (activeView.startsWith("brand:")) {
      // brand view: BAs and customers of this brand, narrowed by the toggle
      const brandId = activeView.slice(6);
      base = live.filter((c) => (c.brandIds ?? []).includes(brandId));
      base =
        brandAudience === "ba"
          ? base.filter((c) => c.labelIds.includes("lb-ba"))
          : base.filter((c) => !c.labelIds.includes("lb-ba"));
    } else base = live.filter((c) => c.listIds.includes(activeView));
    if (query.trim()) {
      const q = query.toLowerCase();
      base = base.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.instagram ?? "").toLowerCase().includes(q),
      );
    }
    return sortContacts(base, sortKey);
  }, [contacts, activeView, query, baSeen, brandAudience, sortKey]);

  useEffect(() => {
    if (!baSeen && activeView === "ba") setActiveView("all");
  }, [baSeen, activeView]);

  const totalPages = Math.max(1, Math.ceil(visibleContacts.length / perPage));
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [totalPages, page]);
  useEffect(() => {
    setPage(1);
  }, [activeView, query, perPage, brandAudience, sortKey]);

  if (isChildRoute) return <Outlet />;
  const pageStart = (page - 1) * perPage;
  const pageContacts = visibleContacts.slice(pageStart, pageStart + perPage);

  const allSelected = selected.length > 0 && pageContacts.every((c) => selected.includes(c.id));
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const selectedContacts = contacts.filter((c) => selected.includes(c.id));
  const selectedHaveAnyList = selectedContacts.some((c) => c.listIds.length > 0);

  const labelById = (id: string) => labels.find((l) => l.id === id);
  const listById = (id: string) => lists.find((l) => l.id === id);
  const activeList =
    activeView !== "all" && activeView !== "mine" ? (listById(activeView) ?? null) : null;
  const liveContacts = contacts.filter(
    (c) => !c.deleted && (baSeen || !c.labelIds.includes("lb-ba")),
  );
  const myCount = liveContacts.filter((c) => !c.labelIds.includes("lb-ba")).length;
  const baCount = liveContacts.filter((c) => c.labelIds.includes("lb-ba")).length;

  const updateContact = (id: string, patch: Partial<Contact>) =>
    setContacts((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const moveToStage = (contactId: string, stage: LifecycleStage) =>
    setContacts((cs) =>
      cs.map((c) =>
        c.id === contactId && c.lifecycleStage !== stage
          ? { ...c, lifecycleStage: stage, stageEnteredAt: new Date().toISOString() }
          : c,
      ),
    );

  const bulkAddLabel = (lid: string) =>
    setContacts((cs) =>
      cs.map((c) =>
        selected.includes(c.id) && !c.labelIds.includes(lid)
          ? { ...c, labelIds: [...c.labelIds, lid] }
          : c,
      ),
    );
  const bulkRemoveLabel = (lid: string) =>
    setContacts((cs) =>
      cs.map((c) =>
        selected.includes(c.id) ? { ...c, labelIds: c.labelIds.filter((x) => x !== lid) } : c,
      ),
    );
  const bulkAddList = (lsId: string) =>
    setContacts((cs) =>
      cs.map((c) =>
        selected.includes(c.id) && !c.listIds.includes(lsId)
          ? { ...c, listIds: [...c.listIds, lsId] }
          : c,
      ),
    );
  const bulkRemoveList = (lsId: string) =>
    setContacts((cs) =>
      cs.map((c) =>
        selected.includes(c.id) ? { ...c, listIds: c.listIds.filter((x) => x !== lsId) } : c,
      ),
    );
  // Same point as on a single record: deleting a BA contact needs no detour
  // through User Management, and their LMS account is untouched.
  const selectedBaCount = selectedContacts.filter((c) => c.labelIds.includes("lb-ba")).length;
  const bulkDelete = () => {
    const count = selected.length;
    contactsStore.softDeleteContacts(selected);
    setSelected([]);
    toast.success(`Moved ${count} contact${count === 1 ? "" : "s"} to Recently Deleted`);
  };

  const createList = () => {
    const name = newListName.trim();
    if (!name) {
      toast.error("List name is required");
      return;
    }
    const id = `ls-${Date.now()}`;
    setLists((l) => [...l, { id, name }]);
    setNewListName("");
    setShowNewList(false);
    toast.success(`List “${name}” created`);
  };

  const renameList = (id: string, name: string) => {
    setLists((l) => l.map((x) => (x.id === id ? { ...x, name } : x)));
    toast.success("List renamed");
  };

  const deleteList = (id: string) => {
    const removed = lists.find((x) => x.id === id);
    setLists((l) => l.filter((x) => x.id !== id));
    setContacts((cs) => cs.map((c) => ({ ...c, listIds: c.listIds.filter((x) => x !== id) })));
    if (activeView === id) setActiveView("all");
    if (removed) toast.success(`List “${removed.name}” deleted`);
  };

  const createLabel = (name: string, color: LabelColor) => {
    const id = `lb-${Date.now()}`;
    setLabels((l) => [...l, { id, name, color }]);
    toast.success(`Label “${name}” created`);
    return id;
  };
  const updateLabel = (id: string, patch: Partial<ContactLabel>) => {
    setLabels((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    toast.success("Label updated");
  };
  const deleteLabel = (id: string) => {
    const removed = labels.find((x) => x.id === id);
    setLabels((l) => l.filter((x) => x.id !== id));
    setContacts((cs) => cs.map((c) => ({ ...c, labelIds: c.labelIds.filter((x) => x !== id) })));
    if (removed) toast.success(`Label “${removed.name}” deleted`);
  };

  return (
    <AppShell
      title={
        activeView === "mine"
          ? "Customer Contacts"
          : activeView === "ba"
            ? "BA Contacts"
            : activeList
              ? activeList.name
              : "All Contacts"
      }
      subtitle={
        activeList
          ? `${visibleContacts.length} contacts in this audience`
          : activeView === "mine"
            ? `${visibleContacts.length} contacts assigned to you`
            : activeView === "ba"
              ? `${visibleContacts.length} Beauty Advisors`
              : `${liveContacts.length} contacts · ${lists.length} audiences`
      }
      noPadding
    >
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] lg:h-[calc(100vh-64px)] min-h-0">
        {/* Left sidebar: All Contacts + Lists. Below lg it stacks on top of the
            table rather than hiding — audiences and brands are only reachable
            from here, so a phone still needs them. */}
        <aside className="border-b lg:border-b-0 lg:border-r border-border bg-background scl-grid-bg overflow-y-auto pb-[60px] max-h-[40vh] lg:max-h-none">
          <div className="p-3 space-y-1">
            <button
              onClick={() => {
                setActiveView("all");
                setSelected([]);
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs transition ${
                activeView === "all"
                  ? "bg-primary/15 text-foreground"
                  : "text-muted-foreground hover:bg-gray-50 hover:text-foreground"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Users className="h-3.5 w-3.5" /> All Contacts
              </span>
              <span className="text-[10px] text-muted-foreground">{liveContacts.length}</span>
            </button>
            <button
              onClick={() => {
                setActiveView("mine");
                setSelected([]);
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs transition ${
                activeView === "mine"
                  ? "bg-primary/15 text-foreground"
                  : "text-muted-foreground hover:bg-gray-50 hover:text-foreground"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <UserCircle2 className="h-3.5 w-3.5" /> Customer Contacts
              </span>
              <span className="text-[10px] text-muted-foreground">{myCount}</span>
            </button>
            {baSeen && (
              <button
                onClick={() => {
                  setActiveView("ba");
                  setSelected([]);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs transition ${
                  activeView === "ba"
                    ? "bg-primary/15 text-foreground"
                    : "text-muted-foreground hover:bg-gray-50 hover:text-foreground"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <UserCircle2 className="h-3.5 w-3.5" /> BA Contacts
                </span>
                <span className="text-[10px] text-muted-foreground">{baCount}</span>
              </button>
            )}
          </div>

          <BrandsNav
            activeView={activeView}
            setActiveView={setActiveView}
            setSelected={setSelected}
          />

          {/* Audience section */}
          <div className="pt-3 border-t border-border mt-3 px-0">
            <div className="flex items-center justify-between px-3 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Audience
              </span>
              {/* A bare grey glyph on a grey heading did not read as a
                  control at all, so it says what it does and carries a border
                  to sit on. */}
              <button
                onClick={() => navigate({ to: "/contacts/audience/new" })}
                aria-label="Create a new audience"
                title="Create a new audience"
                className="tap inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20 hover:border-primary/50 transition-colors duration-150"
              >
                <Plus className="h-3 w-3" />
                New
              </button>
            </div>
            <div key={safeAudiencePage} className="stagger">
              {lists
                .slice(
                  (safeAudiencePage - 1) * SIDEBAR_PAGE_SIZE,
                  safeAudiencePage * SIDEBAR_PAGE_SIZE,
                )
                .map((l) => (
                  <button
                    key={l.id}
                    onClick={() => {
                      setActiveView(l.id);
                      setSelected([]);
                    }}
                    onDoubleClick={() => setAudienceModalId(l.id)}
                    className={`press w-full text-left px-3 py-1.5 text-[12px] rounded hover:bg-gray-50 flex items-center gap-2 transition-colors ${activeView === l.id ? "text-foreground bg-primary/10" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <Users className="h-3 w-3 shrink-0" />
                    <span className="truncate flex-1">{l.name}</span>
                    <span
                      className="text-[10px] text-muted-foreground/60 hover:text-primary cursor-pointer transition-colors duration-150"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAudienceModalId(l.id);
                        setAudienceSearch("");
                      }}
                      title="Manage contacts"
                    >
                      {contacts.filter((c) => c.listIds.includes(l.id)).length}
                    </span>
                  </button>
                ))}
            </div>
            <SidebarPager
              page={safeAudiencePage}
              total={lists.length}
              pageSize={SIDEBAR_PAGE_SIZE}
              onChange={setAudiencePage}
            />
          </div>
        </aside>

        {/* Main content */}
        <div className="flex flex-col min-h-0 overflow-hidden">
          <div className="p-5 pb-3 flex flex-wrap items-center gap-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search contacts…"
                className="h-9 w-56 rounded-md border border-border bg-card/60 pl-8 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              {/* Named rather than an unlabelled arrow: a table that quietly
                  reorders itself is harder to trust than one that says how it
                  is ordered, and the order is the answer to "who joined this
                  week?". */}
              <SclSelect
                value={sortKey}
                options={SORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                onChange={(v) => setSortKey(v as SortKey)}
                ariaLabel="Order the list by when they joined"
                width={176}
                className="w-44"
              />
              {activeView.startsWith("brand:") && (
                <div className="inline-flex h-9 items-center rounded-md border border-border bg-card/60 p-0.5">
                  {(
                    [
                      { id: "customer", label: "Customers" },
                      { id: "ba", label: "BA" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBrandAudience(opt.id)}
                      aria-pressed={brandAudience === opt.id}
                      className={`inline-flex h-8 min-w-[94px] items-center justify-center rounded px-3 text-[13px] transition-colors duration-150 active:scale-[0.98] ${
                        brandAudience === opt.id
                          ? "bg-primary/15 text-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground hover:bg-card"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
              <button
                onClick={() => navigate({ to: "/contacts/new" })}
                disabled={!createGate.allowed}
                title={createGate.reason || undefined}
                className="press icon-pop inline-flex items-center gap-1.5 rounded-md bg-primary px-4 h-9 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150"
              >
                <Plus className="h-3.5 w-3.5" /> New Contact
              </button>
            </div>
          </div>

          {selected.length > 0 && (
            <div className="px-5 py-2.5 border-b border-border bg-primary/5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-muted-foreground">{selected.length} selected</span>
              <PickerPopover
                label="Add to Audience"
                icon={<ListPlus className="h-3 w-3" />}
                items={lists.map((l) => ({ id: l.id, name: l.name }))}
                onPick={(id) => bulkAddList(id)}
              />
              {selectedHaveAnyList && (
                <PickerPopover
                  label="Remove from Audience"
                  icon={<X className="h-3 w-3" />}
                  items={lists
                    .filter((l) => selectedContacts.some((c) => c.listIds.includes(l.id)))
                    .map((l) => ({ id: l.id, name: l.name }))}
                  onPick={(id) => bulkRemoveList(id)}
                />
              )}
              <PickerPopover
                label="Add Label"
                icon={<TagIcon className="h-3 w-3" />}
                items={labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))}
                onPick={(id) => bulkAddLabel(id)}
              />
              <PickerPopover
                label="Remove Label"
                icon={<X className="h-3 w-3" />}
                items={labels
                  .filter((l) => selectedContacts.some((c) => c.labelIds.includes(l.id)))
                  .map((l) => ({ id: l.id, name: l.name, color: l.color }))}
                onPick={(id) => bulkRemoveLabel(id)}
              />
              {/* Ruled off from the four actions beside it: those change what a
                  contact belongs to, this one removes the contact. */}
              <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />
              <button
                onClick={() => setBulkDeleteOpen(true)}
                disabled={!deleteGate.allowed}
                title={deleteGate.reason || undefined}
                className="inline-flex items-center gap-1 rounded-md border border-destructive/40 text-destructive px-2.5 py-1.5 text-xs hover:bg-destructive/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150"
              >
                <Trash2 className="h-3 w-3" /> Delete Contacts
              </button>
              <button
                onClick={() => setSelected([])}
                className="ml-auto text-xs text-muted-foreground hover:text-foreground transition-colors duration-150"
              >
                Clear
              </button>
            </div>
          )}

          <div className="flex-1 min-h-0 p-5">
            {viewMode === "kanban" ? (
              <KanbanBoard
                contacts={visibleContacts}
                stages={lifecycleStages}
                onMove={moveToStage}
                onOpen={(id) => navigate({ to: "/contacts/$contactId", params: { contactId: id } })}
              />
            ) : (
              <SectionCard className="h-full flex flex-col">
                <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto pb-[60px] [overscroll-behavior-x:contain] [overscroll-behavior-y:contain] scroll-smooth scl-scroll">
                  <ContactsTable
                    contacts={pageContacts}
                    view={activeView}
                    selected={selected}
                    allSelected={allSelected}
                    onSelectAll={() =>
                      setSelected(allSelected ? [] : pageContacts.map((c) => c.id))
                    }
                    onToggle={toggle}
                    onOpen={(id) =>
                      navigate({ to: "/contacts/$contactId", params: { contactId: id } })
                    }
                    properties={properties}
                  />
                </div>
                <TablePagination
                  total={visibleContacts.length}
                  page={page}
                  perPage={perPage}
                  totalPages={totalPages}
                  onPageChange={setPage}
                  onPerPageChange={setPerPage}
                />
              </SectionCard>
            )}
          </div>
        </div>
      </div>

      {showFilterProps && (
        <FilterPropertiesModal
          properties={properties}
          onClose={() => setShowFilterProps(false)}
          onChange={(next) => {
            setProperties(next);
            toast.success("Property updated");
          }}
        />
      )}
      {audienceModalId &&
        (() => {
          const aud = lists.find((l) => l.id === audienceModalId);
          if (!aud) return null;
          const q = audienceSearch.toLowerCase();
          const nonBA = contacts.filter(
            (c) =>
              !c.labelIds.includes("lb-ba") &&
              (!q || c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)),
          );
          const inAudCount = contacts.filter((c) => c.listIds.includes(audienceModalId)).length;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center">
              <div
                className="absolute inset-0 bg-black/50 modal-backdrop"
                onClick={() => {
                  setAudienceModalId(null);
                  setInfoContact(null);
                }}
              />
              <div className="relative w-full max-w-md rounded-xl border border-border bg-card shadow-2xl p-5 space-y-4 modal-content">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold">{aud.name}</h2>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Select contacts to include in this audience
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setAudienceModalId(null);
                      setInfoContact(null);
                    }}
                    className="tap h-7 w-7 grid place-items-center rounded hover:bg-muted text-muted-foreground transition-colors duration-150"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {/* Search */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                    <input
                      value={audienceSearch}
                      onChange={(e) => setAudienceSearch(e.target.value)}
                      placeholder="Search by name or phone..."
                      className="w-full h-8 rounded-md border border-border bg-background pl-8 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
                    />
                  </div>
                  <div className="w-px h-6 bg-border shrink-0" />
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        to: "/contacts/audience/add/$audienceId",
                        params: { audienceId: audienceModalId },
                      })
                    }
                    className="shrink-0 inline-flex items-center gap-1 h-8 px-3 rounded-md border border-primary/30 bg-primary/10 text-[11px] font-medium text-primary hover:bg-primary/15 transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3" /> Add More
                  </button>
                </div>
                {/* Contact list */}
                <div className="max-h-64 overflow-y-auto space-y-0.5 border border-border rounded-lg bg-background">
                  {nonBA.length === 0 && (
                    <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                      No contacts found
                    </div>
                  )}
                  {nonBA.map((c) => {
                    const inList = c.listIds.includes(audienceModalId);
                    return (
                      <div
                        key={c.id}
                        className={`flex items-center gap-2.5 px-2.5 py-2 transition-colors ${inList ? "bg-primary/8" : ""}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setContacts((cs) =>
                              cs.map((x) =>
                                x.id === c.id
                                  ? {
                                      ...x,
                                      listIds: inList
                                        ? x.listIds.filter((id) => id !== audienceModalId)
                                        : [...x.listIds, audienceModalId],
                                    }
                                  : x,
                              ),
                            )
                          }
                          className={`flex items-center gap-2.5 flex-1 min-w-0 text-left text-[12px] ${inList ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                        >
                          <span
                            className={`h-7 w-7 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0 border ${inList ? "bg-primary/20 border-primary/40 text-primary" : "bg-muted border-border"}`}
                          >
                            {c.avatar}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-medium truncate">{c.name}</div>
                            <div className="text-[10px] text-muted-foreground truncate">
                              {c.phone}
                            </div>
                          </div>
                          {inList && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInfoContact(infoContact?.id === c.id ? null : c)}
                          className={`tap h-6 w-6 grid place-items-center rounded shrink-0 transition-colors ${infoContact?.id === c.id ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
                          title="Contact info"
                        >
                          <Info className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                {/* Inline contact info panel */}
                {infoContact && (
                  <div className="rounded-lg border border-border bg-background p-3 space-y-2 text-[12px]">
                    <div className="flex items-center gap-2 font-semibold">
                      <span className="h-7 w-7 rounded-full bg-muted border border-border flex items-center justify-center text-[10px] font-semibold">
                        {infoContact.avatar}
                      </span>
                      {infoContact.name}
                      {infoContact.lifecycleStage && (
                        <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                          {infoContact.lifecycleStage}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Phone className="h-3 w-3 shrink-0" />
                        {infoContact.phone}
                      </div>
                      {infoContact.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="h-3 w-3 shrink-0" />
                          {infoContact.email}
                        </div>
                      )}
                      {infoContact.labelIds.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {infoContact.labelIds.map((lid) => {
                            const lbl = labels.find((l) => l.id === lid);
                            return lbl ? (
                              <span
                                key={lid}
                                className={`text-[12px] px-1.5 py-0.5 rounded-full border ${labelChipClass(lbl.color)}`}
                              >
                                {lbl.name}
                              </span>
                            ) : null;
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    {inAudCount} contact{inAudCount !== 1 ? "s" : ""} in this audience
                  </span>
                  <button
                    onClick={() => {
                      setAudienceModalId(null);
                      setInfoContact(null);
                    }}
                    className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-[14px] font-medium hover:bg-primary/90 transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`Delete ${selected.length} contact${selected.length === 1 ? "" : "s"}?`}
        description={
          selectedBaCount > 0
            ? `They'll move to Recently Deleted in Settings → Data Management, where you can restore them. ${
                selectedBaCount === 1
                  ? "One of them is a Beauty Advisor. Their LMS account is separate and keeps working."
                  : `${selectedBaCount} of them are Beauty Advisors. Their LMS accounts are separate and keep working.`
              }`
            : "They'll move to Recently Deleted in Settings → Data Management, where you can restore them."
        }
        confirmLabel="Delete"
        onConfirm={bulkDelete}
        onClose={() => setBulkDeleteOpen(false)}
      />
    </AppShell>
  );
}

// ── Sidebar pager — 5 per page keeps both lists short enough to scan ─────────
/** A contact's WhatsApp number, masked for everyone but a Super Admin.
 *
 *  The country code and the last two digits stay so a row can still be told
 *  apart and matched against a screenshot; the middle — the part that is
 *  enough to message someone — is covered. */

const SIDEBAR_PAGE_SIZE = 5;

/** Clamp a page so a shrinking list never strands the view on an empty page. */
function clampPage(page: number, total: number) {
  return Math.min(page, Math.max(1, Math.ceil(total / SIDEBAR_PAGE_SIZE)));
}

// ── Brands Nav ────────────────────────────────────────────────────────────
function BrandsNav({
  activeView,
  setActiveView,
  setSelected,
}: {
  activeView: string;
  setActiveView: (v: string) => void;
  setSelected: (s: string[]) => void;
}) {
  const { brands } = useSkuStore();
  const { contacts } = useContactsStore();
  const liveContacts = useMemo(() => contacts.filter((c) => !c.deleted), [contacts]);

  const countForBrand = (brandId: string) =>
    liveContacts.filter((c) => (c.brandIds ?? []).includes(brandId)).length;

  const [page, setPage] = useState(1);
  const safePage = clampPage(page, brands.length);
  const pagedBrands = brands.slice(
    (safePage - 1) * SIDEBAR_PAGE_SIZE,
    safePage * SIDEBAR_PAGE_SIZE,
  );

  return (
    <>
      <div className="px-3 pt-2 pb-1 flex items-center justify-between">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Brands</div>
      </div>
      <div key={safePage} className="px-3 space-y-0.5 stagger">
        {pagedBrands.map((brand) => {
          const count = countForBrand(brand.id);
          const active = activeView === `brand:${brand.id}`;
          return (
            <button
              key={brand.id}
              onClick={() => {
                setActiveView(`brand:${brand.id}`);
                setSelected([]);
              }}
              className={`press w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs transition-colors ${
                active
                  ? "bg-primary/15 text-foreground"
                  : "text-muted-foreground hover:bg-gray-50 hover:text-foreground"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-sm bg-primary/70 shrink-0" />
                {brand.name}
              </span>
              <span className="text-[10px] text-muted-foreground">{count}</span>
            </button>
          );
        })}
      </div>
      <div className="pb-3">
        <SidebarPager
          page={safePage}
          total={brands.length}
          pageSize={SIDEBAR_PAGE_SIZE}
          onChange={setPage}
        />
      </div>
    </>
  );
}

// ── Contact Type Chip ──────────────────────────────────────────────────────
function ContactTypeChip({ isBA }: { isBA: boolean }) {
  return isBA ? (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-violet-600 text-white border border-violet-700">
      BA
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-sky-600 text-white border border-sky-700">
      Customer
    </span>
  );
}

// ── Contacts Table (fixed columns per view) ────────────────────────────────
function ContactsTable({
  contacts,
  view,
  selected,
  allSelected,
  onSelectAll,
  onToggle,
  onOpen,
  properties,
}: {
  contacts: Contact[];
  view: string;
  selected: string[];
  allSelected: boolean;
  onSelectAll: () => void;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  properties: ContactProperty[];
}) {
  const { bas } = useBaStore();
  const { brands } = useSkuStore();
  const { transactions } = useTransactionsStore();
  const brandName = (id: string) =>
    brands.find((b) => b.id === id)?.name ?? id.replace("brand-", "").replace(/-/g, " ");
  const passwordGate = usePermission("ba-password");
  // A full WhatsApp number is the one field here that is enough to contact
  // someone off-platform. The rule is a named capability rather than a role
  // compared inline, so it shows up in the role matrix beside every other
  // thing a role can and cannot do.
  const canSeeFullPhone = useCan("contacts.phone");
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  // Filter Properties' Visible toggle governs which of these optional
  // columns render — a property missing from the list defaults to shown so
  // this never silently hides a column no one configured.
  const isVisible = (key: string) => properties.find((p) => p.key === key)?.visible !== false;

  // Last transaction per contact
  const lastTxByContact = useMemo(() => {
    const map = new Map<string, { date: string; invoice: string }>();
    for (const t of transactions) {
      if (!t.customerId) continue;
      const existing = map.get(t.customerId);
      if (!existing || new Date(t.date) > new Date(existing.date)) {
        map.set(t.customerId, { date: t.date, invoice: t.invoice });
      }
    }
    return map;
  }, [transactions]);

  const thCls =
    "sticky top-0 z-10 px-4 py-3 text-left font-medium whitespace-nowrap bg-card border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground shadow-[0_1px_0_0_oklch(1_0_0_/_6%)]";
  const tdCls = "px-4 py-3 whitespace-nowrap align-middle text-xs overflow-hidden text-ellipsis";

  const isBA = (c: Contact) => c.labelIds.includes("lb-ba");
  const getBA = (c: Contact) =>
    bas.find((b) => b.waNumber.replace(/\s/g, "") === c.phone.replace(/\s/g, ""));

  // Column layout per view, filtered further by Filter Properties' Visible toggle
  const isBaView = view === "ba";
  const isMineView = view === "mine";
  const isAllOrBrand = view === "all" || view.startsWith("brand:");
  const showGender = (isAllOrBrand || isMineView) && isVisible("gender");
  const showPointBalance = isMineView && isVisible("point_balance");
  const showLastTransaction = isMineView && isVisible("last_transaction");
  // The four profile columns the 07/12/2026 UAT asked for. Customers only:
  // a BA has no boutique of their own, no delivery address and no tenure
  // as a member.
  const showStore = isMineView && isVisible("store");
  const showCity = isMineView && isVisible("city");
  const showProvince = isMineView && isVisible("province");
  const showMemberAge = isMineView && isVisible("member_age");
  const showBaBrand = isBaView && isVisible("brand");
  const showBaGender = isBaView && isVisible("gender");
  const showBaPosition = isBaView && isVisible("position");
  const showBaPassword = isBaView && isVisible("password");

  /**
   * The columns in render order, each with the width it keeps.
   *
   * An auto-layout table measures its own content, so switching the audience
   * toggle re-measured every column and the whole grid shifted sideways under
   * the pointer — the same fields landing in different places depending on who
   * was listed. Fixed widths cost nothing here (the fields are a name, a
   * gender, a phone number and a chip, all of known size) and the table stops
   * moving.
   */
  const columns: { key: string; width: string }[] = [
    { key: "select", width: "48px" },
    { key: "created", width: "140px" },
    { key: "name", width: "280px" },
    ...(showGender ? [{ key: "gender", width: "120px" }] : []),
    { key: "phone", width: "200px" },
    { key: "type", width: "150px" },
    ...(showPointBalance ? [{ key: "point_balance", width: "150px" }] : []),
    ...(showLastTransaction ? [{ key: "last_transaction", width: "220px" }] : []),
    ...(showStore ? [{ key: "store", width: "170px" }] : []),
    ...(showCity ? [{ key: "city", width: "130px" }] : []),
    ...(showProvince ? [{ key: "province", width: "150px" }] : []),
    ...(showMemberAge ? [{ key: "member_age", width: "210px" }] : []),
    ...(showBaBrand ? [{ key: "ba_brand", width: "220px" }] : []),
    ...(showBaGender ? [{ key: "ba_gender", width: "120px" }] : []),
    ...(showBaPosition ? [{ key: "position", width: "170px" }] : []),
    ...(showBaPassword ? [{ key: "password", width: "170px" }] : []),
  ];
  // colSpan for the empty state
  const colSpan = columns.length;

  function toggleReveal(ba: BA | undefined) {
    if (!ba || !passwordGate.allowed) return;
    setRevealed((s) => {
      const n = new Set(s);
      if (n.has(ba.id)) n.delete(ba.id);
      else n.add(ba.id);
      return n;
    });
  }

  return (
    <>
      <table className="min-w-full table-fixed text-sm">
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className={`${thCls} w-10`}>
              <input
                type="checkbox"
                className="accent-[oklch(0.62_0.17_40)]"
                checked={allSelected}
                onChange={onSelectAll}
              />
            </th>
            {/* "Date Created", not "Created Date": the noun is the date and
                "created" describes it, which is the order English puts them
                in. It is the day the contact record was opened, which for a
                customer is the day they first messaged ARMA. */}
            <th className={thCls}>Date Created</th>
            <th className={thCls}>Name</th>
            {showGender && <th className={thCls}>Gender</th>}
            <th className={thCls}>WA Number</th>
            <th className={thCls}>Contact Type</th>
            {showPointBalance && <th className={thCls}>Point Balance</th>}
            {showLastTransaction && <th className={thCls}>Last Transaction</th>}
            {showStore && <th className={thCls}>Store</th>}
            {showCity && <th className={thCls}>City</th>}
            {showProvince && <th className={thCls}>Province</th>}
            {showMemberAge && <th className={thCls}>Member Age</th>}
            {showBaBrand && <th className={thCls}>Brand</th>}
            {showBaGender && <th className={thCls}>Gender</th>}
            {showBaPosition && <th className={thCls}>Position</th>}
            {showBaPassword && <th className={thCls}>Password</th>}
          </tr>
        </thead>
        <tbody className="stagger divide-y divide-border">
          {contacts.map((c) => {
            const ba = getBA(c);
            return (
              <tr
                key={c.id}
                className="hover:bg-gray-50 cursor-pointer transition-colors"
                onClick={() => onOpen(c.id)}
              >
                <td className={tdCls} onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    className="accent-[oklch(0.62_0.17_40)]"
                    checked={selected.includes(c.id)}
                    onChange={() => onToggle(c.id)}
                  />
                </td>
                <td className={`${tdCls} text-muted-foreground tabular-nums whitespace-nowrap`}>
                  {c.joinedAt ? fmtDateEN(c.joinedAt) : "Not recorded"}
                </td>
                <td className={tdCls}>
                  {/* The New Member mark rides on the name, not on a column, so
                      someone in their first week is visible in the list without
                      anyone having to switch Member Age on. */}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-medium text-foreground">{c.name}</span>
                    {isNewMember(c) && (
                      <span
                        title={`Joined ${memberAgeLabel(c)}. New for their first ${NEW_MEMBER_DAYS} days.`}
                        className="inline-flex items-center rounded-full border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 text-[12px] font-medium leading-none text-emerald-700"
                      >
                        New
                      </span>
                    )}
                  </span>
                </td>
                {showGender && (
                  <td className={tdCls}>
                    {c.gender ?? ba?.gender ?? (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </td>
                )}
                <td className={`${tdCls} text-muted-foreground tabular-nums`}>
                  {canSeeFullPhone ? c.phone : maskPhone(c.phone)}
                </td>
                <td className={tdCls}>
                  <ContactTypeChip isBA={isBA(c)} />
                </td>
                {showPointBalance && (
                  <td className={`${tdCls} tabular-nums`}>
                    {c.pointBalance != null && c.pointBalance > 0 ? (
                      <span className="text-foreground font-medium">
                        {fmtNum(c.pointBalance)} pts
                      </span>
                    ) : (
                      <span className="text-muted-foreground tabular-nums">0 pts</span>
                    )}
                  </td>
                )}
                {showLastTransaction &&
                  (() => {
                    const tx = lastTxByContact.get(c.id);
                    return (
                      <td className={`${tdCls} text-[11px]`}>
                        {tx ? (
                          <div>
                            <div className="text-foreground font-medium">{tx.invoice}</div>
                            <div className="text-muted-foreground">{fmtDateEN(tx.date)}</div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">No orders yet</span>
                        )}
                      </td>
                    );
                  })()}
                {showStore && <td className={tdCls}>{storesOf(c).join(", ")}</td>}
                {(showCity || showProvince) &&
                  (() => {
                    const city = cityOf(c, transactions);
                    return (
                      <>
                        {showCity && (
                          <td className={tdCls}>
                            {city ?? <span className="text-muted-foreground">Not set</span>}
                          </td>
                        )}
                        {showProvince && (
                          <td className={tdCls}>
                            {provinceOf(city) ?? (
                              <span className="text-muted-foreground">Unknown</span>
                            )}
                          </td>
                        )}
                      </>
                    );
                  })()}
                {showMemberAge && (
                  <td className={tdCls}>
                    {memberAgeLabel(c) ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="tabular-nums">{memberAgeLabel(c)}</span>
                        {isNewMember(c) && (
                          <span
                            title={`New for their first ${NEW_MEMBER_DAYS} days.`}
                            className="inline-flex items-center rounded-full border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 text-[12px] font-medium leading-none text-emerald-700"
                          >
                            New
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Not recorded</span>
                    )}
                  </td>
                )}
                {showBaBrand && (
                  <td className={tdCls}>
                    {ba?.brandIds?.length ? (
                      ba.brandIds.map(brandName).join(", ")
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </td>
                )}
                {showBaGender && (
                  <td className={tdCls}>
                    {ba?.gender ?? <span className="text-muted-foreground">Not set</span>}
                  </td>
                )}
                {showBaPosition && (
                  <td className={tdCls}>
                    {ba?.position ?? <span className="text-muted-foreground">Not set</span>}
                  </td>
                )}
                {showBaPassword && (
                  <td className={tdCls} onClick={(e) => e.stopPropagation()}>
                    {ba ? (
                      <div className="flex items-center gap-1.5">
                        <code className="font-mono text-xs">
                          {revealed.has(ba.id) ? ba.password : "••••••••••••"}
                        </code>
                        <button
                          onClick={() => toggleReveal(ba)}
                          disabled={!passwordGate.allowed}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          title={
                            passwordGate.allowed
                              ? revealed.has(ba.id)
                                ? "Hide password"
                                : "Show password"
                              : passwordGate.reason
                          }
                        >
                          {revealed.has(ba.id) ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {revealed.has(ba.id) && (
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(ba.password);
                              toast.success("Password copied");
                            }}
                            className="text-muted-foreground hover:text-foreground transition-colors"
                            title="Copy"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Not a BA</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
          {contacts.length === 0 && (
            <tr>
              <td
                colSpan={colSpan}
                className="px-4 py-16 text-center text-xs text-muted-foreground"
              >
                <InboxIcon className="h-5 w-5 mx-auto mb-2 opacity-50" />
                <div className="font-medium text-foreground">No contacts to show</div>
                <div className="mt-1">Clear the filters, or add a contact to get started.</div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function renderPropertyCell(
  p: ContactProperty,
  c: Contact,
  labelById: (id: string) => ContactLabel | undefined,
  listById: (id: string) => ContactList | undefined,
) {
  switch (p.key) {
    case "name":
      return <span className="font-sans text-xs font-normal text-foreground">{c.name}</span>;
    case "phone":
      return (
        <span className="font-sans text-xs font-normal text-muted-foreground tabular-nums">
          {c.phone}
        </span>
      );
    case "channel":
      return <ChannelDot channel={c.channel} />;
    case "labels":
      return (() => {
        const ids = c.labelIds;
        const shown = ids.slice(0, 2);
        const extra = ids.length - shown.length;
        return (
          <div className="flex items-center gap-1 flex-nowrap">
            {shown.map((id) => {
              const l = labelById(id);
              return l ? <LabelChip key={id} label={l} /> : null;
            })}
            {extra > 0 && (
              <span className="inline-flex items-center rounded-md border border-border bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-muted-foreground">
                +{extra}
              </span>
            )}
            {ids.length === 0 && <span className="text-[11px] text-muted-foreground">None</span>}
          </div>
        );
      })();
    case "lists":
      return (() => {
        const ids = c.listIds;
        const shown = ids.slice(0, 2);
        const extra = ids.length - shown.length;
        return (
          <div className="flex items-center gap-1 flex-nowrap">
            {shown.map((id) => {
              const l = listById(id);
              return l ? <ListChip key={id} name={l.name} /> : null;
            })}
            {extra > 0 && (
              <span className="inline-flex items-center rounded-md border border-border bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-muted-foreground">
                +{extra}
              </span>
            )}
            {ids.length === 0 && <span className="text-[11px] text-muted-foreground">None</span>}
          </div>
        );
      })();
    case "lastInteraction":
      return <span className="text-xs text-muted-foreground">{c.lastInteraction}</span>;
    case "status":
      return (
        <span
          className={`inline-flex items-center gap-1.5 text-xs ${
            c.status === "Active"
              ? "text-emerald-300"
              : c.status === "Inactive"
                ? "text-muted-foreground"
                : "text-rose-300"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              c.status === "Active"
                ? "bg-emerald-400"
                : c.status === "Inactive"
                  ? "bg-muted-foreground"
                  : "bg-rose-400"
            }`}
          />
          {c.status}
        </span>
      );
    default:
      return <span className="text-[11px] text-muted-foreground">Not set</span>;
  }
}

/* Which properties show as columns, and in what order. Adding or removing a
 * property is not offered here: a property is a column in the contact
 * database, so it belongs to whoever owns that schema, not to a view filter. */
function FilterPropertiesModal({
  properties,
  onClose,
  onChange,
}: {
  properties: ContactProperty[];
  onClose: () => void;
  onChange: (next: ContactProperty[]) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  // A property someone added here is theirs, so a reset never deletes one —
  // the defaults go back to how they shipped and the rest is switched off,
  // which is one toggle away from being back.
  const custom = properties.filter((p) => !DEFAULT_PROPERTIES.some((d) => d.id === p.id));
  const isDefault =
    custom.length === 0 &&
    properties.length === DEFAULT_PROPERTIES.length &&
    properties.every((p, i) => {
      const d = DEFAULT_PROPERTIES[i];
      return p.id === d.id && p.name === d.name && p.visible === d.visible;
    });

  const resetToDefault = () => {
    onChange([
      ...DEFAULT_PROPERTIES.map((d) => ({ ...d })),
      ...custom.map((p) => ({ ...p, visible: false })),
    ]);
    setResetOpen(false);
    toast.success(
      custom.length
        ? `Properties reset. ${custom.length} custom ${custom.length === 1 ? "property" : "properties"} hidden.`
        : "Properties reset to default",
    );
  };

  const toggleVisible = (id: string) =>
    onChange(properties.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p)));

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const next = [...properties];
    const from = next.findIndex((p) => p.id === dragId);
    const to = next.findIndex((p) => p.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
    setDragId(null);
  };

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-sm modal-backdrop"
      onClick={onClose}
    >
      <div
        className="w-[720px] max-w-[95vw] rounded-xl border border-border bg-popover shadow-xl modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-medium">Filter Properties</div>
            <div className="text-[11px] text-muted-foreground">
              Choose which properties show as columns and the order they appear in.
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => setResetOpen(true)}
              disabled={isDefault}
              title={isDefault ? "Already showing the default properties" : undefined}
              className="press inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-gray-50 hover:text-foreground transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset to Default
            </button>
            <button
              onClick={onClose}
              className="tap h-7 w-7 grid place-items-center rounded hover:bg-gray-50 text-muted-foreground transition-colors duration-150"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-muted-foreground bg-white/[0.02]">
              <tr>
                <th className="w-10 px-3 py-2"></th>
                <th className="w-12 px-3 py-2 text-left font-medium">#</th>
                <th className="px-3 py-2 text-left font-medium">Property Name</th>
                <th className="px-3 py-2 text-left font-medium">Property Type</th>
                <th className="w-24 px-3 py-2 text-left font-medium">Visible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {properties.map((p, idx) => (
                <tr
                  key={p.id}
                  draggable
                  onDragStart={() => setDragId(p.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDrop(p.id)}
                  className={`hover:bg-gray-50 ${dragId === p.id ? "opacity-50" : ""}`}
                >
                  <td className="px-3 py-2 text-muted-foreground cursor-grab">
                    <GripVertical className="h-4 w-4" />
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{idx + 1}</td>
                  <td className="px-3 py-2">
                    <div className="text-sm">{p.name}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">
                      {p.key}
                      {p.system ? " · default" : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {PROPERTY_TYPE_LABELS[p.type]}
                  </td>
                  <td className="px-3 py-2">
                    <Toggle
                      checked={p.visible}
                      onChange={() => toggleVisible(p.id)}
                      label={`Show ${p.name}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        variant="default"
        title="Reset Properties to Default"
        confirmLabel="Reset to Default"
        description={
          <>
            The default properties go back to the order, names and columns they started with.
            {custom.length > 0 && (
              <>
                {" "}
                The {custom.length} propert{custom.length === 1 ? "y" : "ies"} you added{" "}
                {custom.length === 1 ? "is" : "are"} kept, switched off at the bottom of the list.
              </>
            )}
          </>
        }
        onClose={() => setResetOpen(false)}
        onConfirm={resetToDefault}
      />
    </div>
  );
}

function ListSidebarRow({
  list,
  count,
  active,
  onSelect,
  onRename,
  onDelete,
}: {
  list: ContactList;
  count: number;
  active: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(list.name);
  const [menu, setMenu] = useState(false);

  if (editing) {
    return (
      <div className="flex items-center gap-1 px-1">
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onRename(value.trim() || list.name);
              setEditing(false);
            }
            if (e.key === "Escape") {
              setValue(list.name);
              setEditing(false);
            }
          }}
          onBlur={() => {
            onRename(value.trim() || list.name);
            setEditing(false);
          }}
          className="h-7 flex-1 rounded-md border border-border bg-card/60 px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
        />
      </div>
    );
  }

  return (
    <div className="group relative">
      <button
        onClick={onSelect}
        className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs transition ${
          active
            ? "bg-primary/15 text-foreground"
            : "text-muted-foreground hover:bg-gray-50 hover:text-foreground"
        }`}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <ChevronRight className="h-3 w-3 opacity-60" />
          <span className="truncate">{list.name}</span>
        </span>
        <span className="flex items-center gap-1">
          <span className="text-[10px] text-muted-foreground">{count}</span>
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              setMenu((m) => !m);
            }}
            className="tap opacity-0 group-hover:opacity-100 h-5 w-5 grid place-items-center rounded hover:bg-gray-100 transition-colors duration-150"
          >
            <MoreHorizontal className="h-3 w-3" />
          </span>
        </span>
      </button>
      {menu && (
        <div className="animate-scale-in origin-top-right absolute right-2 top-full z-20 mt-1 w-36 rounded-md border border-border bg-popover shadow-lg overflow-hidden">
          <button
            onClick={() => {
              setMenu(false);
              setEditing(true);
            }}
            className="w-full px-3 py-1.5 text-left text-xs hover:bg-gray-50 inline-flex items-center gap-2 transition-colors duration-150"
          >
            <Pencil className="h-3 w-3" /> Rename
          </button>
          <button
            onClick={() => {
              setMenu(false);
              onDelete();
            }}
            className="w-full px-3 py-1.5 text-left text-xs text-destructive hover:bg-destructive/10 inline-flex items-center gap-2 transition-colors duration-150"
          >
            <Trash2 className="h-3 w-3" /> Delete
          </button>
        </div>
      )}
    </div>
  );
}

function PickerPopover({
  label,
  icon,
  items,
  onPick,
}: {
  label: string;
  icon: React.ReactNode;
  items: { id: string; name: string; color?: LabelColor }[];
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-card/60 px-2.5 py-1.5 text-xs hover:bg-card transition-colors duration-150"
      >
        {icon} {label}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="animate-scale-in origin-top absolute left-0 top-full z-20 mt-1 w-56 rounded-md border border-border bg-popover shadow-lg p-1 max-h-64 overflow-y-auto">
            {items.length === 0 && (
              <div className="px-2 py-3 text-[11px] text-muted-foreground text-center">
                Nothing to pick
              </div>
            )}
            {items.map((it) => (
              <button
                key={it.id}
                onClick={() => {
                  onPick(it.id);
                  setOpen(false);
                }}
                className="w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 transition-colors duration-150"
              >
                {it.color ? (
                  <span className={`h-2 w-2 rounded-full ${labelDotClass(it.color)}`} />
                ) : (
                  <span className="h-2 w-2 rounded-sm bg-primary/70" />
                )}
                {it.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function LabelManager({
  labels,
  onCreate,
  onUpdate,
  onDelete,
  trigger,
}: {
  labels: ContactLabel[];
  onCreate: (name: string, color: LabelColor) => string;
  onUpdate: (id: string, patch: Partial<ContactLabel>) => void;
  onDelete: (id: string) => void;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<LabelColor>("indigo");
  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      {open && (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-sm p-4 modal-backdrop"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[420px] rounded-xl border border-border bg-popover shadow-xl modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Manage labels</div>
                <div className="text-[11px] text-muted-foreground">
                  Create, edit, or remove labels.
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="tap h-7 w-7 grid place-items-center rounded hover:bg-gray-50 text-muted-foreground transition-colors duration-150"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-80 overflow-y-auto">
              {labels.map((l) => (
                <div key={l.id} className="flex items-center gap-2">
                  <ColorSwatch color={l.color} onChange={(c) => onUpdate(l.id, { color: c })} />
                  <input
                    defaultValue={l.name}
                    onBlur={(e) => onUpdate(l.id, { name: e.target.value.trim() || l.name })}
                    className="h-8 flex-1 rounded-md border border-border bg-card/60 px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
                  />
                  <button
                    onClick={() => onDelete(l.id)}
                    className="tap h-7 w-7 grid place-items-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors duration-150"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="p-5 border-t border-border space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                New label
              </div>
              <div className="flex items-center gap-2">
                <ColorSwatch color={newColor} onChange={setNewColor} />
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Label name"
                  className="h-8 flex-1 rounded-md border border-border bg-card/60 px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
                />
                <button
                  onClick={() => {
                    if (newName.trim()) {
                      onCreate(newName.trim(), newColor);
                      setNewName("");
                    }
                  }}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors duration-150"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ColorSwatch({
  color,
  onChange,
}: {
  color: LabelColor;
  onChange: (c: LabelColor) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`h-7 w-7 rounded-md border ${labelChipClass(color)} grid place-items-center`}
      >
        <span className={`h-2.5 w-2.5 rounded-full ${labelDotClass(color)}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="animate-scale-in origin-top absolute left-0 top-full z-20 mt-1 flex gap-1 p-1.5 rounded-md border border-border bg-popover shadow-lg">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
                className={`h-5 w-5 rounded-md border ${labelChipClass(c)} grid place-items-center`}
              >
                {c === color && <Check className="h-3 w-3" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ContactDrawer({
  contact,
  labels,
  lists,
  onClose,
  onToggleLabel,
  onToggleList,
  onCreateLabel,
  onDeleteLabel,
}: {
  contact: Contact;
  labels: ContactLabel[];
  lists: ContactList[];
  onClose: () => void;
  onToggleLabel: (id: string) => void;
  onToggleList: (id: string) => void;
  onCreateLabel: (name: string, color: LabelColor) => void;
  onDeleteLabel: (id: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex">
      <div className="flex-1 bg-black/50 backdrop-blur-sm modal-backdrop" onClick={onClose} />
      <aside className="w-[420px] bg-sidebar border-l border-border h-full overflow-y-auto pb-[60px] glass slide-in-right">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <div className="text-sm font-medium">Contact details</div>
          <button
            onClick={onClose}
            className="tap h-7 w-7 grid place-items-center rounded hover:bg-gray-50 text-muted-foreground transition-colors duration-150"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 text-center border-b border-border">
          <div className="relative mx-auto h-16 w-16">
            <div className="h-16 w-16 rounded-full bg-gradient-to-br from-primary/40 to-card border border-border grid place-items-center text-[15px] font-medium">
              {contact.avatar}
            </div>
            <ChannelIcon
              channel={contact.channel}
              className="absolute -bottom-0.5 -right-0.5 h-[22px] w-[22px] ring-2 ring-background shadow-sm"
            />
          </div>
          <div className="mt-3 text-sm font-medium">{contact.name}</div>
          <div className="text-[11px] text-muted-foreground">
            {contact.phone}
            {contact.instagram ? ` · ${contact.instagram}` : ""}
          </div>
        </div>

        <DrawerSection title="Labels">
          <div className="flex flex-wrap gap-1 mb-2">
            {contact.labelIds.length === 0 && (
              <span className="text-[11px] text-muted-foreground">No labels yet</span>
            )}
            {contact.labelIds.map((id) => {
              const l = labels.find((x) => x.id === id);
              return l ? <LabelChip key={id} label={l} onRemove={() => onToggleLabel(id)} /> : null;
            })}
          </div>
          <LabelPicker
            labels={labels}
            selectedIds={contact.labelIds}
            onToggle={onToggleLabel}
            onCreate={onCreateLabel}
            onDelete={onDeleteLabel}
          />
        </DrawerSection>

        <DrawerSection title="Audience">
          <div className="flex flex-wrap gap-1 mb-2">
            {contact.listIds.length === 0 && (
              <span className="text-[11px] text-muted-foreground">Not in any audience</span>
            )}
            {contact.listIds.map((id) => {
              const l = lists.find((x) => x.id === id);
              return l ? (
                <ListChip key={id} name={l.name} onRemove={() => onToggleList(id)} />
              ) : null;
            })}
          </div>
          <Dropdown
            placeholder="Add to audience…"
            icon={<ListPlus className="h-3 w-3" />}
            items={lists.map((l) => ({
              id: l.id,
              name: l.name,
              selected: contact.listIds.includes(l.id),
            }))}
            onPick={onToggleList}
          />
        </DrawerSection>

        <DrawerSection title="Details">
          <DrawerRow label="Channel">
            <ChannelDot channel={contact.channel} />
          </DrawerRow>
          <DrawerRow label="Status">{contact.status}</DrawerRow>
          <DrawerRow label="Last interaction">{contact.lastInteraction}</DrawerRow>
        </DrawerSection>
      </aside>
    </div>
  );
}

function DrawerSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-5 border-b border-border">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">{title}</div>
      {children}
    </div>
  );
}
function DrawerRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}

function Dropdown({
  placeholder,
  icon,
  items,
  onPick,
}: {
  placeholder: string;
  icon: React.ReactNode;
  items: { id: string; name: string; color?: LabelColor; selected?: boolean }[];
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full inline-flex items-center gap-2 rounded-md border border-dashed border-border bg-card/40 px-2.5 py-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:bg-card transition-colors duration-150"
      >
        {icon} {placeholder}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="animate-scale-in origin-top absolute left-0 right-0 top-full z-20 mt-1 rounded-md border border-border bg-popover shadow-lg p-1 max-h-56 overflow-y-auto">
            {items.length === 0 && (
              <div className="px-2 py-3 text-[11px] text-muted-foreground text-center">
                Nothing available
              </div>
            )}
            {items.map((it) => (
              <button
                key={it.id}
                onClick={() => onPick(it.id)}
                className="w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 transition-colors duration-150"
              >
                {it.color ? (
                  <span className={`h-2 w-2 rounded-full ${labelDotClass(it.color)}`} />
                ) : (
                  <span className="h-2 w-2 rounded-sm bg-primary/70" />
                )}
                <span className="flex-1">{it.name}</span>
                {it.selected && <Check className="h-3 w-3 text-primary" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function LabelPicker({
  labels,
  selectedIds,
  onToggle,
  onCreate,
  onDelete,
}: {
  labels: ContactLabel[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onCreate: (name: string, color: LabelColor) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = labels.filter((l) => l.name.toLowerCase().includes(search.toLowerCase()));
  const exactMatch = labels.some((l) => l.name.toLowerCase() === search.trim().toLowerCase());
  const canCreate = search.trim().length > 0 && !exactMatch;

  const handleCreate = () => {
    const name = search.trim();
    if (!name) return;
    const color = COLORS[labels.length % COLORS.length];
    onCreate(name, color);
    setSearch("");
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full inline-flex items-center gap-2 rounded-md border border-dashed border-border bg-card/40 px-2.5 py-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:bg-card transition-colors duration-150"
      >
        <TagIcon className="h-3 w-3" /> Add label…
      </button>
      {open && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => {
              setOpen(false);
              setSearch("");
            }}
          />
          <div className="animate-scale-in origin-top absolute left-0 right-0 top-full z-20 mt-1 rounded-md border border-border bg-popover shadow-lg overflow-hidden">
            <div className="p-1.5 border-b border-border">
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canCreate) handleCreate();
                }}
                placeholder="Search or create label…"
                className="h-7 w-full rounded border border-border bg-card/60 px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>
            <div className="max-h-56 overflow-y-auto p-1">
              {filtered.map((l) => {
                const selected = selectedIds.includes(l.id);
                return (
                  <div key={l.id} className="group/row flex items-center gap-1">
                    <button
                      onClick={() => onToggle(l.id)}
                      className="flex-1 text-left px-2 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 transition-colors duration-150"
                    >
                      <span className={`h-2 w-2 rounded-full ${labelDotClass(l.color)}`} />
                      <span className="flex-1">{l.name}</span>
                      {selected && <Check className="h-3 w-3 text-primary" />}
                    </button>
                    <button
                      onClick={() => onDelete(l.id)}
                      title="Delete label"
                      className="tap opacity-0 group-hover/row:opacity-100 h-6 w-6 grid place-items-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 mr-1 transition-colors duration-150"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
              {filtered.length === 0 && !canCreate && (
                <div className="px-2 py-3 text-[11px] text-muted-foreground text-center">
                  No labels
                </div>
              )}
              {canCreate && (
                <button
                  onClick={handleCreate}
                  className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 border-t border-border mt-1 pt-2 transition-colors duration-150"
                >
                  <Plus className="h-3 w-3 text-primary" />
                  Create <span className="font-medium text-foreground">“{search.trim()}”</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TablePagination({
  total,
  page,
  perPage,
  totalPages,
  onPageChange,
  onPerPageChange,
}: {
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  onPageChange: (p: number) => void;
  onPerPageChange: (n: number) => void;
}) {
  const start = total === 0 ? 0 : (page - 1) * perPage + 1;
  const end = Math.min(page * perPage, total);

  const pages: (number | "…")[] = [];
  const add = (n: number) => {
    if (!pages.includes(n)) pages.push(n);
  };
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) add(i);
  } else {
    add(1);
    if (page > 4) pages.push("…");
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) add(i);
    if (page < totalPages - 3) pages.push("…");
    add(totalPages);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-xs">
      <div className="flex items-center gap-2 text-muted-foreground">
        <span>Rows per page</span>
        {/* scl-native-select, like every other pager here: left as a bare
            native select, Chrome draws its own arrow in a gutter it sizes
            itself, which left the value and the chevron adrift at the right
            of a box wider than the number in it. */}
        <select
          value={perPage}
          onChange={(e) => onPerPageChange(Number(e.target.value))}
          aria-label="Rows per page"
          className="scl-native-select h-7 rounded-md border border-border bg-card/60 pl-2 pr-5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
        >
          {[10, 20, 30, 40, 50].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="ml-2">
          {start}–{end} of {total}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-card/60 hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150"
        >
          <ChevronLeft className="h-3 w-3" /> Prev
        </button>
        {pages.map((p, i) =>
          p === "…" ? (
            <span key={`e-${i}`} className="px-1.5 text-muted-foreground">
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              className={`h-7 min-w-7 px-2 rounded-md border text-xs ${
                p === page
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border bg-card/60 hover:bg-card text-foreground"
              }`}
            >
              {p}
            </button>
          ),
        )}
        <button
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-card/60 hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150"
        >
          Next <ChevronRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

function formatInStage(iso?: string): string {
  if (!iso) return "Just now";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return "Just now";
  const days = Math.floor(ms / 86400000);
  if (days < 1) return "Today";
  if (days < 7) return `${days} day${days === 1 ? "" : "s"}`;
  if (days < 30) {
    const w = Math.floor(days / 7);
    return `${w} week${w === 1 ? "" : "s"}`;
  }
  if (days < 365) {
    const m = Math.floor(days / 30);
    return `${m} month${m === 1 ? "" : "s"}`;
  }
  const y = Math.floor(days / 365);
  return `${y} year${y === 1 ? "" : "s"}`;
}

function KanbanBoard({
  contacts,
  stages,
  onMove,
  onOpen,
}: {
  contacts: Contact[];
  stages: LifecycleStageDef[];
  onMove: (id: string, stage: LifecycleStage) => void;
  onOpen: (id: string) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<LifecycleStage | null>(null);

  const byStage = useMemo(() => {
    const map = new Map<LifecycleStage, Contact[]>();
    stages.forEach((s) => map.set(s.name, []));
    for (const c of contacts) {
      // Kanban only includes contacts with an assigned lifecycle stage.
      if (!c.lifecycleStage) continue;
      map.get(c.lifecycleStage as LifecycleStage)?.push(c);
    }
    return map;
  }, [contacts, stages]);

  return (
    <div className="h-full overflow-auto [overscroll-behavior:contain] scl-scroll">
      <div className="flex gap-4 min-w-max min-h-full items-stretch pb-2">
        {stages.map((stageDef) => {
          const stage = stageDef.name;
          const items = byStage.get(stage) ?? [];
          const isOver = overStage === stage;
          const c = LIFECYCLE_COLORS[stageDef.color];
          return (
            <div
              key={stage}
              onDragOver={(e) => {
                e.preventDefault();
                if (overStage !== stage) setOverStage(stage);
              }}
              onDragLeave={() => {
                if (overStage === stage) setOverStage(null);
              }}
              onDrop={() => {
                if (dragId) onMove(dragId, stage);
                setDragId(null);
                setOverStage(null);
              }}
              className={`flex flex-col w-72 shrink-0 rounded-lg border bg-card/40 transition self-stretch ${
                isOver ? "border-primary/70 bg-primary/10 ring-1 ring-primary/40" : "border-border"
              }`}
            >
              <div className="sticky top-0 z-10">
                <div className={`h-1 w-full ${c.bar}`} />
                <div className="flex items-center justify-between px-3 py-2.5 border-b border-border bg-card/80 backdrop-blur">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-2 w-2 rounded-full ${c.dot}`} />
                    <div className="text-xs font-medium truncate">{stage}</div>
                  </div>
                  <span className={`text-[10px] rounded px-1.5 py-0.5 border ${c.badge}`}>
                    {items.length}
                  </span>
                </div>
              </div>
              <div className="flex-1 p-2 space-y-2">
                {items.map((c) => (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={(e) => {
                      setDragId(c.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverStage(null);
                    }}
                    onClick={() => onOpen(c.id)}
                    className={`group relative rounded-md border border-border bg-card/80 hover:bg-card hover:border-primary/40 hover:shadow-md hover:-translate-y-0.5 cursor-grab active:cursor-grabbing px-3 py-2.5 pr-8 transition ${
                      dragId === c.id
                        ? "opacity-60 shadow-xl ring-1 ring-primary/40 rotate-[0.5deg]"
                        : ""
                    }`}
                  >
                    <span
                      aria-hidden
                      className="absolute top-1.5 right-1.5 grid place-items-center h-5 w-5 rounded text-muted-foreground/60 group-hover:text-muted-foreground cursor-grab active:cursor-grabbing transition-colors duration-150"
                      title="Drag to move"
                    >
                      <GripVertical className="h-3.5 w-3.5" />
                    </span>
                    <div className="text-sm font-medium text-foreground truncate">{c.name}</div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      In stage: {formatInStage(c.stageEnteredAt)}
                    </div>
                  </div>
                ))}
                <div
                  className={`text-[11px] text-muted-foreground text-center rounded-md border border-dashed transition ${
                    isOver
                      ? "border-primary/60 bg-primary/5 text-foreground py-8"
                      : "border-border/50 py-6"
                  } ${items.length === 0 ? "" : "opacity-0 group-[]:opacity-100"}`}
                  style={items.length === 0 ? undefined : { display: isOver ? "block" : "none" }}
                >
                  Drop here
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
