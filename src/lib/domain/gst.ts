/**
 * GSTIN and PAN checks for vendors and customers, following the GST
 * portal's format. The database runs the same checks
 * (database/phase-9-gst-states.sql); these let users see problems as they
 * type.
 *
 *   PAN    AAAAA9999A. The 4th letter is the holder type.
 *   GSTIN  2-digit state code, the holder's PAN, entity number (1-9, A-Z),
 *          the letter Z, and a check character (base-36 Luhn checksum).
 */

/** Uppercases and strips spaces, the way GSTIN and PAN are usually typed in. */
export function normalizeTaxId(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, "").toUpperCase();
}

/** 4th character of a PAN: who holds it. */
export const PAN_HOLDER_TYPES: Record<string, string> = {
  P: "Individual",
  C: "Company",
  H: "Hindu Undivided Family",
  F: "Firm / LLP",
  A: "Association of Persons",
  T: "Trust",
  B: "Body of Individuals",
  L: "Local Authority",
  J: "Artificial Juridical Person",
  G: "Government",
  K: "Krish (Trust Krish)",
};

const PAN_RE = /^[A-Z]{3}[ABCFGHJLPTK][A-Z][0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function isValidPan(pan: string) {
  return PAN_RE.test(pan);
}

/** The check character for the first 14 characters of a GSTIN, or null if they can't be read. */
export function gstinCheckChar(first14: string): string | null {
  if (first14.length < 14) return null;
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const v = ALPHABET.indexOf(first14[i]!);
    if (v < 0) return null;
    const p = v * (i % 2 === 1 ? 2 : 1);
    total += Math.floor(p / 36) + (p % 36);
  }
  return ALPHABET[(36 - (total % 36)) % 36]!;
}

/** Why a PAN is not valid, or null when it is (or is empty). */
export function panError(pan: string): string | null {
  if (pan === "") return null;
  if (pan.length !== 10) return "PAN has 10 characters, like ABCPE1234F.";
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan))
    return "PAN is 5 letters, 4 digits and a letter, like ABCPE1234F.";
  if (!PAN_RE.test(pan))
    return `The 4th letter of a PAN is the holder type (${Object.keys(PAN_HOLDER_TYPES).join(", ")}). "${pan[3]}" isn't one.`;
  return null;
}

/** Why a GSTIN is not valid, or null when it is (or is empty). */
export function gstinError(gstin: string): string | null {
  if (gstin === "") return null;
  if (gstin.length !== 15) return `GSTIN has 15 characters; this has ${gstin.length}.`;
  if (!/^[0-9]{2}/.test(gstin)) return "A GSTIN starts with the 2-digit state code.";
  const pan = gstin.slice(2, 12);
  if (panError(pan)) return "Characters 3 to 12 of a GSTIN must be a valid PAN.";
  if (!/^[1-9A-Z]$/.test(gstin[12]!))
    return "The 13th character of a GSTIN (entity number) must be 1-9 or A-Z.";
  if (gstin[13] !== "Z") return "The 14th character of a GSTIN is always Z.";
  if (!GSTIN_RE.test(gstin) || gstinCheckChar(gstin) !== gstin[14])
    return "This GSTIN's check character doesn't match. Check it for a typo.";
  return null;
}

export function isValidGstin(gstin: string) {
  return gstin !== "" && gstinError(gstin) === null;
}

export interface TaxIdValues {
  gstin: string;
  pan: string;
  stateId: string;
}

export interface TaxIdProblems {
  /** Must be fixed before saving. */
  errors: Partial<Record<keyof TaxIdValues, string>>;
  /** Shown, but don't stop a save (an older record's saved value). */
  warnings: Partial<Record<keyof TaxIdValues, string>>;
}

/**
 * GSTIN, PAN and State checks for a vendor or customer form. `stateCodeOf`
 * gives a state's 2-digit GST code. With `saved` (editing a record), a value
 * that was already saved and hasn't changed only warns, so an older record
 * can still be saved as it is. Same rules as tg_check_tax_ids().
 */
export function checkTaxIds(
  raw: TaxIdValues,
  stateCodeOf: (stateId: string) => string | undefined,
  saved?: TaxIdValues,
  /** Name of another record of the same kind that has this GSTIN, if any. */
  gstinTakenBy?: (gstin: string) => string | undefined,
): TaxIdProblems {
  const v = {
    gstin: normalizeTaxId(raw.gstin),
    pan: normalizeTaxId(raw.pan),
    stateId: raw.stateId,
  };
  const old = saved
    ? { gstin: normalizeTaxId(saved.gstin), pan: normalizeTaxId(saved.pan), stateId: saved.stateId }
    : undefined;
  const changed = {
    gstin: !old || v.gstin !== old.gstin,
    pan: !old || v.pan !== old.pan,
    stateId: !old || v.stateId !== old.stateId,
  };
  const anyChanged = changed.gstin || changed.pan || changed.stateId;
  const out: TaxIdProblems = { errors: {}, warnings: {} };
  const put = (key: keyof TaxIdValues, isNew: boolean, message: string) => {
    if (isNew) out.errors[key] = message;
    else out.warnings[key] = `${message} (saved earlier; please correct it)`;
  };

  const gErr = gstinError(v.gstin);
  if (gErr) put("gstin", changed.gstin, gErr);
  const pErr = panError(v.pan);
  if (pErr) put("pan", changed.pan, pErr);
  if (!v.stateId) out.errors.stateId = "Pick a state.";

  if (v.gstin && !gErr) {
    const taken = gstinTakenBy?.(v.gstin);
    if (taken)
      put(
        "gstin",
        changed.gstin,
        `${taken} already has this GSTIN. A second vendor or customer can't use the same GSTIN.`,
      );
    const gstinPan = v.gstin.slice(2, 12);
    if (v.pan && !pErr && v.pan !== gstinPan)
      put("pan", anyChanged, `PAN must match the GSTIN (${gstinPan}).`);
    const code = v.stateId ? stateCodeOf(v.stateId) : undefined;
    if (code && code !== v.gstin.slice(0, 2))
      put(
        "stateId",
        anyChanged,
        `GSTIN ${v.gstin.slice(0, 2)}… belongs to state code ${v.gstin.slice(0, 2)}, not ${code}.`,
      );
  }
  return out;
}

/**
 * One line on what is wrong with a saved record's GSTIN, PAN or State, for
 * flagging it in lists, or null when it is fine.
 */
export function taxIdFlag(
  row: { gstin: string | null; pan: string | null; state_id?: string | null },
  stateCodeOf: (stateId: string) => string | undefined,
  gstinTakenBy?: (gstin: string) => string | undefined,
): string | null {
  if (!row.state_id) return "State not set.";
  const p = checkTaxIds(
    { gstin: row.gstin ?? "", pan: row.pan ?? "", stateId: row.state_id ?? "" },
    stateCodeOf,
    undefined,
    gstinTakenBy,
  );
  return p.errors.gstin ?? p.errors.pan ?? p.errors.stateId ?? null;
}

/**
 * For a list of vendors (or customers): who else has a GSTIN, leaving out
 * `selfId`. Several records may share a PAN, but not a GSTIN.
 */
export function gstinOwners(
  rows: { id: string; name: string; gstin: string | null }[] | undefined,
  selfId?: string,
) {
  const owners = new Map<string, { id: string; name: string }[]>();
  for (const r of rows ?? []) {
    const g = normalizeTaxId(r.gstin);
    if (!g) continue;
    owners.set(g, [...(owners.get(g) ?? []), { id: r.id, name: r.name }]);
  }
  return (gstin: string, self = selfId) =>
    owners.get(normalizeTaxId(gstin))?.find((o) => o.id !== self)?.name;
}
