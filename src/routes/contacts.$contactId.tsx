import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { fmtDateEN, fmtDateTimeEN } from "@/lib/fmt";
import { AppShell, labelChipClass, labelDotClass } from "@/components/scl/app-shell";
import {
  cityOf,
  isNewMember,
  NEW_MEMBER_DAYS,
  memberAgeLabel,
  purchaseCodeOf,
  STORE_CODES,
  storesOf,
} from "@/components/scl/contact-profile";
import { PurchaseOrigin, purchaseOriginTitle } from "@/components/scl/purchase-origin";
import { ChannelIcon } from "@/components/scl/channel-badge";
import {
  ChevronLeft,
  ChevronRight,
  ArrowLeftRight,
  Phone,
  MessageCircle,
  Trash2,
  Plus,
  X,
  Check,
  ChevronDown,
  Activity as ActivityIcon,
  User2,
  ShoppingBag,
  ExternalLink,
  Eye,
  EyeOff,
  Copy,
  KeyRound,
  Ticket,
  Share2,
  Pencil,
  RefreshCw,
  CalendarClock,
  MapPin,
  Search as SearchIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/scl/confirm-dialog";
import { Toggle } from "@/components/scl/toggle";
import { toast } from "sonner";
import {
  contactsStore,
  useContactsStore,
  type ContactActivity,
  type ContactProperty,
} from "@/components/scl/contacts-store";
import {
  type Contact,
  type ContactLabel,
  type LabelColor,
  type LifecycleStage,
} from "@/components/scl/mock-data";
import { getStageStyle } from "@/components/scl/contacts-store";
import { LifecycleSelect } from "@/components/scl/lifecycle-select";
import { BoundedDateInput } from "@/components/scl/date-range-popover";
import { getTransactionDateBounds } from "@/components/scl/overview-metrics";
import {
  useTransactionsStore,
  txStatusBadge,
  txStatusSubtext,
  countsAsRevenue,
  formatIDR,
  type Transaction,
} from "@/components/scl/transactions-store";
import { TransactionPeek, TransactionCell } from "@/components/scl/transaction-peek";
import { baStore, useBaStore, type BA } from "@/components/scl/ba-store";
import { BAForm, ResetPasswordDialog } from "@/components/scl/ba-form";
import { useEscapeKey } from "@/lib/use-escape-key";
import { useSkuStore } from "@/components/scl/sku-store";
import {
  usePromoStore,
  benefitFor,
  type PromoRedemption,
  type PromoRule,
} from "@/components/scl/promo-store";
import {
  useReferralStore,
  referralActivityFor,
  type ReferralUseWithSeason,
} from "@/components/scl/referral-store";
import { usePermission } from "@/components/scl/permission-preview";
import { maskPhone, useCan } from "@/components/scl/session-store";
import { LITE_MODE } from "@/lib/feature-flags";

const SYSTEM_KEYS = new Set([
  "name",
  "phone",
  "channel",
  "labels",
  "lists",
  "lastInteraction",
  "status",
  "email",
]);
const LABEL_COLORS: LabelColor[] = ["indigo", "pink", "emerald", "amber", "sky", "violet", "slate"];

export const Route = createFileRoute("/contacts/$contactId")({
  head: () => ({ meta: [{ title: "Contact · SCL" }] }),
  component: ContactDetailPage,
});

type Tab = "activity" | "transactions" | "redeemed";

type ContactRedemption = PromoRedemption & {
  promoName: string;
  promoCode: string;
  /** Needed to say what the promo handed over — a free item or covered
   * shipping takes no rupiah off, so "−Rp …" would be a lie. */
  promoRule: PromoRule;
};

function ContactDetailPage() {
  const editGate = usePermission("contacts-edit");
  const deleteGate = usePermission("contacts-delete");
  const { contactId } = useParams({ from: "/contacts/$contactId" });
  const state = useContactsStore();
  const { contacts, labels, lists, properties, activities } = state;
  const { transactions } = useTransactionsStore();
  const { promos } = usePromoStore();
  const navigate = useNavigate();

  const contact = useMemo(() => contacts.find((c) => c.id === contactId), [contacts, contactId]);
  const [tab, setTab] = useState<Tab>("activity");
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The filter reaches exactly as far as the ledger does, so a typed year
  // cannot put the tab into a window that has no transactions in it.
  const ledgerBounds = useMemo(() => getTransactionDateBounds(transactions), [transactions]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const { bas } = useBaStore();
  const { brands } = useSkuStore();

  const isBA = contact?.labelIds.includes("lb-ba") ?? false;

  /* A customer's brands are a record of what they bought, so the orders decide
   * them rather than someone ticking boxes after the fact. On opening a
   * customer, any brand present in their order history that is not on the
   * contact yet is added. A BA is left alone: their brands are an assignment,
   * not a purchase history. */
  useEffect(() => {
    if (!contact || isBA) return;
    const idByName = new Map(brands.map((b) => [b.name.toLowerCase(), b.id]));
    const purchased = new Set<string>();
    for (const t of transactions) {
      if (t.customerId !== contact.id || t.status === "Order Cancelled") continue;
      for (const name of t.brandNames ?? []) {
        const id = idByName.get(name.toLowerCase());
        if (id) purchased.add(id);
      }
    }
    const current = new Set(contact.brandIds ?? []);
    const missing = [...purchased].filter((id) => !current.has(id));
    if (missing.length === 0) return;
    contactsStore.setContacts((cs) =>
      cs.map((c) => (c.id === contact.id ? { ...c, brandIds: [...current, ...missing] } : c)),
    );
    // Keyed on the contact, not on its brand list: re-running when the list
    // changes would undo a brand the user has just taken off by hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contact?.id, isBA, brands, transactions]);
  const baRecord = useMemo(
    () =>
      contact
        ? bas.find((b) => b.waNumber.replace(/\s/g, "") === contact.phone.replace(/\s/g, ""))
        : undefined,
    [bas, contact],
  );
  const brandName = (id: string) =>
    brands.find((b) => b.id === id)?.name ?? id.replace("brand-", "").replace(/-/g, " ");

  const customProps = useMemo(
    () => properties.filter((p) => !SYSTEM_KEYS.has(p.key) && !p.system),
    [properties],
  );

  // Every hook below must run on every render regardless of whether the
  // contact resolves — the "not found" return sits after all of them so
  // hook order never changes between renders (see rules-of-hooks).
  const contactLabels = useMemo(
    () => (contact ? labels.filter((l) => contact.labelIds.includes(l.id)) : []),
    [contact, labels],
  );
  const contactLists = useMemo(
    () => (contact ? lists.filter((l) => contact.listIds.includes(l.id)) : []),
    [contact, lists],
  );

  // Transactions linked to this contact
  const contactTransactions = useMemo(
    () => (contact ? transactions.filter((t) => t.customerId === contact.id) : []),
    [transactions, contact],
  );

  // Promo code redemptions linked to this contact, across every promo code
  const contactRedemptions = useMemo<ContactRedemption[]>(
    () =>
      !contact
        ? []
        : promos
            .flatMap((p) =>
              p.redemptions
                .filter((r) => r.contactId === contact.id)
                .map((r) => ({ ...r, promoName: p.name, promoCode: p.code, promoRule: p.rule })),
            )
            .sort((a, b) => new Date(b.redeemedAt).getTime() - new Date(a.redeemedAt).getTime()),
    [promos, contact],
  );

  // Transaction activities — one entry per transaction
  const txActivities = useMemo<ContactActivity[]>(
    () =>
      !contact
        ? []
        : contactTransactions.map((t) => ({
            id: `tx-act-${t.id}`,
            contactId: contact.id,
            type: "transaction" as const,
            message: `Transaction ${t.invoice} · ${t.brandName} · ${formatIDR(t.total)} · ${t.status}\n${t.items.map((i) => `${i.skuName} ×${i.qty}`).join(", ")}`,
            at: t.date,
          })),
    [contactTransactions, contact],
  );

  const derivedActivities = useMemo<ContactActivity[]>(() => {
    if (!contact) return [];
    // A render-time clock would differ between the server render and
    // hydration, so fall back to when the customer joined.
    const base = contact.stageEnteredAt ?? contact.joinedAt ?? "2026-01-01T09:00:00Z";
    const out: ContactActivity[] = [...(activities[contact.id] ?? [])];
    if (out.length === 0) {
      if (contact.lifecycleStage) {
        out.push({
          id: `d-stage-${contact.id}`,
          contactId: contact.id,
          type: "lifecycle",
          message: `Lifecycle set to ${contact.lifecycleStage}`,
          at: base,
        });
      }
      contactLabels.forEach((l, i) =>
        out.push({
          id: `d-lb-${contact.id}-${i}`,
          contactId: contact.id,
          type: "label_added",
          message: `Added label "${l.name}"`,
          at: base,
        }),
      );
      contactLists.forEach((l, i) =>
        out.push({
          id: `d-ls-${contact.id}-${i}`,
          contactId: contact.id,
          type: "list_added",
          message: `Added to list "${l.name}"`,
          at: base,
        }),
      );
      out.push({
        id: `d-created-${contact.id}`,
        contactId: contact.id,
        type: "created",
        message: "Contact created",
        at: base,
      });
    }
    // Merge transaction history
    const merged = [...out, ...txActivities];
    merged.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    return merged;
  }, [contact, activities, contactLabels, contactLists, txActivities]);

  const filteredActivities = useMemo(() => {
    if (!dateFrom && !dateTo) return derivedActivities;
    return derivedActivities.filter((a) => {
      const d = a.at.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [derivedActivities, dateFrom, dateTo]);

  const filteredTransactions = useMemo(() => {
    if (!dateFrom && !dateTo) return contactTransactions;
    return contactTransactions.filter((t) => {
      const d = t.date.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [contactTransactions, dateFrom, dateTo]);

  const filteredRedemptions = useMemo(() => {
    if (!dateFrom && !dateTo) return contactRedemptions;
    return contactRedemptions.filter((r) => {
      const d = r.redeemedAt.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [contactRedemptions, dateFrom, dateTo]);

  // Referral: whose code this customer used, and who has used theirs.
  const { seasons } = useReferralStore();
  const filteredReferral = useMemo(() => {
    if (!contact) return { usedCode: null, referred: [] as ReferralUseWithSeason[] };
    const activity = referralActivityFor(seasons, contact.id);
    const inRange = (iso: string) => {
      const d = iso.slice(0, 10);
      return !(dateFrom && d < dateFrom) && !(dateTo && d > dateTo);
    };
    return {
      usedCode: activity.usedCode && inRange(activity.usedCode.usedAt) ? activity.usedCode : null,
      referred: activity.referred.filter((u) => inRange(u.usedAt)),
    };
  }, [seasons, contact, dateFrom, dateTo]);
  if (!contact) {
    return (
      <AppShell backTo="/contacts" title="Contact" noPadding>
        <div className="flex flex-col h-[calc(100vh-64px)] items-center justify-center text-sm text-muted-foreground gap-3">
          <div>Contact not found.</div>
          <Link
            to="/contacts"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronLeft className="h-4 w-4" /> Contacts
          </Link>
        </div>
      </AppShell>
    );
  }

  const handleDelete = () => {
    contactsStore.softDeleteContacts([contact.id]);
    toast.success("Contact moved to Recently Deleted");
    navigate({ to: "/contacts" });
  };

  const updateField = <K extends keyof Contact>(key: K, value: Contact[K], label: string) => {
    const prev = contact[key];
    if (sameValue(prev, value)) return;
    contactsStore.setContacts((cs) =>
      cs.map((c) => (c.id === contact.id ? { ...c, [key]: value } : c)),
    );
    contactsStore.addActivity(
      contact.id,
      "updated",
      `Updated ${label}\n${displayValue(prev)} → ${displayValue(value)}`,
    );
    toast.success("Contact updated");
  };

  const toggleLabel = (id: string) => {
    const has = contact.labelIds.includes(id);
    const l = labels.find((x) => x.id === id);
    contactsStore.setContacts((cs) =>
      cs.map((c) =>
        c.id === contact.id
          ? { ...c, labelIds: has ? c.labelIds.filter((x) => x !== id) : [...c.labelIds, id] }
          : c,
      ),
    );
    if (l) {
      contactsStore.addActivity(
        contact.id,
        has ? "label_removed" : "label_added",
        has ? `Removed label "${l.name}"` : `Added label "${l.name}"`,
      );
      toast.success("Label updated");
    }
  };

  const toggleList = (id: string) => {
    const has = contact.listIds.includes(id);
    const ls = lists.find((x) => x.id === id);
    contactsStore.setContacts((cs) =>
      cs.map((c) =>
        c.id === contact.id
          ? { ...c, listIds: has ? c.listIds.filter((x) => x !== id) : [...c.listIds, id] }
          : c,
      ),
    );
    if (ls) {
      contactsStore.addActivity(
        contact.id,
        has ? "list_removed" : "list_added",
        has ? `Removed from list "${ls.name}"` : `Added to list "${ls.name}"`,
      );
      toast.success("List updated");
    }
  };

  const toggleBrand = (brandId: string) => {
    const ids = contact.brandIds ?? [];
    const has = ids.includes(brandId);
    contactsStore.setContacts((cs) =>
      cs.map((c) =>
        c.id === contact.id
          ? {
              ...c,
              brandIds: has
                ? (c.brandIds ?? []).filter((x) => x !== brandId)
                : [...(c.brandIds ?? []), brandId],
            }
          : c,
      ),
    );
    contactsStore.addActivity(
      contact.id,
      "updated",
      has ? `Removed brand association` : `Added brand association`,
    );
    toast.success("Brands updated");
  };

  const createLabel = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = `lb-${Date.now()}`;
    const color = LABEL_COLORS[labels.length % LABEL_COLORS.length];
    contactsStore.setLabels((l) => [...l, { id, name: trimmed, color }]);
    contactsStore.setContacts((cs) =>
      cs.map((c) => (c.id === contact.id ? { ...c, labelIds: [...c.labelIds, id] } : c)),
    );
    contactsStore.addActivity(contact.id, "label_added", `Added label "${trimmed}"`);
    toast.success("Label updated");
  };

  const createList = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = `ls-${Date.now()}`;
    contactsStore.setLists((l) => [...l, { id, name: trimmed }]);
    contactsStore.setContacts((cs) =>
      cs.map((c) => (c.id === contact.id ? { ...c, listIds: [...c.listIds, id] } : c)),
    );
    contactsStore.addActivity(contact.id, "list_added", `Added to list "${trimmed}"`);
    toast.success("List updated");
  };

  const setCustomProperty = (key: string, value: unknown, displayName: string) => {
    const prev = contact.customFields?.[key];
    if (sameValue(prev, value)) return;
    contactsStore.setContacts((cs) =>
      cs.map((c) =>
        c.id === contact.id
          ? { ...c, customFields: { ...(c.customFields ?? {}), [key]: value } }
          : c,
      ),
    );
    contactsStore.addActivity(
      contact.id,
      "updated",
      `Updated ${displayName}\n${displayValue(prev)} → ${displayValue(value)}`,
    );
    toast.success("Contact updated");
  };

  return (
    <AppShell backTo="/contacts" title="Contact Details" noPadding>
      <div className="flex flex-col h-[calc(100vh-64px)] min-h-0">
        {/* 2-panel workspace */}
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-0">
          {/* LEFT: primary content */}
          <section className="flex flex-col min-w-0 min-h-0">
            {/* Contact header bar */}
            <div className="px-4 lg:px-6 py-3 flex items-center justify-between gap-3 border-b border-border">
              <div className="flex flex-col gap-1 min-w-0">
                <h1 className="text-base font-semibold truncate">{contact.name}</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to="/inbox"
                  className="inline-flex items-center gap-1.5 h-9 rounded-md border border-border bg-card/60 px-3 text-[14px] font-medium hover:bg-card transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> See Inbox
                </Link>
                <button
                  onClick={() => setConfirmDelete(true)}
                  disabled={!deleteGate.allowed}
                  title={deleteGate.reason || undefined}
                  className="inline-flex items-center gap-1.5 h-9 rounded-md border border-border bg-card/60 px-3 text-[14px] text-destructive hover:bg-destructive/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>

            {/* Tabs */}
            {!isBA && (
              <div className="border-b border-border bg-background/60 px-4 lg:px-6">
                <div className="flex flex-wrap items-center gap-1">
                  <TabButton
                    active={tab === "activity"}
                    onClick={() => setTab("activity")}
                    icon={<ActivityIcon className="h-3.5 w-3.5" />}
                    label="Activity Log"
                  />
                  <TabButton
                    active={tab === "transactions"}
                    onClick={() => setTab("transactions")}
                    icon={<ShoppingBag className="h-3.5 w-3.5" />}
                    label="Transactions"
                  />
                  <TabButton
                    active={tab === "redeemed"}
                    onClick={() => setTab("redeemed")}
                    icon={<Ticket className="h-3.5 w-3.5" />}
                    label="Code Redeem"
                  />
                  <div className="ml-auto flex shrink-0 items-center gap-1.5 py-1.5">
                    <BoundedDateInput
                      value={dateFrom}
                      min={ledgerBounds.start}
                      max={dateTo || ledgerBounds.end}
                      label="From date"
                      allowEmpty
                      className="w-[128px]"
                      onCommit={setDateFrom}
                    />
                    <span className="text-[12px] text-muted-foreground">to</span>
                    <BoundedDateInput
                      value={dateTo}
                      min={dateFrom || ledgerBounds.start}
                      max={ledgerBounds.end}
                      label="To date"
                      allowEmpty
                      className="w-[128px]"
                      onCommit={setDateTo}
                    />
                    {(dateFrom || dateTo) && (
                      <button
                        onClick={() => {
                          setDateFrom("");
                          setDateTo("");
                        }}
                        className="text-[12px] text-muted-foreground hover:text-foreground transition-colors duration-150"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto px-4 pt-4 lg:px-6 lg:pt-6 pb-[60px]">
              {isBA ? (
                /* BA: always show activity log directly */
                <>
                  <div className="flex items-center gap-2 mb-4">
                    <ActivityIcon className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Activity Log
                    </span>
                    {derivedActivities.length > 0 && (
                      <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-muted-foreground">
                        {derivedActivities.length}
                      </span>
                    )}
                  </div>
                  <ActivityTab activities={filteredActivities} contact={contact} />
                </>
              ) : (
                <>
                  {tab === "activity" && (
                    <ActivityTab activities={filteredActivities} contact={contact} />
                  )}
                  {tab === "transactions" && (
                    <TransactionsTab transactions={filteredTransactions} contact={contact} />
                  )}
                  {tab === "redeemed" && (
                    <RedeemedTab
                      redemptions={filteredRedemptions}
                      usedCode={filteredReferral.usedCode}
                      referred={filteredReferral.referred}
                      referralCode={contact.referralCode}
                      transactions={transactions}
                    />
                  )}
                </>
              )}
            </div>
          </section>

          {/* RIGHT: contact data panel */}
          <aside className="border-l border-border overflow-y-auto pb-[60px] bg-card/20">
            <RightPanel
              contact={contact}
              labels={labels}
              lists={lists}
              customProps={customProps}
              baRecord={baRecord}
              onUpdateField={updateField}
              onToggleLabel={toggleLabel}
              onCreateLabel={createLabel}
              onToggleList={toggleList}
              onCreateList={createList}
              onToggleBrand={toggleBrand}
              onSetCustomProperty={setCustomProperty}
            />
          </aside>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${contact.name}?`}
        description={
          // A BA is not a workspace user, so there is no User Management step
          // to do first — and their LMS account is a separate system.
          isBA
            ? "They'll move to Recently Deleted in Settings → Data Management, where you can restore them. Their LMS account is separate and keeps working."
            : "They'll move to Recently Deleted in Settings → Data Management, where you can restore them."
        }
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onClose={() => setConfirmDelete(false)}
      />
    </AppShell>
  );
}

/* ============================== INLINE EDIT ============================== */

function InlineText({
  value,
  onCommit,
  className = "",
  placeholder,
  type = "text",
}: {
  value: string;
  onCommit: (v: string) => void;
  className?: string;
  placeholder?: string;
  type?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (editing) {
    return (
      <input
        autoFocus
        type={type}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (draft !== value) onCommit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        placeholder={placeholder}
        className={`w-full rounded-md border border-white/10 bg-white px-2 py-1 focus:outline-none focus:ring-1 focus:ring-primary/30 ${className}`}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className={`w-full text-left truncate rounded-md px-2 py-1 border border-transparent hover:bg-white hover:border-white/10 ${className}`}
    >
      {value || <span className="text-muted-foreground">{placeholder ?? "Not set"}</span>}
    </button>
  );
}

/* ============================== TABS ============================== */

const LIFECYCLE_STAGES: LifecycleStage[] = [
  "New Lead",
  "Contacted",
  "Qualified",
  "Pending Payment",
  "Customer",
  "Lost",
  "No Reply",
];

/** Not rendered at the moment: the stage chip under the contact's name was
 *  taken out of the header. Kept whole so putting it back is one line. */
function LifecycleDropdown({
  value,
  onChange,
  disabled,
  disabledReason,
}: {
  value: LifecycleStage | null;
  onChange: (s: LifecycleStage | null) => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const style = value ? getStageStyle(value) : null;

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => !disabled && setOpen((o) => !o)}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          style ? style.badge : "border-border text-muted-foreground hover:border-foreground/30"
        }`}
      >
        {value ?? "Set stage"}
        <ChevronDown
          className={`h-3 w-3 opacity-60 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 z-30 min-w-[160px] rounded-lg border border-border bg-white shadow-lg py-1 animate-fade-in">
          {LIFECYCLE_STAGES.map((s) => {
            const st = getStageStyle(s);
            const active = value === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  onChange(active ? null : s);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-left hover:bg-gray-50 transition-colors ${active ? "font-semibold" : ""}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                {s}
                {active && <Check className="h-3 w-3 ml-auto text-primary" />}
              </button>
            );
          })}
          {value && (
            <>
              <div className="my-1 border-t border-border" />
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-left text-muted-foreground hover:bg-gray-50 hover:text-destructive transition-colors"
              >
                <X className="h-3 w-3" /> Clear stage
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs transition border-b-2 -mb-px ${
        active
          ? "text-foreground border-primary"
          : "text-muted-foreground border-transparent hover:text-foreground"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function ActivityTab({ activities, contact }: { activities: ContactActivity[]; contact: Contact }) {
  if (activities.length === 0) {
    return <div className="text-xs text-muted-foreground text-center py-12">No activity yet.</div>;
  }
  const groups = groupByDay(activities);
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.key}>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">
            {g.label}
          </div>
          <ol className="relative border-l border-border ml-1.5 space-y-3 stagger">
            {g.items.map((a) => (
              <li key={a.id} className="pl-4 relative">
                <span
                  className={`absolute -left-[5px] top-1.5 h-2 w-2 rounded-full ${activityDot(a.type)}`}
                />
                {a.type === "transaction" ? (
                  <TransactionActivityCard message={a.message} at={a.at} contact={contact} />
                ) : (
                  <>
                    <div className="text-xs text-foreground whitespace-pre-line">{a.message}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      {formatTime(a.at)}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function activityDot(type: ContactActivity["type"]) {
  switch (type) {
    case "created":
      return "bg-emerald-400";
    case "lifecycle":
      return "bg-primary";
    case "label_added":
    case "label_removed":
      return "bg-pink-400";
    case "list_added":
    case "list_removed":
      return "bg-sky-400";
    case "note":
      return "bg-amber-400";
    case "transaction":
      return "bg-emerald-500";
    default:
      return "bg-muted-foreground";
  }
}

function TransactionsTab({
  transactions,
  contact,
}: {
  transactions: import("@/components/scl/transactions-store").Transaction[];
  /** Needed for the purchase origin: the counter code is read against the
   *  stores this contact shops, so the table cannot contradict the chips. */
  contact: Contact;
}) {
  const [peekTx, setPeekTx] = useState<(typeof transactions)[0] | null>(null);

  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 gap-3">
        <div className="h-12 w-12 rounded-full bg-white border border-border grid place-items-center">
          <ShoppingBag className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="text-sm text-foreground">No transactions yet.</div>
        <div className="text-[11px] text-muted-foreground">
          Transactions from this contact will appear here.
        </div>
      </div>
    );
  }

  // Spend is money actually taken, so an order still waiting on payment is
  // out along with the cancelled ones — the same rule the Overview uses.
  const totalSpend = transactions
    .filter((t) => countsAsRevenue(t.status))
    .reduce((sum, t) => sum + t.total, 0);
  // "Completed" means the customer has the goods: the parcel arrived, or they
  // carried it out of the counter. It used to mean "not cancelled", which
  // counted an order still sitting in the warehouse as finished, and before
  // counter sales existed it meant Delivered alone, which counted every
  // in-store purchase as unfinished.
  const completedCount = transactions.filter(
    (t) => t.status === "Delivered" || t.status === "Purchased",
  ).length;

  // Favorite Brand
  const favoriteBrand = (() => {
    const counts: Record<string, number> = {};
    for (const t of transactions) {
      counts[t.brandName] = (counts[t.brandName] ?? 0) + 1;
    }
    let best = "N/A",
      bestCount = 0;
    for (const [b, c] of Object.entries(counts)) {
      if (c > bestCount) {
        best = b;
        bestCount = c;
      }
    }
    return best;
  })();

  // Favorite Product
  const favoriteProduct = (() => {
    const counts: Record<string, number> = {};
    for (const t of transactions) {
      for (const item of t.items) {
        counts[item.skuName] = (counts[item.skuName] ?? 0) + item.qty;
      }
    }
    let best = "N/A",
      bestCount = 0;
    for (const [p, c] of Object.entries(counts)) {
      if (c > bestCount) {
        best = p;
        bestCount = c;
      }
    }
    return best;
  })();

  // Est. Purchase Time
  const estPurchaseTime = (() => {
    if (transactions.length < 2) return "N/A";
    const sorted = [...transactions].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    let totalGap = 0;
    for (let i = 1; i < sorted.length; i++) {
      totalGap +=
        (new Date(sorted[i].date).getTime() - new Date(sorted[i - 1].date).getTime()) /
        (1000 * 60 * 60 * 24);
    }
    const avg = Math.round(totalGap / (sorted.length - 1));
    return `Per ${avg} Days`;
  })();

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Total Transactions
          </div>
          <div className="text-lg font-semibold mt-1">{transactions.length}</div>
        </div>
        <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Total Spend
          </div>
          <div className="text-lg font-semibold mt-1">{formatIDR(totalSpend)}</div>
        </div>
        <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Completed
          </div>
          <div className="text-lg font-semibold mt-1">
            {completedCount}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              / {transactions.length}
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Favorite Brand
          </div>
          <div className="text-sm font-semibold mt-1 truncate">{favoriteBrand}</div>
        </div>
        <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Favorite Product
          </div>
          <div className="text-sm font-semibold mt-1 truncate">{favoriteProduct}</div>
        </div>
        <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Est. Purchase Time
          </div>
          <div className="text-sm font-semibold mt-1">{estPurchaseTime}</div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-border overflow-x-auto">
        <table className="min-w-full table-fixed text-sm">
          {/* Left to itself the browser gave Invoice 90px and Brands 199px,
              which read as backwards: an invoice number and its date are one
              unbreakable line, and a brand chip is short. Brands keeps enough
              for "Dolce & Gabbana" on one line, and no more. */}
          {/* Brands grew with its chip: "Dolce & Gabbana" no longer fits on
              one line in 19%. Items gives the room up, because a product name
              wraps gracefully and a brand name broken in two does not. */}
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[23%]" />
            <col className="w-[24%]" />
            <col className="w-[16%]" />
            <col className="w-[21%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-white">
              <th className="px-4 py-2.5 text-left text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Invoice
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Brands
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Items
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Total
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border stagger">
            {transactions
              .slice()
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .map((t) => (
                <tr
                  key={t.id}
                  onClick={() => setPeekTx(t)}
                  className="hover:bg-gray-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground text-xs">{t.invoice}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {fmtDateEN(t.date)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(t.brandNames ?? [t.brandName]).map((b) => (
                        <span
                          key={b}
                          className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-white px-2.5 py-0.5 text-[12px] font-medium"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <ul className="space-y-0.5">
                      {t.items.map((i, idx) => (
                        <li key={idx} className="text-foreground leading-snug">
                          {i.skuName}
                          <span className="text-muted-foreground"> ×{i.qty}</span>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-foreground whitespace-nowrap">
                    {formatIDR(t.total)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      title={txStatusSubtext(t.status)}
                      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium ${txStatusBadge(t.status)}`}
                    >
                      {t.status}
                    </span>
                    {/* Same reading as the Activity Log above it and as the
                        Transactions page: the counter it was rung up at, or
                        ARMA where the chat took the order. */}
                    <PurchaseOrigin tx={t} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {peekTx && <TransactionPeek tx={peekTx} onClose={() => setPeekTx(null)} />}
    </div>
  );
}

type SubTab = "referral" | "promo";

const SUB_TABS: { key: SubTab; label: string; icon: typeof Share2 }[] = [
  { key: "referral", label: "Referral", icon: Share2 },
  { key: "promo", label: "Promo Codes", icon: Ticket },
];

function RedeemedTab({
  redemptions,
  usedCode,
  referred,
  referralCode,
  transactions,
}: {
  redemptions: ContactRedemption[];
  usedCode: ReferralUseWithSeason | null;
  referred: ReferralUseWithSeason[];
  referralCode?: string;
  transactions: Transaction[];
}) {
  // Only money actually taken off an order — a free item's retail price and
  // covered shipping are value received, not a discount, so summing them here
  // overstated what the customer saved.
  const totalDiscount = redemptions.reduce(
    (sum, r) =>
      r.promoRule.reward.kind === "percent-off" || r.promoRule.reward.kind === "amount-off"
        ? sum + r.discountValue
        : sum,
    0,
  );
  const [peekTx, setPeekTx] = useState<Transaction | null>(null);
  const txById = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const openPeek = (id: string) => setPeekTx(txById.get(id) ?? null);
  const th =
    "px-4 py-2.5 text-left text-[11px] uppercase tracking-wide text-muted-foreground font-medium";

  // The lite build has no referral side, so there is nothing to switch
  // between — the promo list stands on its own without a one-sided control.
  const [sub, setSub] = useState<SubTab>(LITE_MODE ? "promo" : "referral");
  // What the Referral side holds: a code they used, plus every use of their
  // own — the same arithmetic the parent tab's count already does.
  const referralCount = referred.length + (usedCode ? 1 : 0);

  return (
    <div className="space-y-8">
      {/* Two views of one question — which codes has this customer used — so
          they take turns on a single row instead of stacking into a long
          scroll. A segmented control rather than another underline: the tabs
          above are the page's navigation, and a second underlined row would
          read as a competing one rather than a cut of what is already open. */}
      <div className={`flex items-center gap-3 flex-wrap ${LITE_MODE ? "hidden" : ""}`}>
        <div className="relative inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
          {/* The filled pill slides between the two rather than blinking from
              one to the other, so the eye can follow where it went. */}
          <span
            aria-hidden
            className="absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-primary shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: sub === "promo" ? "translateX(100%)" : "translateX(0)" }}
          />
          {SUB_TABS.map((t) => {
            const active = sub === t.key;
            const count = t.key === "referral" ? referralCount : redemptions.length;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSub(t.key)}
                aria-pressed={active}
                className={`press relative z-10 inline-flex w-1/2 min-w-[9.5rem] items-center justify-center gap-1.5 rounded-md px-3 h-8 text-[12px] font-medium transition-colors duration-200 ${
                  active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <t.icon className="h-3.5 w-3.5 shrink-0" />
                {t.label}
                <span
                  className={`inline-grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-semibold tabular-nums transition-colors duration-200 ${
                    active ? "bg-white/20 text-primary-foreground" : "bg-primary/15 text-primary"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Keyed so the panel replays its entrance on every switch — without it
          React reuses the subtree and the content swaps with no motion. */}
      <div key={sub} className="animate-fade-in">
        {sub === "referral" ? (
          <section className="space-y-3 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 stagger">
              <div className="card-hover rounded-lg border border-border bg-card/60 px-4 py-3 transition-all duration-300">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Used a referral code
                </div>
                {usedCode ? (
                  <div className="mt-1.5 space-y-1 text-[12px]">
                    <div>
                      Referred by{" "}
                      <Link
                        to="/contacts/$contactId"
                        params={{ contactId: usedCode.referrerId }}
                        className="font-medium text-primary hover:underline"
                      >
                        {usedCode.referrerName}
                      </Link>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                      <code className="font-mono text-[11px] text-foreground bg-muted/60 border border-border rounded px-1.5 py-0.5">
                        {usedCode.code}
                      </code>
                      {txById.has(usedCode.transactionId) ? (
                        <button
                          type="button"
                          onClick={() => openPeek(usedCode.transactionId)}
                          className="press font-mono text-primary hover:underline"
                        >
                          {usedCode.invoice}
                        </button>
                      ) : (
                        <span className="font-mono">{usedCode.invoice}</span>
                      )}
                      <span>−{formatIDR(usedCode.discountValue)}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {usedCode.seasonName} · {fmtDateTimeEN(usedCode.usedAt)}
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[12px] text-muted-foreground italic">
                    Hasn't used anyone's referral code.
                  </p>
                )}
              </div>

              <div className="card-hover rounded-lg border border-border bg-card/60 px-4 py-3 transition-all duration-300">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Their code
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="font-mono text-[14px] font-semibold tracking-wider text-foreground bg-primary/10 border border-primary/20 rounded px-2 py-0.5">
                    {referralCode ?? "None yet"}
                  </code>
                  {referralCode && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(referralCode);
                        toast.success("Referral code copied");
                      }}
                      title="Copy"
                      className="press icon-pop text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-1.5 text-[12px] text-muted-foreground">
                  Used by <span className="font-semibold text-foreground">{referred.length}</span>{" "}
                  customer
                  {referred.length === 1 ? "" : "s"}
                </div>
              </div>
            </div>

            {referred.length > 0 && (
              <div className="rounded-lg border border-border overflow-x-auto animate-fade-in">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-white">
                      <th className={th}>Used by</th>
                      <th className={th}>Transaction</th>
                      <th className={th}>Order</th>
                      <th className={th}>Used</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border stagger">
                    {referred.map((u) => (
                      <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <Link
                            to="/contacts/$contactId"
                            params={{ contactId: u.referredId }}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            {u.referredName}
                          </Link>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {u.seasonName}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <TransactionCell
                            invoice={u.invoice}
                            date={txById.get(u.transactionId)?.date ?? u.usedAt}
                            disabled={!txById.has(u.transactionId)}
                            onOpen={() => openPeek(u.transactionId)}
                          />
                        </td>
                        <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                          {formatIDR(u.orderValue)}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-muted-foreground whitespace-nowrap">
                          {fmtDateTimeEN(u.usedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-3 animate-fade-in">
            {redemptions.length === 0 ? (
              <p className="text-[12px] text-muted-foreground italic">
                No promo codes redeemed yet.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 stagger">
                  <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Total Redemptions
                    </div>
                    <div className="text-lg font-semibold mt-1">{redemptions.length}</div>
                  </div>
                  <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Total Discount Received
                    </div>
                    <div className="text-lg font-semibold mt-1">{formatIDR(totalDiscount)}</div>
                  </div>
                </div>
                <div className="rounded-lg border border-border overflow-x-auto">
                  {/* w-full, not min-w-full alone: a fixed-layout table with an
                      auto width lets a nowrap cell set the column widths, which
                      is how the benefit took 46% of the row and left the items
                      list wrapping a word at a time. */}
                  <table className="w-full min-w-[640px] table-fixed text-sm">
                    {/* The promo's name and its code sit in one cell and were
                        wrapping; the items list is the longest thing here and
                        had the least room. A benefit is "20% off". */}
                    <colgroup>
                      <col className="w-[24%]" />
                      <col className="w-[17%]" />
                      <col className="w-[26%]" />
                      <col className="w-[15%]" />
                      <col className="w-[18%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-white">
                        <th className={th}>Promo Code</th>
                        <th className={th}>Transaction</th>
                        <th className={th}>Items</th>
                        <th className={th}>Order Total</th>
                        <th className={th}>Benefit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border stagger">
                      {redemptions.map((r) => (
                        <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-medium text-foreground text-xs">{r.promoName}</div>
                            <div className="text-[11px] text-muted-foreground font-mono mt-0.5">
                              {r.promoCode}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <TransactionCell
                              invoice={r.invoice}
                              date={txById.get(r.transactionId)?.date ?? r.redeemedAt}
                              disabled={!txById.has(r.transactionId)}
                              onOpen={() => openPeek(r.transactionId)}
                            />
                          </td>
                          <td className="px-4 py-3 text-[11px] text-muted-foreground max-w-[220px]">
                            {txById
                              .get(r.transactionId)
                              ?.items.map((i) => `${i.qty}× ${i.skuName}`)
                              .join(", ") ?? "Not recorded"}
                          </td>
                          <td className="px-4 py-3 text-left text-xs whitespace-nowrap">
                            {txById.has(r.transactionId)
                              ? formatIDR(txById.get(r.transactionId)?.total ?? 0)
                              : "Not recorded"}
                          </td>
                          <td className="px-4 py-3 text-left text-xs font-medium text-foreground">
                            {benefitFor(r.promoRule, r.discountValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}
      </div>

      {peekTx && <TransactionPeek tx={peekTx} onClose={() => setPeekTx(null)} />}
    </div>
  );
}

function TransactionActivityCard({
  message,
  at,
  contact,
}: {
  message: string;
  at: string;
  contact: Contact;
}) {
  // Parse: "Transaction {invoice} · {brand} · {total} · {status}\n{items}"
  const [header, items] = message.split("\n");
  const parts = header.replace("Transaction ", "").split(" · ");
  const [invoice, brand, total, status] = parts;
  // Same chip the tables use. Its own copy of this map had gone stale: a
  // status it did not recognise came out red, so a finished order read as a
  // cancelled one.
  const statusColor = txStatusBadge(status);
  return (
    <div className="rounded-md border border-border bg-card/60 px-3 py-2.5 mt-1 mb-1 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ShoppingBag className="h-3 w-3 text-emerald-400 shrink-0" />
          <span className="text-xs font-medium text-foreground">{invoice}</span>
          {/* The brand is half of what this row is about, and at 10px it
              read as a footnote to the invoice number. */}
          <span className="text-[11px] text-muted-foreground">· {brand}</span>
        </div>
        <span
          title={txStatusSubtext(status)}
          className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-medium border ${statusColor}`}
        >
          {status}
        </span>
      </div>
      <div className="text-[11px] text-muted-foreground">{items}</div>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">{total}</span>
        {/* Where it was rung up, then when. A counter's code, or ARMA where
            the customer bought through the chat instead. */}
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {/* Same sentence the tables put on their code, so a reader who has
              not learnt the counters gets the name wherever they meet it. */}
          <span
            title={purchaseOriginTitle(purchaseCodeOf(contact, invoice))}
            className="font-medium tabular-nums text-foreground/70"
          >
            {purchaseCodeOf(contact, invoice)}
          </span>
          <span aria-hidden className="h-2.5 w-px bg-border" />
          {formatTime(at)}
        </span>
      </div>
    </div>
  );
}

/* ============================== RIGHT PANEL ============================== */

function RightPanel({
  contact,
  labels,
  lists,
  customProps,
  baRecord,
  onUpdateField,
  onToggleLabel,
  onCreateLabel,
  onToggleList,
  onCreateList,
  onToggleBrand,
  onSetCustomProperty,
}: {
  contact: Contact;
  labels: ContactLabel[];
  lists: { id: string; name: string }[];
  customProps: ContactProperty[];
  baRecord: BA | undefined;
  onUpdateField: <K extends keyof Contact>(key: K, value: Contact[K], label: string) => void;
  onToggleLabel: (id: string) => void;
  onCreateLabel: (name: string) => void;
  onToggleList: (id: string) => void;
  onCreateList: (name: string) => void;
  onToggleBrand: (brandId: string) => void;
  onSetCustomProperty: (key: string, value: unknown, displayName: string) => void;
}) {
  // City is read off the customer's latest order, so the panel needs the
  // same transaction list the Contacts table reads it from.
  const { transactions } = useTransactionsStore();
  const city = cityOf(contact, transactions);
  const editGate = usePermission("contacts-edit");
  const canSeePhone = useCan("contacts.phone");
  const { brands } = useSkuStore();
  const baEditGate = usePermission("ba-edit");
  const baPasswordGate = usePermission("ba-password");
  const [revealed, setRevealed] = useState(false);
  const [movingLeader, setMovingLeader] = useState(false);
  const [editingBa, setEditingBa] = useState(false);
  const [resettingBa, setResettingBa] = useState(false);
  return (
    <div className="p-4 space-y-6">
      {baRecord && (
        <RightSection
          title="BA Login Credentials"
          action={
            <button
              type="button"
              onClick={() => baEditGate.allowed && setEditingBa(true)}
              disabled={!baEditGate.allowed}
              title={baEditGate.allowed ? undefined : baEditGate.reason}
              className="press inline-flex items-center gap-1 rounded border border-border bg-card/60 px-2 h-6 text-[11px] font-medium hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-card/60 transition-colors duration-150"
            >
              <Pencil className="h-3 w-3" /> Edit
            </button>
          }
        >
          <div className="space-y-2.5">
            <FieldRow icon={<User2 className="h-3.5 w-3.5" />} label="Leader">
              <div className="flex items-center gap-1.5 px-2 py-1">
                <span className="text-xs text-foreground/90">{baRecord.leader || "Not set"}</span>
                <button
                  type="button"
                  onClick={() => baEditGate.allowed && setMovingLeader(true)}
                  disabled={!baEditGate.allowed}
                  title={baEditGate.allowed ? "Move to another Leader" : baEditGate.reason}
                  aria-label="Move to another Leader"
                  className="press text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </FieldRow>
            <FieldRow icon={<KeyRound className="h-3.5 w-3.5" />} label="Password">
              <div className="flex items-center gap-1.5 px-2 py-1">
                <code className="font-mono text-xs text-foreground/90">
                  {revealed ? baRecord.password : "••••••••••••"}
                </code>
                <button
                  onClick={() => baPasswordGate.allowed && setRevealed((r) => !r)}
                  disabled={!baPasswordGate.allowed}
                  className="text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title={
                    baPasswordGate.allowed
                      ? revealed
                        ? "Hide password"
                        : "Show password"
                      : baPasswordGate.reason
                  }
                >
                  {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
                {revealed && baPasswordGate.allowed && (
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(baRecord.password);
                      toast.success("Password copied");
                    }}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                    title="Copy"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => baEditGate.allowed && setResettingBa(true)}
                  disabled={!baEditGate.allowed}
                  className="text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title={baEditGate.allowed ? "Reset password" : baEditGate.reason}
                  aria-label="Reset password"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </FieldRow>
          </div>
          {editingBa && (
            <BAForm
              initial={baRecord}
              onClose={() => setEditingBa(false)}
              onSubmit={(input, id) => {
                if (id) baStore.update(id, input);
                toast.success("BA account updated");
                setEditingBa(false);
              }}
            />
          )}
          {resettingBa && (
            <ResetPasswordDialog ba={baRecord} onClose={() => setResettingBa(false)} />
          )}
          {movingLeader && (
            <MoveLeaderModal
              ba={baRecord}
              onClose={() => setMovingLeader(false)}
              onMove={(to) => {
                baStore.update(baRecord.id, { leader: to });
                toast.success(`${baRecord.name} now reports to ${to}`);
                setMovingLeader(false);
              }}
            />
          )}
        </RightSection>
      )}

      <RightSection title="Contact Information">
        <div className="space-y-2.5">
          {/* The list masks this number, so the panel behind it has to as
              well, or the mask is one click from being useless. A role that
              cannot read the number cannot edit it either: editing shows
              you the thing you are editing. */}
          <FieldRow icon={<Phone className="h-3.5 w-3.5" />} label="Phone">
            {canSeePhone ? (
              <InlineText
                value={contact.phone}
                onCommit={(v) => onUpdateField("phone", v, "phone")}
                type="tel"
                placeholder="Add phone"
                className="text-xs"
              />
            ) : (
              <span
                className="px-2 py-1 text-xs tabular-nums text-muted-foreground"
                title="Only a Super Admin can read a full WhatsApp number."
              >
                {maskPhone(contact.phone)}
              </span>
            )}
          </FieldRow>
          <FieldRow icon={<MessageCircle className="h-3.5 w-3.5" />} label="Channel">
            <div className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-foreground/90">
              <ChannelIcon channel={contact.channel} className="h-3.5 w-3.5" />
              <span className="capitalize">{contact.channel}</span>
            </div>
          </FieldRow>
          {!LITE_MODE && contact.referralCode && (
            <FieldRow icon={<Share2 className="h-3.5 w-3.5" />} label="Referral">
              <div className="flex items-center gap-1.5 px-2 py-1">
                <code className="font-mono text-xs font-semibold tracking-wide text-foreground bg-primary/10 border border-primary/20 rounded px-1.5 py-0.5">
                  {contact.referralCode}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(contact.referralCode ?? "");
                    toast.success("Referral code copied");
                  }}
                  className="press icon-pop text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy referral code"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </FieldRow>
          )}
          {/* Counted from the first chat with ARMA, same reading as the
              Contacts table so the two never disagree. */}
          {memberAgeLabel(contact) && (
            <FieldRow icon={<CalendarClock className="h-3.5 w-3.5" />} label="Member Age">
              {/* The date and the chip each stay whole; when they do not fit
                  side by side the chip drops to its own line rather than both
                  of them breaking mid-word. */}
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 px-2 py-1">
                <span className="whitespace-nowrap text-xs tabular-nums text-foreground/90">
                  {memberAgeLabel(contact)}
                </span>
                {isNewMember(contact) && (
                  <span
                    title={`New for their first ${NEW_MEMBER_DAYS} days.`}
                    className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 text-[12px] font-medium leading-none text-emerald-700"
                  >
                    New
                  </span>
                )}
              </div>
            </FieldRow>
          )}
          <FieldRow icon={<MapPin className="h-3.5 w-3.5" />} label="City">
            <span className="px-2 py-1 text-xs text-foreground/90">
              {city ?? <span className="text-muted-foreground">No order yet</span>}
            </span>
          </FieldRow>
        </div>
      </RightSection>

      {/* A section of its own rather than a field row: a customer who shops
          two or three counters outgrows the 92px label column, and the list
          is as much a fact about them as the brands they buy. Read-only —
          a counter is where the orders were rung up, not a choice. */}
      <RightSection title="Store">
        <div className="flex flex-wrap gap-1.5">
          {/* The code, not the mall: it is what the receipt prints and what
              the incoming POS rows will carry. The name is on hover, so the
              counter is still identifiable without reading a key. */}
          {storesOf(contact).map((st) => (
            <span
              key={st}
              title={st}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-primary"
            >
              {STORE_CODES[st]}
            </span>
          ))}
        </div>
      </RightSection>

      <RightSection title="Labels">
        <LabelSelector
          locked={!editGate.allowed}
          lockReason={editGate.reason}
          labels={labels}
          selectedIds={contact.labelIds}
          onToggle={onToggleLabel}
          onCreate={onCreateLabel}
        />
      </RightSection>

      <RightSection title="Brands">
        <div className="flex flex-wrap gap-1.5 mb-2">
          {(contact.brandIds ?? []).length === 0 && (
            // A BA is assigned the brands they sell; a customer's brands are
            // the ones they actually bought. Same list, two different facts.
            <span className="text-[11px] text-muted-foreground">
              {contact.labelIds.includes("lb-ba") ? "No brands assigned" : "No brands purchased"}
            </span>
          )}
          {(contact.brandIds ?? []).map((bid) => {
            const brand = brands.find((b) => b.id === bid);
            return brand ? (
              <span
                key={bid}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary"
              >
                {brand.name}
                <button
                  onClick={() => onToggleBrand(bid)}
                  className="inline-flex items-center justify-center h-3.5 w-3.5 rounded-full hover:bg-primary/20 text-primary/60 hover:text-primary transition-colors"
                  aria-label={`Remove ${brand.name}`}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ) : null;
          })}
        </div>
        <div className="flex flex-wrap gap-1">
          {brands
            .filter((b) => !(contact.brandIds ?? []).includes(b.id))
            .map((b) => (
              <button
                key={b.id}
                onClick={() => onToggleBrand(b.id)}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2 py-0.5 text-[12px] text-muted-foreground hover:text-foreground hover:border-primary/30 hover:bg-primary/5 transition-colors"
              >
                + {b.name}
              </button>
            ))}
        </div>
      </RightSection>

      <RightSection title="Audience">
        <ListSelector
          locked={!editGate.allowed}
          lockReason={editGate.reason}
          lists={lists}
          selectedIds={contact.listIds}
          onToggle={onToggleList}
          onCreate={onCreateList}
        />
      </RightSection>
    </div>
  );
}

/* ── Moving one BA to another Leader ──────────────────────────────────────
 * Opened from the Leader row on a BA's record. The roster is every Leader the
 * BA records name, six to a row and three rows to a page, so the modal is a
 * fixed size however many Leaders a workspace has. Past eighteen you search
 * or page rather than scroll. */

const LEADER_COLUMNS = 6;
const LEADER_ROWS = 3;
const LEADER_PAGE_SIZE = LEADER_COLUMNS * LEADER_ROWS;
/** Card width the modal is sized against, in px. */
const LEADER_CARD_WIDTH = 136;

function MoveLeaderModal({
  ba,
  onClose,
  onMove,
}: {
  ba: BA;
  onClose: () => void;
  onMove: (to: string) => void;
}) {
  useEscapeKey(true, onClose);
  const { bas } = useBaStore();
  const [picked, setPicked] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");

  const leaders = useMemo(() => {
    const counts = new Map<string, number>();
    bas.forEach((b) => b.leader && counts.set(b.leader, (counts.get(b.leader) ?? 0) + 1));
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bas]);

  const matched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? leaders.filter((l) => l.name.toLowerCase().includes(q)) : leaders;
  }, [leaders, query]);

  // A narrowed search can strand the viewer on a page that no longer exists.
  useEffect(() => {
    setPage(1);
  }, [query]);

  // Six to a row is a cap, not a quota: a workspace with three Leaders should
  // get a modal three cards wide, not six columns with half of them empty.
  const columns = Math.min(LEADER_COLUMNS, Math.max(1, leaders.length));
  const modalMaxWidth = 32 + columns * LEADER_CARD_WIDTH + (columns - 1) * 10;

  const pageCount = Math.max(1, Math.ceil(matched.length / LEADER_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = matched.slice((current - 1) * LEADER_PAGE_SIZE, current * LEADER_PAGE_SIZE);

  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/60 backdrop-blur-sm p-4 modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: modalMaxWidth }}
        className="flex max-h-[85vh] w-full flex-col rounded-xl border border-border bg-popover shadow-xl modal-content"
      >
        <div className="px-5 py-4 border-b border-border">
          <h3 className="text-sm font-semibold">Move to Another Leader</h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {ba.name} reports to{" "}
            <span className="font-medium text-foreground">{ba.leader || "nobody"}</span>. Pick who
            takes them on.
          </p>
          <div className="relative mt-3">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Leaders by name…"
              aria-label="Search Leaders by name"
              className="h-9 w-full rounded-md border border-border bg-card pl-8 pr-3 text-sm transition-shadow focus:outline-none focus:ring-1 focus:ring-primary/40"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto scl-scroll p-4">
          {rows.length === 0 && (
            <p className="py-8 text-center text-[13px] text-muted-foreground">
              No Leader matches “{query.trim()}”.
            </p>
          )}
          <div
            className="grid gap-2.5"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${LEADER_CARD_WIDTH - 6}px, 1fr))`,
            }}
          >
            {rows.map((l) => {
              const isCurrent = l.name === ba.leader;
              const isPicked = picked === l.name;
              return (
                <button
                  key={l.name}
                  type="button"
                  disabled={isCurrent}
                  onClick={() => setPicked(l.name)}
                  title={isCurrent ? "Already their Leader" : undefined}
                  className={`press flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-center transition-colors duration-150 ${
                    isPicked
                      ? "border-primary bg-primary/10"
                      : "border-border bg-card/60 hover:bg-card"
                  } disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-card/60`}
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary/40 to-primary/0 text-[11px] font-semibold">
                    {l.name
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <span className="min-w-0 w-full">
                    <span className="block text-[13px] font-medium leading-tight">{l.name}</span>
                    <span className="mt-0.5 block text-[12px] leading-tight text-muted-foreground">
                      {l.count} BA{l.count === 1 ? "" : "s"}
                      {isCurrent ? " · current" : ""}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3">
          {pageCount > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={current === 1}
                aria-label="Previous page"
                className="press grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="text-[12px] text-muted-foreground tabular-nums">
                Page {current} of {pageCount}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                disabled={current === pageCount}
                aria-label="Next page"
                className="press grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={onClose}
              className="press h-9 rounded-md border border-border px-3 text-[14px] hover:bg-gray-50 transition-colors duration-150"
            >
              Cancel
            </button>
            <button
              onClick={() => picked && onMove(picked)}
              disabled={!picked}
              className="press h-9 rounded-md bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150"
            >
              {picked ? `Move to ${picked}` : "Move"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function RightSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{title}</div>
        {action}
      </div>
      {children}
    </div>
  );
}

function FieldRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] items-start gap-2">
      {/* py-1 and leading-4 give the label the same first-line box as the
          value beside it, so a one-line row still reads as aligned while a
          value that wraps keeps its label at the top. */}
      <div className="py-1 text-[11px] leading-4 text-muted-foreground inline-flex items-center gap-1.5 whitespace-nowrap">
        {icon}
        {label}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function PropertyField({
  property,
  value,
  onChange,
}: {
  property: ContactProperty;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const inputCls =
    "h-8 w-full rounded-md border border-white/10 bg-white px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/30";
  return (
    <div>
      <div className="text-[10px] text-muted-foreground mb-1">{property.name}</div>
      {(() => {
        switch (property.type) {
          case "multiline":
            return <DraftTextarea value={(value as string) ?? ""} onCommit={(v) => onChange(v)} />;
          case "number":
            return (
              <DraftInput
                value={value == null ? "" : String(value)}
                type="number"
                className={inputCls}
                onCommit={(v) => onChange(v === "" ? "" : Number(v))}
              />
            );
          case "boolean":
            return <Toggle checked={!!value} onChange={onChange} label={property.name} />;
          case "select":
            return (
              <select
                value={(value as string) ?? ""}
                onChange={(e) => onChange(e.target.value)}
                className={inputCls}
              >
                <option value="">Not set</option>
                {(property.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            );
          case "multiselect": {
            const selected = Array.isArray(value) ? (value as string[]) : [];
            return (
              <div className="flex flex-wrap gap-1">
                {(property.options ?? []).map((o) => {
                  const on = selected.includes(o);
                  return (
                    <button
                      type="button"
                      key={o}
                      onClick={() =>
                        onChange(on ? selected.filter((x) => x !== o) : [...selected, o])
                      }
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] ${
                        on
                          ? "border-primary/60 bg-primary/15 text-foreground"
                          : "border-white/10 bg-white text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
            );
          }
          case "date":
            return (
              <input
                type="date"
                value={(value as string) ?? ""}
                onChange={(e) => onChange(e.target.value)}
                className={`${inputCls} scl-date-input`}
              />
            );
          default:
            return (
              <DraftInput
                value={(value as string) ?? ""}
                type={
                  property.type === "email"
                    ? "email"
                    : property.type === "phone"
                      ? "tel"
                      : property.type === "url"
                        ? "url"
                        : "text"
                }
                className={inputCls}
                onCommit={(v) => onChange(v)}
              />
            );
        }
      })()}
    </div>
  );
}

function DraftInput({
  value,
  onCommit,
  type = "text",
  className = "",
}: {
  value: string;
  onCommit: (v: string) => void;
  type?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <input
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}

function DraftTextarea({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <textarea
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setDraft(value);
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
      rows={2}
      className="w-full rounded-md border border-white/10 bg-white px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/30 resize-none"
    />
  );
}

/* ============================== SELECTORS ============================== */

function LabelSelector({
  labels,
  selectedIds,
  onToggle,
  onCreate,
  locked,
  lockReason,
}: {
  labels: ContactLabel[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onCreate: (name: string) => void;
  locked?: boolean;
  lockReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const filtered = labels.filter((l) => l.name.toLowerCase().includes(search.toLowerCase()));
  const exact = labels.some((l) => l.name.toLowerCase() === search.trim().toLowerCase());
  const canCreate = search.trim().length > 0 && !exact;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = labels.filter((l) => selectedIds.includes(l.id));

  return (
    <div className="relative" ref={wrapRef}>
      <div className="flex flex-wrap gap-1 mb-1.5">
        {selected.map((l) => (
          <span
            key={l.id}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[12px] ${labelChipClass(l.color)}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${labelDotClass(l.color)}`} />
            {l.name}
            <button
              type="button"
              onClick={() => onToggle(l.id)}
              className="text-muted-foreground hover:text-foreground ml-0.5 transition-colors duration-150"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        ))}
      </div>
      <button
        type="button"
        onClick={() => !locked && setOpen((v) => !v)}
        disabled={locked}
        title={locked ? lockReason : undefined}
        className="w-full inline-flex items-center justify-between gap-1.5 rounded-md border border-white/10 bg-white px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition-colors duration-150"
      >
        <span className="inline-flex items-center gap-1">
          <Plus className="h-3 w-3" /> Add label
        </span>
        <ChevronDown
          className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="animate-scale-in origin-top absolute left-0 right-0 top-full z-50 mt-1 rounded-md border border-white/10 bg-popover shadow-xl overflow-hidden">
          <div className="p-1.5 border-b border-border">
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canCreate) {
                  onCreate(search.trim());
                  setSearch("");
                }
              }}
              placeholder="Search or create label…"
              className="h-7 w-full rounded border border-white/10 bg-white px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/30"
            />
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            {filtered.map((l) => {
              const on = selectedIds.includes(l.id);
              return (
                <button
                  type="button"
                  key={l.id}
                  onClick={() => onToggle(l.id)}
                  className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 transition-colors duration-150"
                >
                  <span className={`h-2 w-2 rounded-full ${labelDotClass(l.color)}`} />
                  <span className="flex-1">{l.name}</span>
                  {on && <Check className="h-3 w-3 text-primary" />}
                </button>
              );
            })}
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  onCreate(search.trim());
                  setSearch("");
                }}
                className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 border-t border-border mt-1 pt-2 transition-colors duration-150"
              >
                <Plus className="h-3 w-3 text-primary" />
                Create <span className="font-medium text-foreground">"{search.trim()}"</span>
              </button>
            )}
            {filtered.length === 0 && !canCreate && (
              <div className="px-2 py-3 text-[11px] text-muted-foreground text-center">
                No labels
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ListSelector({
  lists,
  selectedIds,
  onToggle,
  onCreate,
  locked,
  lockReason,
}: {
  lists: { id: string; name: string }[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onCreate: (name: string) => void;
  locked?: boolean;
  lockReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const filtered = lists.filter((l) => l.name.toLowerCase().includes(search.toLowerCase()));
  const exact = lists.some((l) => l.name.toLowerCase() === search.trim().toLowerCase());
  const canCreate = search.trim().length > 0 && !exact;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = lists.filter((l) => selectedIds.includes(l.id));

  return (
    <div className="relative" ref={wrapRef}>
      <div className="flex flex-wrap gap-1 mb-1.5">
        {selected.map((l) => (
          <span
            key={l.id}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-1.5 py-0.5 text-[12px] text-foreground/80"
          >
            <span className="h-1.5 w-1.5 rounded-sm bg-primary/70" />
            {l.name}
            <button
              type="button"
              onClick={() => onToggle(l.id)}
              className="text-muted-foreground hover:text-foreground ml-0.5 transition-colors duration-150"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        ))}
      </div>
      <button
        type="button"
        onClick={() => !locked && setOpen((v) => !v)}
        disabled={locked}
        title={locked ? lockReason : undefined}
        className="w-full inline-flex items-center justify-between gap-1.5 rounded-md border border-white/10 bg-white px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition-colors duration-150"
      >
        <span className="inline-flex items-center gap-1">
          <Plus className="h-3 w-3" /> Add to list
        </span>
        <ChevronDown
          className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="animate-scale-in origin-top absolute left-0 right-0 top-full z-50 mt-1 rounded-md border border-white/10 bg-popover shadow-xl overflow-hidden">
          <div className="p-1.5 border-b border-border">
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canCreate) {
                  onCreate(search.trim());
                  setSearch("");
                }
              }}
              placeholder="Search or create list…"
              className="h-7 w-full rounded border border-white/10 bg-white px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/30"
            />
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            {filtered.map((l) => {
              const on = selectedIds.includes(l.id);
              return (
                <button
                  type="button"
                  key={l.id}
                  onClick={() => onToggle(l.id)}
                  className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 transition-colors duration-150"
                >
                  <span className="h-2 w-2 rounded-sm bg-primary/70" />
                  <span className="flex-1">{l.name}</span>
                  {on && <Check className="h-3 w-3 text-primary" />}
                </button>
              );
            })}
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  onCreate(search.trim());
                  setSearch("");
                }}
                className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-50 inline-flex items-center gap-2 border-t border-border mt-1 pt-2 transition-colors duration-150"
              >
                <Plus className="h-3 w-3 text-primary" />
                Create <span className="font-medium text-foreground">"{search.trim()}"</span>
              </button>
            )}
            {filtered.length === 0 && !canCreate && (
              <div className="px-2 py-3 text-[11px] text-muted-foreground text-center">
                No lists
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================== UTIL ============================== */

function formatDate(iso: string) {
  try {
    return fmtDateEN(iso);
  } catch {
    return iso;
  }
}

function formatTime(iso: string) {
  try {
    return fmtDateTimeEN(iso);
  } catch {
    return iso;
  }
}

function groupByDay(activities: ContactActivity[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today.getTime() - 86400000);
  const map = new Map<string, { key: string; label: string; items: ContactActivity[] }>();
  for (const a of activities) {
    const d = new Date(a.at);
    d.setHours(0, 0, 0, 0);
    const key = d.toISOString();
    let label: string;
    if (d.getTime() === today.getTime()) label = "Today";
    else if (d.getTime() === yesterday.getTime()) label = "Yesterday";
    else label = formatDate(a.at);
    if (!map.has(key)) map.set(key, { key, label, items: [] });
    map.get(key)!.items.push(a);
  }
  return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b === "") return true;
  if (b == null && a === "") return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => v === b[i]);
  }
  return false;
}

function displayValue(v: unknown): string {
  if (v == null || v === "") return "Not set";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.length === 0 ? "None" : v.join(", ");
  return String(v);
}
