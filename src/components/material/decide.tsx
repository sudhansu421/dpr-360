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
import { invalidateMaterial } from "@/lib/material-data";

export type DocKind = "mr" | "po";
const NAME: Record<DocKind, string> = { mr: "Request", po: "PO" };

async function decide(kind: DocKind, id: string, decision: "approved" | "returned", note?: string) {
  const extra = note ? { p_note: note } : {};
  const { error } =
    kind === "mr"
      ? await supabase.rpc("decide_mr", { p_mr_id: id, p_decision: decision, ...extra })
      : await supabase.rpc("decide_po", { p_po_id: id, p_decision: decision, ...extra });
  if (error) throw error;
}

/** Approve a material request or PO, then refresh every list that shows it. */
export function useApprove(kind: DocKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => decide(kind, id, "approved"),
    onSuccess: async () => {
      toast.success(`${NAME[kind]} approved.`);
      await invalidateMaterial(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
}

export function SendBackDialog({
  kind,
  id,
  label,
  onClose,
}: {
  kind: DocKind;
  id: string;
  label: string;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: () => decide(kind, id, "returned", note.trim()),
    onSuccess: async () => {
      toast.success(`${label} sent back.`);
      await invalidateMaterial(queryClient);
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
            Say what needs to change. The author sees this note.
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
