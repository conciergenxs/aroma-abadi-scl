import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { AppShell } from "@/components/scl/app-shell";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getPromoStatus, promoStore, usePromoStore } from "@/components/scl/promo-store";
import {
  PromoFormFields,
  PromoFormActionBar,
  promoFormFromExisting,
  promoFormToPayload,
  validatePromoForm,
  type PromoFormState,
} from "@/components/scl/promo-form-fields";

export const Route = createFileRoute("/promo-codes/edit/$promoId")({
  head: () => ({ meta: [{ title: "Edit Promo Code — SCL" }] }),
  component: EditPromoCodePage,
});

function EditPromoCodePage() {
  const { promoId } = useParams({ from: "/promo-codes/edit/$promoId" });
  const navigate = useNavigate();
  const { promos, loaded } = usePromoStore();
  const promo = promos.find((p) => p.id === promoId);
  const [form, setForm] = useState<PromoFormState | null>(() =>
    promo ? promoFormFromExisting(promo) : null,
  );
  // `promos` loads from localStorage a tick after mount (see usePromoStore),
  // so on a fresh page load `promo` can still be undefined when the lazy
  // initializer above runs, leaving `form` stuck at null forever — even
  // once `promo` resolves on a later render. Adopt it the first time it
  // becomes available, but only once, so this doesn't clobber in-progress
  // edits if the store updates again afterward for an unrelated reason.
  const adoptedRef = useRef(false);
  useEffect(() => {
    if (adoptedRef.current || !loaded || !promo) return;
    adoptedRef.current = true;
    setForm(promoFormFromExisting(promo));
  }, [loaded, promo]);

  if (!promo || !form) {
    return (
      <AppShell backTo="/promo-codes" title="Edit Promo Code">
        <div className="flex flex-col items-center justify-center py-24 text-sm text-muted-foreground gap-3">
          <div>Promo code not found.</div>
        </div>
      </AppShell>
    );
  }

  const detailPath = `/promo-codes/${promo.id}`;

  // The dialogs on the list and the detail page stop a live promo being
  // opened for editing, but a URL is a door too. Without this the rule
  // would be a thing the buttons say rather than a thing that holds.
  if (getPromoStatus(promo) === "active") {
    return (
      <AppShell backTo={detailPath} title={`Edit — ${promo.code}`}>
        <div className="mx-auto mt-10 max-w-md rounded-xl border border-border bg-card/60 p-6 text-center">
          <h2 className="text-base font-semibold">Deactivate before editing</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            “{promo.name}” is live, so customers can redeem it right now. Deactivating stops the
            code working, and you can edit it straight after. Activate it again when you&apos;re
            done.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => navigate({ to: detailPath })}
              className="press inline-flex h-9 items-center rounded-md border border-border px-4 text-[14px] font-medium hover:bg-muted transition-colors duration-150"
            >
              Leave It Running
            </button>
            <button
              type="button"
              onClick={() => {
                promoStore.setActivation(promo.id, "inactive");
                toast.success(`"${promo.name}" deactivated`, {
                  description: "The code stops working now. Activate it again when you're done.",
                });
              }}
              className="press inline-flex h-9 items-center rounded-md bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 transition-colors duration-150"
            >
              Deactivate &amp; Edit
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  const handleSave = () => {
    const error = validatePromoForm(form, promos, promo.id);
    if (error) {
      toast.error(error);
      return;
    }
    promoStore.updatePromo(promo.id, promoFormToPayload(form));
    toast.success("Promo code updated");
    navigate({ to: "/promo-codes/$promoId", params: { promoId: promo.id } });
  };

  return (
    <AppShell backTo={detailPath} title={`Edit — ${promo.code}`} noPadding>
      <div className="min-h-full flex flex-col">
        <div className="flex-1 p-6 pb-[60px]">
          <PromoFormFields form={form} setForm={setForm} />
        </div>
        <PromoFormActionBar
          onCancel={() => navigate({ to: "/promo-codes/$promoId", params: { promoId: promo.id } })}
          onSubmit={handleSave}
          submitLabel="Save Changes"
          disabled={!!validatePromoForm(form, promos, promo.id)}
          reason={validatePromoForm(form, promos, promo.id)}
        />
      </div>
    </AppShell>
  );
}
