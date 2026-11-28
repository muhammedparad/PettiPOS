import { createServerFn } from "@tanstack/react-start";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { Membership, User } from "@/lib/domain/types";
import {
  accountSchema,
  emailOnlySchema,
  newPasswordSchema,
  parseInput,
  signInSchema,
  signUpSchema,
} from "@/lib/domain/validation";
import { check, mapAuthError, run, safeNext, siteOrigin } from "@/lib/server/run.server";
import { getSupabaseServerClient } from "@/lib/server/supabase.server";

// Authentication. The browser posts credentials to these server functions; Supabase Auth
// session tokens are stored only in httpOnly cookies set by the server.

export type SessionInfo = { user: User | null; membership: Membership | null };

function toUser(u: SupabaseUser): User {
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    typeof meta["full_name"] === "string"
      ? meta["full_name"]
      : typeof meta["name"] === "string"
        ? meta["name"]
        : "";
  const user: User = {
    id: u.id,
    email: u.email ?? "",
    name: name || (u.email ?? "").split("@")[0] || "Owner",
    emailConfirmed: !!u.email_confirmed_at,
  };
  if (u.new_email) user.pendingEmail = u.new_email;
  return user;
}

async function sessionInfo(
  supabase: ReturnType<typeof getSupabaseServerClient>,
): Promise<SessionInfo> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    if (
      error &&
      error.name !== "AuthSessionMissingError" &&
      error.status !== 401 &&
      error.status !== 403
    ) {
      const mapped = mapAuthError(error);
      if (mapped.code !== "UNAUTHENTICATED") throw mapped;
    }
    return { user: null, membership: null };
  }
  const membership = check(await supabase.rpc("get_my_shop")) as Membership | null;
  return { user: toUser(data.user), membership: membership ?? null };
}

/** Current user + shop membership, verified with Supabase Auth (not just decoded). */
export const getSessionFn = createServerFn({ method: "POST" }).handler(() =>
  run(() => sessionInfo(getSupabaseServerClient())),
);

export const signUpFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      name: string;
      email: string;
      phone: string;
      password: string;
      planSlug?: string | undefined;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(signUpSchema, data);
      const supabase = getSupabaseServerClient();
      const planParam = data.planSlug ? `&plan=${encodeURIComponent(data.planSlug)}` : "";
      const { data: res, error } = await supabase.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
          data: {
            full_name: input.name,
            phone: input.phone,
            selected_plan: data.planSlug ?? "starter-free",
          },
          emailRedirectTo: `${siteOrigin()}/auth/callback?next=/pending${planParam}`,
        },
      });
      if (error) throw mapAuthError(error);
      // With email confirmation on, Supabase returns no session (and hides whether the email exists).
      if (!res.session) return { needsConfirmation: true as const, session: null };
      // Register account intent + selected plan + phone on backend immediately
      await supabase.rpc("register_account_intent", {
        p_plan_slug: data.planSlug ?? null,
        p_full_name: input.name,
        p_phone: input.phone,
      });
      return { needsConfirmation: false as const, session: await sessionInfo(supabase) };
    }),
  );

export const signInFn = createServerFn({ method: "POST" })
  .validator((d: { email: string; password: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(signInSchema, data);
      const supabase = getSupabaseServerClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error) throw mapAuthError(error);
      return sessionInfo(supabase);
    }),
  );

export const signOutFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
    // Revokes this device's refresh token and clears the auth cookies.
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error && error.name !== "AuthSessionMissingError") throw mapAuthError(error);
    return true;
  }),
);

export const requestPasswordResetFn = createServerFn({ method: "POST" })
  .validator((d: { email: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(emailOnlySchema, data);
      const supabase = getSupabaseServerClient();
      const { error } = await supabase.auth.resetPasswordForEmail(input.email, {
        redirectTo: `${siteOrigin()}/auth/callback?next=/reset-password`,
      });
      // Never reveal whether an account exists; only surface rate limiting.
      if (error) {
        const mapped = mapAuthError(error);
        if (mapped.code === "RATE_LIMITED") throw mapped;
        console.error("[pettipos] password reset request failed:", error.message);
      }
      return true;
    }),
  );

export const resendConfirmationFn = createServerFn({ method: "POST" })
  .validator((d: { email: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(emailOnlySchema, data);
      const supabase = getSupabaseServerClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: input.email,
        options: { emailRedirectTo: `${siteOrigin()}/auth/callback?next=/pending` },
      });
      if (error) {
        const mapped = mapAuthError(error);
        if (mapped.code === "RATE_LIMITED") throw mapped;
      }
      return true;
    }),
  );

export const verifySignupOtpFn = createServerFn({ method: "POST" })
  .validator((d: { email: string; token: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(emailOnlySchema, { email: data.email });
      const cleanToken =
        typeof data.token === "string" ? data.token.replace(/\s+/g, "").trim() : "";
      if (!/^[0-9]{6,8}$/.test(cleanToken)) {
        throw new AppError("VALIDATION", "Enter the 6-digit verification code from your email.", {
          field: "otp",
        });
      }
      const supabase = getSupabaseServerClient();
      const { error } = await supabase.auth.verifyOtp({
        email: input.email,
        token: cleanToken,
        type: "signup",
      });
      if (error) {
        const mapped = mapAuthError(error);
        if (mapped.code === "AUTH_LINK_INVALID") {
          throw new AppError(
            "AUTH_LINK_INVALID",
            "That code is invalid or expired. Check your email (and spam folder) or request a new code.",
          );
        }
        throw mapped;
      }
      const { data: authUser } = await supabase.auth.getUser();
      const meta = (authUser.user?.user_metadata ?? {}) as Record<string, unknown>;
      await supabase.rpc("register_account_intent", {
        p_plan_slug: typeof meta["selected_plan"] === "string" ? meta["selected_plan"] : null,
        p_full_name: typeof meta["full_name"] === "string" ? meta["full_name"] : null,
        p_phone: typeof meta["phone"] === "string" ? meta["phone"] : null,
      });
      return { session: await sessionInfo(supabase) };
    }),
  );

type OtpType = "signup" | "recovery" | "email" | "email_change" | "invite" | "magiclink";
const otpTypes: OtpType[] = ["signup", "recovery", "email", "email_change", "invite", "magiclink"];

/** Completes an email link: PKCE `code` or `token_hash` + `type` (works across devices). */
export const completeAuthLinkFn = createServerFn({ method: "POST" })
  .validator((d: { code?: string; tokenHash?: string; type?: string; next?: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const type: string | undefined = data.type;
      if (data.tokenHash && typeof data.tokenHash === "string") {
        if (!type || !otpTypes.includes(type as OtpType)) throw new AppError("AUTH_LINK_INVALID");
        const { error } = await supabase.auth.verifyOtp({
          token_hash: data.tokenHash,
          type: type as OtpType,
        });
        if (error) throw mapAuthError(error);
      } else if (data.code && typeof data.code === "string") {
        const { error } = await supabase.auth.exchangeCodeForSession(data.code);
        if (error) throw mapAuthError(error);
      } else {
        throw new AppError("AUTH_LINK_INVALID");
      }
      if (type !== "recovery") {
        const { data: authUser } = await supabase.auth.getUser();
        const meta = (authUser.user?.user_metadata ?? {}) as Record<string, unknown>;
        const planSlug = typeof meta["selected_plan"] === "string" ? meta["selected_plan"] : null;
        const fullName = typeof meta["full_name"] === "string" ? meta["full_name"] : null;
        const phone = typeof meta["phone"] === "string" ? meta["phone"] : null;
        await supabase.rpc("register_account_intent", {
          p_plan_slug: planSlug,
          p_full_name: fullName,
          p_phone: phone,
        });
      }
      const next = safeNext(data.next, type === "recovery" ? "/reset-password" : "/sell");
      return { next, session: await sessionInfo(supabase) };
    }),
  );

export const updatePasswordFn = createServerFn({ method: "POST" })
  .validator((d: { password: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(newPasswordSchema, data);
      const supabase = getSupabaseServerClient();
      const { data: s } = await supabase.auth.getSession();
      if (!s.session)
        throw new AppError("AUTH_LINK_INVALID", "Your reset link has expired. Request a new one.");
      const { error } = await supabase.auth.updateUser({ password: input.password });
      if (error) throw mapAuthError(error);
      return sessionInfo(supabase);
    }),
  );

export const updateAccountFn = createServerFn({ method: "POST" })
  .validator((d: { name: string; email: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(accountSchema, data);
      const supabase = getSupabaseServerClient();
      const { data: current, error: getErr } = await supabase.auth.getUser();
      if (getErr || !current.user) throw new AppError("UNAUTHENTICATED");
      const emailChanged = input.email !== (current.user.email ?? "").toLowerCase();
      const { error } = await supabase.auth.updateUser(
        emailChanged
          ? { email: input.email, data: { full_name: input.name } }
          : { data: { full_name: input.name } },
        { emailRedirectTo: `${siteOrigin()}/auth/callback?next=/more` },
      );
      if (error) throw mapAuthError(error);
      return { emailChangePending: emailChanged, session: await sessionInfo(supabase) };
    }),
  );
