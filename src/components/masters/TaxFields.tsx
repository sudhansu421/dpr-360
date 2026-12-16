import { useMemo, useState } from "react";

import { MasterPicker } from "@/components/masters/MasterPicker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkTaxIds, isValidGstin, normalizeTaxId, type TaxIdProblems } from "@/lib/domain/gst";
import { useStateCodeOf, type State } from "@/lib/master-data";

export interface TaxFieldValues {
  gstin: string;
  pan: string;
  state_id: string;
}

/**
 * GSTIN / PAN / State checks for a card being edited. `saved` is the record
 * as stored (null for a new one), so an older value that wasn't changed only
 * warns. "Pick a state" shows after the first save attempt (`markTried`).
 */
export function useTaxIdChecks(
  form: TaxFieldValues,
  saved: { gstin: string | null; pan: string | null; state_id: string | null } | null,
  /** Name of another record of the same kind with this GSTIN, if any. */
  gstinTakenBy?: (gstin: string) => string | undefined,
) {
  const { codeOf, states } = useStateCodeOf();
  const [tried, setTried] = useState(false);
  const problems = useMemo(
    () =>
      checkTaxIds(
        { gstin: form.gstin, pan: form.pan, stateId: form.state_id },
        codeOf,
        saved
          ? { gstin: saved.gstin ?? "", pan: saved.pan ?? "", stateId: saved.state_id ?? "" }
          : undefined,
        gstinTakenBy,
      ),
    // codeOf is rebuilt each render; the states list is what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.gstin, form.pan, form.state_id, saved, states, gstinTakenBy],
  );
  const { stateId: _stateId, ...formatErrors } = problems.errors;
  const shown: TaxIdProblems = tried ? problems : { ...problems, errors: formatErrors };
  return {
    problems,
    shown,
    states,
    /** The first error that must be fixed before saving, if any. */
    firstError: Object.values(problems.errors).find(Boolean),
    markTried: () => setTried(true),
  };
}

/**
 * State (from the state master), GSTIN and PAN for a vendor or customer card.
 * A valid GSTIN fills an empty PAN and an empty State, like the GST portal
 * would: both are part of the number.
 */
export function TaxFields({
  idPrefix,
  value,
  onChange,
  problems,
  states,
}: {
  idPrefix: string;
  value: TaxFieldValues;
  onChange: (patch: Partial<TaxFieldValues>) => void;
  problems: TaxIdProblems;
  states: State[];
}) {
  const message = (key: "gstin" | "pan" | "stateId") => {
    const error = problems.errors[key];
    const warning = problems.warnings[key];
    if (error) return <p className="text-xs text-destructive">{error}</p>;
    if (warning) return <p className="text-xs text-amber-600 dark:text-amber-500">{warning}</p>;
    return null;
  };

  const onGstin = (raw: string) => {
    const gstin = normalizeTaxId(raw);
    const patch: Partial<TaxFieldValues> = { gstin };
    if (isValidGstin(gstin)) {
      if (!normalizeTaxId(value.pan)) patch.pan = gstin.slice(2, 12);
      if (!value.state_id) {
        const st = states.find((s) => s.is_active && s.gst_code === gstin.slice(0, 2));
        if (st) patch.state_id = st.id;
      }
    }
    onChange(patch);
  };

  return (
    <>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-state`}>State *</Label>
        <MasterPicker
          kind="state"
          id={`${idPrefix}-state`}
          value={value.state_id}
          onChange={(id) => onChange({ state_id: id })}
          placeholder="Pick a state"
          invalid={Boolean(problems.errors.stateId)}
        />
        {message("stateId")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-gstin`}>GSTIN</Label>
        <Input
          id={`${idPrefix}-gstin`}
          maxLength={20}
          className="font-mono uppercase"
          placeholder="21ABCPM1234F1ZF"
          aria-invalid={Boolean(problems.errors.gstin)}
          value={value.gstin}
          onChange={(e) => onGstin(e.target.value)}
        />
        {message("gstin")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-pan`}>PAN</Label>
        <Input
          id={`${idPrefix}-pan`}
          maxLength={12}
          className="font-mono uppercase"
          placeholder="ABCPM1234F"
          aria-invalid={Boolean(problems.errors.pan)}
          value={value.pan}
          onChange={(e) => onChange({ pan: normalizeTaxId(e.target.value) })}
        />
        {message("pan")}
      </div>
    </>
  );
}
