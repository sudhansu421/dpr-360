import {
  BarChart3,
  Boxes,
  BookOpen,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  FilePlus2,
  FileText,
  HardHat,
  HandCoins,
  Home,
  Landmark,
  ListOrdered,
  Package,
  PackageCheck,
  PackageMinus,
  PiggyBank,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  MapPin,
  Tags,
  Truck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { Action, ModuleKey } from "@/lib/domain/permissions";
import { reportsFor } from "@/lib/domain/reports";

export type Can = (module: ModuleKey, action?: Action) => boolean;

export type NavPath =
  | "/"
  | "/approvals"
  | "/dpr"
  | "/dpr/new"
  | "/labour"
  | "/my-attendance"
  | "/boq"
  | "/budget"
  | "/cash"
  | "/payments"
  | "/material"
  | "/purchase"
  | "/purchase/new"
  | "/masters"
  | "/users"
  | "/settings"
  | "/reports"
  | "/reports/$reportId";

/** One screen (or one tab of a screen) that the menus can open. */
export interface NavPage {
  key: string;
  label: string;
  icon: LucideIcon;
  to: NavPath;
  /** `?tab=` for screens that have tabs */
  tab?: string;
  /** the tab the screen shows when the URL has none */
  defaultTab?: boolean;
  reportId?: string;
  /** a "new document" action rather than a list */
  create?: boolean;
}

/** A top-bar module: a dropdown of pages, or a single link when it has one page. */
export interface NavModule {
  key: string;
  label: string;
  icon: LucideIcon;
  /** single-link modules (Home, Approvals) */
  single?: boolean;
  pages: NavPage[];
}

export function canApprove(can: Can) {
  return can("dpr", "a") || can("material", "a") || can("purchase", "a") || can("payments", "a");
}

/** Every module and page the signed-in user may open, grouped like an ERP role centre. */
export function buildModules(can: Can): NavModule[] {
  const pick = (pages: (NavPage | false)[]) => pages.filter((p): p is NavPage => Boolean(p));

  const reports = reportsFor(can);
  const canProjects = can("projects", "v");
  const canMasters = can("masters", "v");

  const modules: NavModule[] = [
    {
      key: "home",
      label: "Home",
      icon: Home,
      single: true,
      pages: [{ key: "home", label: "Home", icon: Home, to: "/" }],
    },
    {
      key: "site",
      label: "Site Operations",
      icon: HardHat,
      pages: pick([
        can("dpr") && {
          key: "dpr",
          label: "Daily Progress (DPR)",
          icon: ClipboardList,
          to: "/dpr",
        },
        can("dpr", "c") && {
          key: "dpr-new",
          label: "New DPR",
          icon: FilePlus2,
          to: "/dpr/new",
          create: true,
        },
        can("labour") && {
          key: "labour",
          label: "Labour & Attendance",
          icon: HardHat,
          to: "/labour",
        },
        can("myatt") && {
          key: "myatt",
          label: "My Attendance",
          icon: CalendarCheck,
          to: "/my-attendance",
        },
      ]),
    },
    {
      key: "material",
      label: "Material & Purchase",
      icon: Package,
      pages: pick([
        can("material") && {
          key: "stock",
          label: "Stock",
          icon: Boxes,
          to: "/material",
          tab: "stock",
          defaultTab: true,
        },
        can("material") && {
          key: "requests",
          label: "Material Requests",
          icon: ClipboardList,
          to: "/material",
          tab: "requests",
        },
        can("material") && {
          key: "receipts",
          label: "Receipts (GRN)",
          icon: PackageCheck,
          to: "/material",
          tab: "receipts",
        },
        can("material") && {
          key: "issues",
          label: "Material Issues",
          icon: PackageMinus,
          to: "/material",
          tab: "issues",
        },
        can("purchase") && {
          key: "po",
          label: "Purchase Orders",
          icon: ShoppingCart,
          to: "/purchase",
        },
        can("purchase", "c") && {
          key: "po-new",
          label: "New Purchase Order",
          icon: FilePlus2,
          to: "/purchase/new",
          create: true,
        },
      ]),
    },
    {
      key: "finance",
      label: "Finance",
      icon: Landmark,
      pages: pick([
        can("budget") && { key: "boq", label: "BOQ Items", icon: ListOrdered, to: "/boq" },
        can("budget") && { key: "budget", label: "Budget", icon: PiggyBank, to: "/budget" },
        can("cash") && { key: "cash", label: "Cash Book", icon: Wallet, to: "/cash" },
        can("payments") && {
          key: "dues",
          label: "Vendor Dues",
          icon: HandCoins,
          to: "/payments",
          tab: "dues",
          defaultTab: true,
        },
        can("payments") && {
          key: "bills",
          label: "Bills",
          icon: Receipt,
          to: "/payments",
          tab: "bills",
        },
        can("payments") && {
          key: "payments",
          label: "Payments",
          icon: Wallet,
          to: "/payments",
          tab: "payments",
        },
      ]),
    },
    {
      key: "approvals",
      label: "Approvals",
      icon: ClipboardCheck,
      single: true,
      pages: canApprove(can)
        ? [{ key: "approvals", label: "Approvals", icon: ClipboardCheck, to: "/approvals" }]
        : [],
    },
    {
      key: "reports",
      label: "Reports",
      icon: BookOpen,
      pages:
        reports.length > 0
          ? [
              { key: "reports", label: "All Reports", icon: BarChart3, to: "/reports" },
              ...reports.map((r): NavPage => ({
                key: `report-${r.id}`,
                label: r.title,
                icon: FileText,
                to: "/reports/$reportId",
                reportId: r.id,
              })),
            ]
          : [],
    },
    {
      key: "masters",
      label: "Masters",
      icon: Building2,
      pages: pick([
        canProjects && {
          key: "m-projects",
          label: "Projects / Sites",
          icon: Building2,
          to: "/masters",
          tab: "projects",
          defaultTab: true,
        },
        canMasters && {
          key: "m-vendors",
          label: "Vendors",
          icon: Truck,
          to: "/masters",
          tab: "vendors",
          defaultTab: !canProjects,
        },
        canMasters && {
          key: "m-customers",
          label: "Customers",
          icon: UserRound,
          to: "/masters",
          tab: "customers",
        },
        canMasters && {
          key: "m-materials",
          label: "Materials",
          icon: Package,
          to: "/masters",
          tab: "materials",
        },
        canMasters && {
          key: "m-employees",
          label: "Employees",
          icon: Users,
          to: "/masters",
          tab: "employees",
        },
        canMasters && {
          key: "m-heads",
          label: "Expense Heads",
          icon: Tags,
          to: "/masters",
          tab: "heads",
        },
        canMasters && {
          key: "m-states",
          label: "States",
          icon: MapPin,
          to: "/masters",
          tab: "states",
        },
      ]),
    },
    {
      key: "admin",
      label: "Administration",
      icon: ShieldCheck,
      pages: pick([
        can("users") && { key: "users", label: "Users & Access", icon: Users, to: "/users" },
        can("settings") && { key: "settings", label: "Settings", icon: Settings, to: "/settings" },
      ]),
    },
  ];

  return modules.filter((m) => m.pages.length > 0);
}

/** Whether `page` is the screen at this location. */
export function isPageActive(page: NavPage, pathname: string, tab: string | undefined) {
  if (page.to === "/") return pathname === "/";
  if (page.reportId) return pathname === `/reports/${page.reportId}`;
  if (page.to === "/dpr") return pathname === "/dpr" || /^\/dpr\/(?!new$)/.test(pathname);
  if (page.to === "/purchase")
    return pathname === "/purchase" || /^\/purchase\/(?!new$)/.test(pathname);
  if (page.to === "/reports") return pathname === "/reports";
  const onPath = pathname === page.to || pathname.startsWith(`${page.to}/`);
  if (!onPath) return false;
  if (!page.tab) return true;
  return tab ? tab === page.tab : Boolean(page.defaultTab);
}

export function activeModuleKey(modules: NavModule[], pathname: string, tab: string | undefined) {
  if (pathname.startsWith("/reports")) return "reports";
  return modules.find((m) => m.pages.some((p) => isPageActive(p, pathname, tab)))?.key ?? "home";
}

/** Router target for a menu page: the path plus its tab or report id. */
export function pageTarget(page: NavPage) {
  if (page.reportId) return { to: page.to, params: { reportId: page.reportId } };
  if (page.tab) return { to: page.to, search: { tab: page.tab } };
  return { to: page.to };
}
