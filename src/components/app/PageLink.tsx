import { Link } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

import { pageTarget, type NavPage } from "@/components/app/nav";

type LinkTarget = ComponentProps<typeof Link>;

/** A link to a menu page; the menus build pages at run time, so the typed route props are loosened here. */
export function PageLink({
  page,
  className,
  onClick,
  children,
}: {
  page: NavPage;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const target = pageTarget(page) as unknown as LinkTarget;
  return (
    <Link {...target} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}
