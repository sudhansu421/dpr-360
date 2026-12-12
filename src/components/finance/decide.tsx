import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/domain/errors";
import { invalidateFinance } from "@/lib/finance-data";

async function decide(id: string, decision: "approved" | "returned", note?: string) {
  const { error } = await supabase.rpc("decide_payment", {
    p_payment_id: id,
    p_decision: decision,
    ...(note ? { p_note: note } : {}),
  });
  if (error) throw error;
}

/** Approve a payment, then refresh every list and balance it touches. */
export function useApprovePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => decide(id, "approved"),
    onSuccess: async () => {
      toast.success("Payment approved.");
      await invalidateFinance(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
}

export function SendBackPaymentDialog({
  id,
  label,
  onClose,
}: {
  id: string;
  label: string;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: () => decide(id, "returned", note.trim()),
    onSuccess: async () => {
      toast.success(`${label} sent back.`);
      await invalidateFinance(queryClient);
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send {label} back</DialogTitle>
          <DialogDescription>
            Say what needs to change. The person who entered it sees this note. If it was posted to
            the cash book, that entry is removed.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={4}
          value={note}
          maxLength={1000}
          autoFocus
          aria-label="What needs to change"
          onChange={(e) => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => send.mutate()} disabled={send.isPending || note.trim() === ""}>
            Send back
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
