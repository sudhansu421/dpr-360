import { useRouterState } from "@tanstack/react-router";
import {
  Bell,
  ChevronDown,
  Grip,
  Home,
  KeyRound,
  LogOut,
  Plus,
  Search,
  Smartphone,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import logoUrl from "@/assets/nirvanta-logo.png";
import { ChangePasswordDialog } from "@/components/app/ChangePasswordDialog";
import {
  activeModuleKey,
  buildModules,
  canApprove,
  isPageActive,
  type NavModule,
  type NavPage,
} from "@/components/app/nav";
import { PageLink } from "@/components/app/PageLink";
import { useOpenPage } from "@/components/app/use-open-page";
import { MasterPicker } from "@/components/masters/MasterPicker";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { usePendingApprovals } from "@/lib/approvals";
import { useCurrentProject } from "@/lib/current-project";
import { displayLogin, orgUserAuthEmail } from "@/lib/domain/login-identity";
import { promptInstall, useInstallState } from "@/lib/install-prompt";
import { useMe, useSession } from "@/lib/session";

const HOME_PAGE: NavPage = { key: "home", label: "Home", icon: Home, to: "/" };

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function useLocationNav() {
  const { can } = useSession();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search }) as Record<string, unknown>;
  const tab = typeof search["tab"] === "string" ? (search["tab"] as string) : undefined;
  const modules = useMemo(() => buildModules(can), [can]);
  const active = activeModuleKey(modules, pathname, tab);
  return { modules, active, pathname, tab };
}

function ProjectSwitcher({ className = "" }: { className?: string }) {
  const { projects, current, setCurrent, loading } = useCurrentProject();
  if (loading) return <div className={`h-9 animate-pulse rounded-md bg-muted ${className}`} />;
  return (
    <div className={className}>
      <MasterPicker
        kind="project"
        value={current?.id ?? ""}
        onChange={setCurrent}
        placeholder={projects.length === 0 ? "No projects yet" : "Select project"}
        className="h-9"
      />
    </div>
  );
}

function CountBadge({ n, className = "" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span
      className={`inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-primary-foreground ${className}`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** Horizontal module menu: one dropdown per module, like an ERP's top navigation. */
function ModuleMenu({
  modules,
  active,
  pathname,
  tab,
  approvals,
}: {
  modules: NavModule[];
  active: string;
  pathname: string;
  tab: string | undefined;
  approvals: number;
}) {
  const base =
    "flex h-11 shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-3 text-sm transition-colors";
  const on = "border-primary font-medium text-foreground";
  const off = "border-transparent text-muted-foreground hover:text-foreground";
  return (
    <nav className="no-scrollbar flex min-w-0 flex-1 items-stretch overflow-x-auto">
      {modules.map((m) => {
        const isActive = m.key === active;
        if (m.single) {
          const page = m.pages[0];
          if (!page) return null;
          return (
            <PageLink key={m.key} page={page} className={`${base} ${isActive ? on : off}`}>
              {m.label}
              {m.key === "approvals" ? <CountBadge n={approvals} className="ml-1" /> : null}
            </PageLink>
          );
        }
        const lists = m.pages.filter((p) => !p.create);
        const creates = m.pages.filter((p) => p.create);
        return (
          <DropdownMenu key={m.key} modal={false}>
            <DropdownMenuTrigger className={`${base} outline-none ${isActive ? on : off}`}>
              {m.label}
              <ChevronDown className="size-3.5 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-[70vh] w-64 overflow-y-auto">
              <DropdownMenuLabel className="text-xs font-normal uppercase tracking-wide text-muted-foreground">
                {m.label}
              </DropdownMenuLabel>
              {lists.map((p) => (
                <DropdownMenuItem key={p.key} asChild>
                  <PageLink
                    page={p}
                    className={isPageActive(p, pathname, tab) ? "font-medium text-primary" : ""}
                  >
                    <p.icon className="mr-2 size-4 opacity-70" />
                    {p.label}
                  </PageLink>
                </DropdownMenuItem>
              ))}
              {creates.length > 0 ? <DropdownMenuSeparator /> : null}
              {creates.map((p) => (
                <DropdownMenuItem key={p.key} asChild>
                  <PageLink page={p} className="text-primary">
                    <Plus className="mr-2 size-4" />
                    {p.label}
                  </PageLink>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </nav>
  );
}

/** The row of links under the module menu: the pages of the module you are in. */
function QuickLinks({
  modules,
  active,
  pathname,
  tab,
}: {
  modules: NavModule[];
  active: string;
  pathname: string;
  tab: string | undefined;
}) {
  const mod = modules.find((m) => m.key === active);
  const pages =
    !mod || mod.single
      ? // On Home and Approvals, show the first screen of every module as shortcuts.
        modules
          .filter((m) => !m.single)
          .flatMap((m) => m.pages.filter((p) => !p.create).slice(0, m.key === "reports" ? 1 : 2))
      : mod.pages;
  if (pages.length === 0) return null;
  return (
    <div className="no-scrollbar flex items-center gap-5 overflow-x-auto px-4 py-2 text-sm md:px-6">
      {pages.map((p) => {
        const on = isPageActive(p, pathname, tab);
        return (
          <PageLink
            key={p.key}
            page={p}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-primary hover:underline ${
              on ? "font-semibold underline underline-offset-4" : ""
            }`}
          >
            {p.create ? <Plus className="size-3.5" /> : null}
            {p.label}
          </PageLink>
        );
      })}
    </div>
  );
}

/** The waffle: every module and its pages on one panel. Doubles as the phone menu. */
function AllModulesPanel({
  open,
  onOpenChange,
  modules,
  pathname,
  tab,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  modules: NavModule[];
  pathname: string;
  tab: string | undefined;
}) {
  const me = useMe();
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-[88vw] max-w-md overflow-y-auto p-0 sm:max-w-md [&>button]:text-sidebar-foreground"
      >
        <div className="flex items-center gap-3 bg-sidebar px-5 py-4 text-sidebar-foreground">
          <img src={logoUrl} alt="" className="size-8 rounded bg-white p-0.5" />
          <div className="min-w-0 leading-tight">
            <SheetTitle className="text-base text-sidebar-foreground">All modules</SheetTitle>
            <div className="truncate text-xs opacity-70">{me.org.name}</div>
          </div>
        </div>
        <div className="space-y-5 p-5">
          {modules.map((m) => (
            <section key={m.key}>
              <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <m.icon className="size-3.5" /> {m.label}
              </h3>
              <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
                {m.pages.map((p) => (
                  <PageLink
                    key={p.key}
                    page={p}
                    onClick={close}
                    className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted ${
                      isPageActive(p, pathname, tab) ? "bg-primary/10 font-medium text-primary" : ""
                    }`}
                  >
                    {p.create ? (
                      <Plus className="size-4 text-primary" />
                    ) : (
                      <p.icon className="size-4 opacity-60" />
                    )}
                    <span className="truncate">{p.label}</span>
                  </PageLink>
                ))}
              </div>
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** "Tell me what you want to do": jump to any page by typing its name (Ctrl+K). */
function PageSearch({
  open,
  onOpenChange,
  modules,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  modules: NavModule[];
}) {
  const openPage = useOpenPage();
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Tell me what you want to do…" />
      <CommandList>
        <CommandEmpty>No page matches.</CommandEmpty>
        {modules.map((m) => (
          <CommandGroup key={m.key} heading={m.label}>
            {m.pages.map((p: NavPage) => (
              <CommandItem
                key={p.key}
                value={`${m.label} ${p.label}`}
                onSelect={() => {
                  onOpenChange(false);
                  openPage(p);
                }}
              >
                {p.create ? <Plus className="mr-2" /> : <p.icon className="mr-2 opacity-70" />}
                {p.label}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const { signOut, session, can } = useSession();
  const { modules, active, pathname, tab } = useLocationNav();
  const approvals = usePendingApprovals();
  const installState = useInstallState();
  const [waffleOpen, setWaffleOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const authEmail = session?.user.email ?? orgUserAuthEmail(me.profile.login_name, me.org.org_code);
  const loginLabel = me.profile.email ?? displayLogin(me.profile.login_name, me.org.org_code);
  const approvalPage = modules.find((m) => m.key === "approvals")?.pages[0];

  const iconBtn =
    "relative flex size-9 items-center justify-center rounded-md text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-foreground";

  return (
    <div className="min-h-screen bg-muted/30 print:bg-white">
      <header className="z-30 max-md:contents md:sticky md:top-0 print:hidden">
        {/* Top bar */}
        <div className="sticky top-0 z-30 flex h-12 items-center gap-1 bg-sidebar px-2 text-sidebar-foreground md:px-3">
          <button className={iconBtn} onClick={() => setWaffleOpen(true)} aria-label="All modules">
            <Grip className="size-5" />
          </button>
          <PageLink
            page={HOME_PAGE}
            className="ml-1 flex min-w-0 items-center gap-2 rounded-md px-1 py-1"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded bg-white p-0.5">
              <img src={logoUrl} alt="Nirvanta logo" className="size-full object-contain" />
            </span>
            <span className="font-semibold tracking-tight">Nirvanta</span>
          </PageLink>
          <span className="mx-2 hidden h-5 w-px bg-sidebar-border sm:block" />
          <span className="hidden min-w-0 truncate text-sm text-sidebar-foreground/80 sm:block">
            {me.org.name}
          </span>
          <div className="flex-1" />
          <button
            onClick={() => setSearchOpen(true)}
            className="hidden h-8 items-center gap-2 rounded-md bg-sidebar-accent px-3 text-sm text-sidebar-foreground/70 hover:text-sidebar-foreground lg:flex"
          >
            <Search className="size-4" />
            <span className="whitespace-nowrap text-left">Tell me what you want to do</span>
            <kbd className="rounded border border-sidebar-border px-1 text-[10px]">Ctrl K</kbd>
          </button>
          <button
            className={`${iconBtn} lg:hidden`}
            onClick={() => setSearchOpen(true)}
            aria-label="Search pages"
          >
            <Search className="size-5" />
          </button>
          {approvalPage && canApprove(can) ? (
            <PageLink page={approvalPage} className={iconBtn}>
              <Bell className="size-5" />
              <CountBadge n={approvals.total} className="absolute -right-0.5 -top-0.5" />
              <span className="sr-only">Approvals</span>
            </PageLink>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="ml-1 flex items-center gap-2 rounded-full p-0.5 hover:bg-sidebar-accent"
                aria-label="Account menu"
              >
                <span className="flex size-8 items-center justify-center rounded-full border border-sidebar-foreground/40 text-xs font-semibold">
                  {initials(me.profile.full_name)}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <div className="font-medium">{me.profile.full_name}</div>
                <div className="truncate text-xs text-muted-foreground">{loginLabel}</div>
                <div className="text-xs text-muted-foreground">
                  {me.role.name} · Org code {me.org.org_code}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {installState === "can-prompt" ? (
                <DropdownMenuItem onSelect={() => void promptInstall()}>
                  <Smartphone className="mr-2 size-4" /> Install app
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={() => setPwOpen(true)}>
                <KeyRound className="mr-2 size-4" /> Change password
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void signOut()}>
                <LogOut className="mr-2 size-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Project + module menu */}
        <div className="border-b bg-background">
          <div className="flex flex-col md:flex-row md:items-center md:gap-3 md:px-3">
            <ProjectSwitcher className="w-auto px-4 pt-2 md:w-60 md:shrink-0 md:px-0 md:pt-0" />
            <span className="hidden h-6 w-px bg-border md:block" />
            <div className="min-w-0 flex-1 px-1 md:px-0">
              <ModuleMenu
                modules={modules}
                active={active}
                pathname={pathname}
                tab={tab}
                approvals={approvals.total}
              />
            </div>
          </div>
        </div>

        {/* Quick links for the module you are in */}
        <div className="border-b bg-background/95 backdrop-blur">
          <QuickLinks modules={modules} active={active} pathname={pathname} tab={tab} />
        </div>
      </header>

      <main className="mx-auto max-w-screen-2xl p-4 md:p-6 print:max-w-none print:p-0">
        {children}
      </main>

      <AllModulesPanel
        open={waffleOpen}
        onOpenChange={setWaffleOpen}
        modules={modules}
        pathname={pathname}
        tab={tab}
      />
      <PageSearch open={searchOpen} onOpenChange={setSearchOpen} modules={modules} />
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} authEmail={authEmail} />
    </div>
  );
}
