"use client";

import { useCallback, useEffect, useState } from "react";
import type { AuthUser } from "@/lib/api/client";
import { supabase } from "@/lib/supabase/client";

export type { AuthUser };

interface AuthState {
    user: AuthUser | null;
    isLoading: boolean;
    isAuthenticated: boolean;
    error: string | null;
    logout: () => void;
    retry: () => void;
}

/**
 * The signed-in Cartucopia account. Supabase Auth owns the session (cookies);
 * /api/auth/user returns the app profile for it.
 */
export function useAuth(): AuthState {
    const [user, setUser] = useState<AuthUser | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setIsLoading(true);
        setError(null);
        fetch("/api/auth/user", { credentials: "include" })
            .then((res) => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json() as Promise<{ user: AuthUser | null }>;
            })
            .then((data) => {
                if (!cancelled) {
                    setUser(data.user ?? null);
                    setIsLoading(false);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setUser(null);
                    setError("We couldn’t check your sign-in just now.");
                }
            })
            .finally(() => {
                if (!cancelled) setIsLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [attempt]);

    // Re-check the account when someone signs in or out (this tab or another).
    // Supabase also re-emits SIGNED_IN on tab focus, so only react when the
    // signed-in state actually changes; otherwise the kitchen would reload.
    const signedIn = !!user;
    useEffect(() => {
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event) => {
            if (
                (event === "SIGNED_IN" && !signedIn) ||
                (event === "SIGNED_OUT" && signedIn)
            ) {
                setAttempt((value) => value + 1);
            }
        });
        return () => subscription.unsubscribe();
    }, [signedIn]);

    const retry = useCallback(() => setAttempt((value) => value + 1), []);

    const logout = useCallback(() => {
        void supabase.auth.signOut({ scope: "local" }).finally(() => {
            window.location.href = "/";
        });
    }, []);

    return {
        user,
        isLoading,
        isAuthenticated: !!user,
        error,
        logout,
        retry,
    };
}
