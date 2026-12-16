'use client';

/**
 * The few wouter pieces the kitchen uses, on top of Next's router, so the
 * app's routing code reads the same as it did in the Vite build.
 *
 * Every kitchen path has its own (empty) page in app/(kitchen), so a reload or
 * shared link lands on the right screen; <Switch> inside KitchenShell picks
 * what to show, and the shell's state survives moving between tabs.
 */
import { Children, type ComponentType, type ReactNode, createElement, isValidElement, useCallback } from 'react';
import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

export const Link = NextLink;

type Navigate = (to: string, options?: { replace?: boolean }) => void;

export function useLocation(): [string, Navigate] {
  const path = usePathname();
  const router = useRouter();
  const navigate = useCallback<Navigate>(
    (to, options) => (options?.replace ? router.replace(to) : router.push(to)),
    [router],
  );
  return [path, navigate];
}

type RouteProps = { path?: string; component?: ComponentType; children?: ReactNode };

/** Declares a screen for <Switch>; it never renders by itself. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- props are read by <Switch>
export function Route(props: RouteProps): null {
  return null;
}

/** Renders the first <Route> whose path matches exactly, or the first one without a path. */
export function Switch({ children }: { children: ReactNode }) {
  const path = usePathname();
  for (const child of Children.toArray(children)) {
    if (!isValidElement<RouteProps>(child)) continue;
    const { path: routePath, component, children: content } = child.props;
    if (routePath !== undefined && routePath !== path) continue;
    return <>{content ?? (component ? createElement(component) : null)}</>;
  }
  return null;
}
