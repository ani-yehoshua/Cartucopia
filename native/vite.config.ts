/**
 * Builds the App Store app's screens: the same kitchen components as the
 * website, bundled into native/dist for Capacitor to ship inside the app.
 * Run with `npm run native:build`. The website build (next build) never
 * reads this file.
 */
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const root = path.resolve(import.meta.dirname, '..');

export default defineConfig(({ mode }) => {
  // Same .env.local the website uses; only public values are read.
  const env = { ...loadEnv(mode, root, ['NEXT_PUBLIC_', 'CARTUCOPIA_']), ...process.env };
  const apiOrigin = env.CARTUCOPIA_API_ORIGIN ?? 'https://cartucopia.vercel.app';
  const publicEnv = {
    NODE_ENV: mode === 'development' ? 'development' : 'production',
    NEXT_PUBLIC_API_ORIGIN: apiOrigin,
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
  for (const [name, value] of Object.entries(publicEnv)) {
    if (!value) throw new Error(`${name} is not set (add it to .env.local).`);
  }

  return {
    root: path.join(root, 'native'),
    publicDir: path.join(root, 'public'),
    base: './',
    plugins: [react()],
    resolve: {
      alias: [
        // Swap the two Next-only pieces for their app versions.
        { find: '@/lib/router', replacement: path.join(root, 'native/router.ts') },
        { find: '@/lib/supabase/client', replacement: path.join(root, 'native/supabase-client.ts') },
        { find: /^@\//, replacement: `${root}/` },
      ],
    },
    define: Object.fromEntries([
      ...Object.entries(publicEnv).map(([name, value]) => [`process.env.${name}`, JSON.stringify(value)]),
      ['process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY', 'undefined'],
    ]),
    build: { outDir: path.join(root, 'native/dist'), emptyOutDir: true, target: 'safari16', sourcemap: false, chunkSizeWarningLimit: 2000 },
  };
});
