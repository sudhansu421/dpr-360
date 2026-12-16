import { Link } from "@tanstack/react-router";
import { ExternalLink, List, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";

import { SearchPicker, type PickerAction, type PickerOption } from "@/components/app/SearchPicker";
import { CustomerDialog } from "@/components/masters/CustomersTab";
import { EmployeeDialog } from "@/components/masters/EmployeesTab";
import { HeadDialog } from "@/components/masters/HeadsTab";
import { ProjectDialog } from "@/components/masters/ProjectsTab";
import { StateDialog } from "@/components/masters/StatesTab";
import { MaterialDialog } from "@/components/material/MaterialsTab";
import { PartyDialog } from "@/components/purchase/SuppliersTab";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { rolesLabel } from "@/lib/domain/masters";
import {
  MASTER_TAB,
  nounFor,
  rowsToOptions,
  useMasterRows,
  type MasterFilter,
  type MasterKind,
} from "@/lib/master-data";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

type Dialogs = "add" | "list" | null;

interface ActionOptions extends MasterFilter {
  /** Called with the id of a record picked from the full list or just added. */
  onPick: (id: string) => void;
  /** Name the kind in the labels, for pickers that mix two kinds ("Add new employee"). */
  named?: boolean;
  /** The id that is selected now, so an inactive record stays visible in the list. */
  current?: string;
}

/**
 * The "Add new" and "View full list" actions for one master, plus the dialogs
 * they open. Put `actions` in a SearchPicker and render `dialogs` next to it.
 * "Add new" appears only to roles that may create that master.
 */
export function useMasterActions(kind: MasterKind, opts: ActionOptions) {
  const { can } = useSession();
  const [open, setOpen] = useState<Dialogs>(null);
  const noun = nounFor(kind, opts);
  const canAdd = kind === "project" ? can("projects", "c") : can("masters", "c");

  const actions: PickerAction[] = [];
  if (canAdd) {
    actions.push({
      key: `add-${kind}`,
      label: `Add new ${noun.one}`,
      icon: <Plus className="size-4" />,
      onSelect: () => setOpen("add"),
    });
  }
  actions.push({
    key: `list-${kind}`,
    label: opts.named ? `View all ${noun.many}` : "View full list",
    icon: <List className="size-4" />,
    onSelect: () => setOpen("list"),
  });

  const close = () => setOpen(null);
  const filter: MasterFilter = {
    ...(opts.vendorType ? { vendorType: opts.vendorType } : {}),
    ...(opts.headKind ? { headKind: opts.headKind } : {}),
    ...(opts.roles ? { roles: opts.roles } : {}),
  };
  const dialogs: ReactNode = (
    <>
      {open === "add" ? (
        <AddDialog kind={kind} filter={filter} onCreated={opts.onPick} onClose={close} />
      ) : null}
      {open === "list" ? (
        <ListDialog
          kind={kind}
          filter={filter}
          {...(opts.current ? { current: opts.current } : {})}
          onPick={opts.onPick}
          onClose={close}
        />
      ) : null}
    </>
  );
  return { actions, dialogs, canAdd };
}

/** Empty-list text that tells the user what they can do, not a dead end. */
export function masterEmpty(kind: MasterKind, canAdd: boolean, filter: MasterFilter = {}) {
  const noun = nounFor(kind, filter).one;
  return canAdd
    ? `No ${noun} found. Use "Add new ${noun}" below.`
    : `No ${noun} found. Ask someone with Masters access to add it.`;
}

export function MasterPicker({
  kind,
  value,
  onChange,
  placeholder,
  invalid,
  id,
  className,
  vendorType,
  headKind,
  roles,
  hintFor,
  extraOptions = [],
}: {
  kind: MasterKind;
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  invalid?: boolean;
  id?: string;
  className?: string;
  vendorType?: "supplier" | "contractor";
  headKind?: "expense" | "income";
  /** employee: list only these designations (see EMPLOYEE_ROLES). */
  roles?: readonly string[];
  /** Replace the small text next to a name, e.g. stock on hand for a material. */
  hintFor?: (id: string) => string | undefined;
  /** Options shown first, such as "None". */
  extraOptions?: PickerOption[];
}) {
  const filter: MasterFilter = {
    ...(vendorType ? { vendorType } : {}),
    ...(headKind ? { headKind } : {}),
    ...(roles ? { roles } : {}),
  };
  const { rows } = useMasterRows(kind, filter);
  const { actions, dialogs, canAdd } = useMasterActions(kind, {
    ...filter,
    current: value,
    onPick: onChange,
  });
  const options = [
    ...extraOptions,
    ...rowsToOptions(rows, value).map((o) => {
      const hint = hintFor?.(o.id);
      return hint ? { ...o, hint } : o;
    }),
  ];
  return (
    <>
      <SearchPicker
        options={options}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        empty={masterEmpty(kind, canAdd, filter)}
        actions={actions}
        {...(invalid !== undefined ? { invalid } : {})}
        {...(id ? { id } : {})}
        {...(className ? { className } : {})}
      />
      {dialogs}
    </>
  );
}

function AddDialog({
  kind,
  filter,
  onCreated,
  onClose,
}: {
  kind: MasterKind;
  filter: MasterFilter;
  onCreated: (id: string) => void;
  onClose: () => void;
}) {
  switch (kind) {
    case "vendor":
      return (
        <PartyDialog
          party={null}
          noun="vendor"
          defaultKind={filter.vendorType === "contractor" ? "contractor" : "supplier"}
          onClose={onClose}
          onCreated={onCreated}
        />
      );
    case "material":
      return <MaterialDialog material={null} onClose={onClose} onCreated={onCreated} />;
    case "customer":
      return <CustomerDialog customer={null} onClose={onClose} onCreated={onCreated} />;
    case "employee":
      return (
        <EmployeeDialog
          employee={null}
          onClose={onClose}
          onCreated={onCreated}
          {...(filter.roles?.[0] ? { defaultDesignation: filter.roles[0] } : {})}
        />
      );
    case "head":
      return (
        <HeadDialog
          head={null}
          onClose={onClose}
          onCreated={onCreated}
          {...(filter.headKind ? { fixedKind: filter.headKind } : {})}
        />
      );
    case "project":
      return <ProjectDialog project={null} onClose={onClose} onCreated={onCreated} />;
    case "state":
      return <StateDialog state={null} onClose={onClose} onCreated={onCreated} />;
  }
}

/** The whole master list in one place, searchable; pick a row to use it. */
function ListDialog({
  kind,
  filter,
  current,
  onPick,
  onClose,
}: {
  kind: MasterKind;
  filter: MasterFilter;
  current?: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { rows, pending } = useMasterRows(kind, filter);
  const { can } = useSession();
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = rows.filter(
    (r) =>
      (!r.offRole || r.id === current) &&
      (!q || `${r.label} ${r.detail} ${r.keywords}`.toLowerCase().includes(q)),
  );
  const noun = nounFor(kind, filter);
  const canOpenMasters = can("masters", "v") || (kind === "project" && can("projects", "v"));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="capitalize">All {noun.many}</DialogTitle>
          <DialogDescription>
            Pick one to use it. Inactive records are greyed out and can't be picked.
            {filter.roles?.length
              ? ` Only employees whose designation is ${rolesLabel(filter.roles)} are listed.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <Input
          placeholder={`Search ${noun.many}`}
          aria-label={`Search ${noun.many}`}
          value={search}
          autoFocus
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
          {list.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {pending ? "Loading…" : q ? `No ${noun.one} matches.` : `No ${noun.many} yet.`}
            </p>
          ) : (
            <ul className="divide-y">
              {list.map((r) => {
                const disabled = !r.active && r.id !== current;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      disabled={disabled}
                      className={cn(
                        "flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
                        r.id === current && "bg-accent/60",
                      )}
                      onClick={() => {
                        onPick(r.id);
                        onClose();
                      }}
                    >
                      <span className="flex-1">
                        <span className="block font-medium">{r.label}</span>
                        {r.detail ? (
                          <span className="block text-xs text-muted-foreground">{r.detail}</span>
                        ) : null}
                      </span>
                      {!r.active ? (
                        <span className="text-xs text-muted-foreground">Inactive</span>
                      ) : r.id === current ? (
                        <span className="text-xs text-muted-foreground">Selected</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {canOpenMasters ? (
          <div className="flex justify-end">
            <Button asChild variant="ghost" size="sm">
              <Link to="/masters" search={{ tab: MASTER_TAB[kind] as never }} target="_blank">
                <ExternalLink className="mr-1 size-4" /> Manage in Masters
              </Link>
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
