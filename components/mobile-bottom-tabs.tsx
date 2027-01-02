'use client';

import { Link } from '@/lib/router';
import { Heart, House, PanelsTopLeft, Soup, Warehouse } from 'lucide-react';

export type MobileTabDestination = 'home' | 'swipe' | 'pantry' | 'meals' | 'friends';

export interface MobileBottomTabsProps {
  /** The currently visible primary destination. */
  activeDestination: MobileTabDestination | null;
  /** Optional class names for positioning within a parent shell. */
  className?: string;
  /** Waiting friend requests: a count badge in the Friends tab's corner. */
  friendRequests?: number;
}

const destinations = [
  { id: 'home', label: 'Home', href: '/', Icon: House },
  { id: 'swipe', label: 'Swipe', href: '/together', Icon: PanelsTopLeft },
  { id: 'pantry', label: 'Pantry', href: '/pantry', Icon: Warehouse },
  { id: 'meals', label: 'Meals', href: '/meals', Icon: Soup },
  { id: 'friends', label: 'Friends', href: '/friends', Icon: Heart },
] as const;

export function MobileBottomTabs({
  activeDestination,
  className = '',
  friendRequests = 0,
}: MobileBottomTabsProps) {
  return (
    <nav
      aria-label="Main navigation"
      data-testid="nav-mobile-bottom-tabs"
      className={`fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[620px] border-t border-[#E5C48A]/70 bg-[#FFF8EE]/95 px-2 pt-2 backdrop-blur-xl ${className}`}
      style={{ paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))' }}
    >
      <ul className="mx-auto grid max-w-[520px] grid-cols-5 gap-1">
        {destinations.map(({ id, label, href, Icon }) => {
          const active = activeDestination === id;
          return (
            <li key={id} className="min-w-0">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                aria-label={id === 'friends' && friendRequests > 0 ? `${label}, ${friendRequests} friend ${friendRequests === 1 ? 'request' : 'requests'} waiting` : label}
                data-testid={`link-tab-${id}`}
                className={`group relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[18px] px-1 text-[10px] font-semibold tracking-[.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3E6778] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8EE] ${
                  active
                    ? 'bg-[#1E2F4F] text-[#FFF8EE]'
                    : 'text-[#3E6778] hover:bg-[#E5C48A]/25 hover:text-[#1E2F4F]'
                }`}
              >
                <Icon
                  size={19}
                  strokeWidth={active ? 2.2 : 1.8}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
                {id === 'friends' && friendRequests > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#D87163] px-1 text-[10px] font-bold leading-none text-[#FFF8EE] ring-2 ring-[#FFF8EE]"
                    data-testid="badge-friend-requests"
                  >
                    {friendRequests > 9 ? '9+' : friendRequests}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default MobileBottomTabs;
