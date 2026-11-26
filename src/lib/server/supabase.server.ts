import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getCookies, getRequestProtocol, setCookie } from "@tanstack/react-start/server";
import { AppError } from "@/lib/errors";

// Server-only Supabase access. The browser never talks to Supabase directly and never
// holds tokens: the session lives in httpOnly, SameSite=Lax cookies that only these
// server functions can read. Only the public (anon/publishable) key is used — every
// query runs as the signed-in user, so Row-Level Security applies to all of them.
// The service-role key is not needed and must never be configured here.

function env(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return fromProcess || undefined;
}

export function supabaseConfig() {
  const url = import.meta.env.VITE_SUPABASE_URL || env("SUPABASE_URL") || env("VITE_SUPABASE_URL");
  const key =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    env("SUPABASE_PUBLISHABLE_KEY") ||
    env("SUPABASE_ANON_KEY") ||
    env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) throw new AppError("CONFIG_MISSING");
  return { url, key };
}

function isSecureRequest() {
  try {
    return getRequestProtocol({ xForwardedProto: true }) === "https";
  } catch {
    return true;
  }
}

/** Per-request client bound to the caller's session cookies. */
export function getSupabaseServerClient(): SupabaseClient {
  const { url, key } = supabaseConfig();
  const secure = isSecureRequest();
  const cookieOptions = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
  return createServerClient(url, key, {
    cookieOptions,
    cookies: {
      getAll: () => Object.entries(getCookies()).map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value, options } of cookies)
          setCookie(name, value, { ...options, ...cookieOptions });
      },
    },
    auth: {
      flowType: "pkce",
      detectSessionInUrl: false,
      autoRefreshToken: false,
      persistSession: true,
    },
  });
}

/** Cookie-less anonymous client for public endpoints (receipt links). */
export function getSupabaseAnonClient(): SupabaseClient {
  const { url, key } = supabaseConfig();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
