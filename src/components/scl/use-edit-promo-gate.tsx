import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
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
import { getPromoStatus, promoStore, type PromoCode } from "./promo-store";

/**
 * Editing a promo that is live.
 *
 * A running code is out in the world: it is printed in a broadcast, sitting
 * in someone's chat, about to be typed at checkout. Changing what it gives
 * away underneath that is how a customer is told one thing and charged
 * another, so a live promo is stopped first and edited second.
 *
 * Only a live one. A scheduled promo has not started, an expired one is
 * over and a deactivated one is already off — none of them is being used
 * while the form is open, so none of them asks anything.
 *
 * The dialog does the stopping itself rather than sending the reader away
 * to find the switch: the answer to "deactivate first" is one click, and
 * the promo is deactivated and open for editing by the time they look up.
 */
export function useEditPromoGate() {
  const navigate = useNavigate();
  const [blocked, setBlocked] = useState<PromoCode | null>(null);

  const openEditor = (promoId: string) =>
    navigate({ to: "/promo-codes/edit/$promoId", params: { promoId } });

  /** Call this where an Edit control used to navigate. */
  const requestEdit = (promo: PromoCode) => {
    if (getPromoStatus(promo) === "active") {
      setBlocked(promo);
      return;
    }
    void openEditor(promo.id);
  };

  const dialog = (
    <AlertDialog open={!!blocked} onOpenChange={(open) => !open && setBlocked(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Deactivate before editing</AlertDialogTitle>
          <AlertDialogDescription>
            {blocked &&
              `"${blocked.name}" (${blocked.code}) is live, so customers can redeem it right now. Deactivating stops the code working, and you can edit it straight after. Activate it again when you're done.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Leave It Running</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (!blocked) return;
              promoStore.setActivation(blocked.id, "inactive");
              toast.success(`"${blocked.name}" deactivated`, {
                description: "The code stops working now. Activate it again when you're done.",
              });
              const id = blocked.id;
              setBlocked(null);
              void openEditor(id);
            }}
          >
            Deactivate & Edit
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { requestEdit, dialog };
}
