import { KitchenShell } from '@/components/kitchen/kitchen-app';

// The kitchen (sign-in, household setup, shared-kitchen sync, and the screens)
// lives in one client shell, so its state survives moving between tabs. Each
// page file below only gives a screen its address; <Switch> inside the shell
// picks what to show, including the not-found screen.
export default function KitchenLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <KitchenShell />
      {children}
    </>
  );
}
