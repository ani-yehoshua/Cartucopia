import { KitchenShell } from '@/components/kitchen/kitchen-app';

// Sign-in, household setup, and shared-kitchen sync wrap every page.
export default function KitchenLayout({ children }: { children: React.ReactNode }) {
  return <KitchenShell>{children}</KitchenShell>;
}
