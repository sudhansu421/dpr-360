import { Link, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  HardHat,
  History,
  ListOrdered,
  PiggyBank,
  Receipt,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { BrandMark } from "@/components/app/AuthLayout";
import { ChangePasswordDialog } from "@/components/app/ChangePasswordDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useCurrentProject } from "@/lib/current-project";
import { displayLogin, orgUserAuthEmail } from "@/lib/domain/login-identity";
import type { Action, ModuleKey } from "@/lib/domain/permissions";
import { useMe, useSession } from "@/lib/session";
import { usePendingPayments } from "@/lib/finance-data";
import { usePendingMrs, usePendingPos } from "@/lib/material-data";
import { usePendingDprs } from "@/lib/site-data";

interface NavItem {
  to:
    | "/"
    | "/approvals"
    | "/dpr"
    | "/labour"
    | "/my-attendance"
    | "/boq"
    | "/budget"
    | "/cash"
    | "/payments"
    | "/material"
    | "/purchase"
    | "/projects"
    | "/users"
    | "/settings"
    | "/audit";
  label: string;
  icon: LucideIcon;
  module: ModuleKey;
  action?: Action;
}

const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
  { to: "/approvals", label: "Approvals", icon: ClipboardCheck, module: "dpr", action: "a" },
  { to: "/dpr", label: "Daily Progress (DPR)", icon: ClipboardList, module: "dpr" },
  { to: "/labour", label: "Labour & Attendance", icon: HardHat, module: "labour" },
  { to: "/my-attendance", label: "My Attendance", icon: CalendarCheck, module: "myatt" },
  { to: "/material", label: "Material & Stores", icon: Package, module: "material" },
  { to: "/purchase", label: "Purchase Orders", icon: ShoppingCart, module: "purchase" },
  { to: "/boq", label: "BOQ Items", icon: ListOrdered, module: "budget" },
  { to: "/budget", label: "Budget", icon: PiggyBank, module: "budget" },
  { to: "/cash", label: "Cash Book", icon: Wallet, module: "cash" },
  { to: "/payments", label: "Bills & Payments", icon: Receipt, module: "payments" },
  { to: "/projects", label: "Projects / Sites", icon: Building2, module: "projects" },
  { to: "/users", label: "Users & Access", icon: Users, module: "users" },
  { to: "/settings", label: "Settings", icon: Settings, module: "settings" },
  { to: "/audit", label: "Audit Log", icon: History, module: "audit" },
];

const COMING: { label: string; icon: LucideIcon; module: ModuleKey; phase: number }[] = [
  { label: "Reports", icon: BookOpen, module: "reports", phase: 5 },
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useSession();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4 text-sm">
      {NAV.filter((n) =>
        n.to === "/approvals"
          ? can("dpr", "a") || can("material", "a") || can("purchase", "a") || can("payments", "a")
          : can(n.module, n.action ?? "v"),
      ).map((n) => {
        const active = n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
        return (
          <Link
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-md px-3 py-2 transition-colors ${
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60"
            }`}
          >
            <n.icon className="size-4" />
            <span className="flex-1">{n.label}</span>
            {n.to === "/approvals" ? <PendingCount /> : null}
          </Link>
        );
      })}
      {COMING.some((c) => can(c.module)) ? (
        <>
          <div className="mt-5 px-3 pb-1 text-xs uppercase tracking-wide text-sidebar-foreground/45">
            Coming next
          </div>
          {COMING.filter((c) => can(c.module)).map((c) => (
            <div
              key={c.label}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sidebar-foreground/40"
              aria-disabled
            >
              <c.icon className="size-4" />
              <span className="flex-1">{c.label}</span>
              <span className="text-[10px]">Phase {c.phase}</span>
            </div>
          ))}
        </>
      ) : null}
    </nav>
  );
}

function PendingCount() {
  const { can } = useSession();
  const dprs = usePendingDprs(can("dpr", "a"));
  const mrs = usePendingMrs(can("material", "a"));
  const pos = usePendingPos(can("purchase", "a"));
  const pays = usePendingPayments(can("payments", "a"));
  const n =
    (dprs.data?.length ?? 0) +
    (mrs.data?.length ?? 0) +
    (pos.data?.length ?? 0) +
    (pays.data?.length ?? 0);
  if (n === 0) return null;
  return (
    <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
      {n}
    </span>
  );
}

function ProjectSwitcher() {
  const { projects, current, setCurrent, loading } = useCurrentProject();
  if (loading) return <div className="h-9 w-48 animate-pulse rounded-md bg-muted" />;
  if (projects.length === 0)
    return <span className="text-sm text-muted-foreground">No projects yet</span>;
  return (
    <Select value={current?.id ?? ""} onValueChange={setCurrent}>
      <SelectTrigger className="h-9 w-56 max-w-[55vw]" aria-label="Current project">
        <SelectValue placeholder="Select project" />
      </SelectTrigger>
      <SelectContent>
        {projects.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const { signOut, session } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  const authEmail = session?.user.email ?? orgUserAuthEmail(me.profile.login_name, me.org.org_code);
  const loginLabel = me.profile.email ?? displayLogin(me.profile.login_name, me.org.org_code);

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="border-b border-sidebar-border px-5 py-4">
        <BrandMark />
      </div>
      <div className="border-b border-sidebar-border px-5 py-3 text-sm">
        <div className="truncate font-medium">{me.org.name}</div>
        <div className="text-xs text-sidebar-foreground/55">Org code: {me.org.org_code}</div>
      </div>
      <Nav onNavigate={() => setMobileOpen(false)} />
    </div>
  );

  return (
    <div className="min-h-screen bg-muted/30 md:pl-64 print:bg-white print:pl-0">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 md:block print:hidden">
        {sidebar}
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 border-none p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background px-4 print:hidden">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
        >
          <Menu className="size-5" />
        </Button>
        <ProjectSwitcher />
        <div className="flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex items-center gap-2 rounded-full p-1 pr-2 hover:bg-muted"
              aria-label="Account menu"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                {initials(me.profile.full_name)}
              </span>
              <span className="hidden text-left text-sm leading-tight sm:block">
                <span className="block font-medium">{me.profile.full_name}</span>
                <span className="block text-xs text-muted-foreground">{me.role.name}</span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <div className="font-medium">{me.profile.full_name}</div>
              <div className="truncate text-xs text-muted-foreground">{loginLabel}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setPwOpen(true)}>
              <KeyRound className="mr-2 size-4" /> Change password
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut className="mr-2 size-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <main className="mx-auto max-w-6xl p-4 md:p-8 print:max-w-none print:p-0">{children}</main>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} authEmail={authEmail} />
    </div>
  );
}
