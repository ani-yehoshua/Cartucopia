import '../app/globals.css';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '@/components/error-boundary';
import Providers from '@/components/providers';
import { KitchenShell } from '@/components/kitchen/kitchen-app';
import { setAuthTokenGetter, setBaseUrl } from '@/lib/api/client';
import { API_ORIGIN, setPhotoTokenGetter } from '@/lib/platform';
import { supabase } from '@/lib/supabase/client';
import { AiConsentHost, installAiConsentGate } from './ai-consent';
import { hideSplash, installNativeBridges } from './native-bridges';

const accessToken = async () => (await supabase.auth.getSession()).data.session?.access_token ?? null;
setBaseUrl(API_ORIGIN);
setAuthTokenGetter(accessToken);
setPhotoTokenGetter(accessToken);
installNativeBridges();
installAiConsentGate();

function App() {
  useEffect(hideSplash, []);
  return <ErrorBoundary><Providers><KitchenShell /><AiConsentHost /></Providers></ErrorBoundary>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
