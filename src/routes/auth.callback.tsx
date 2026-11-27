import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthLayout } from "@/components/sello/AuthLayout";
import { errorMessage } from "@/lib/errors";
import { useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

type Search = {
  code?: string;
  token_hash?: string;
  type?: string;
  next?: string;
  error_description?: string;
};
const str = (v: unknown) => (typeof v === "string" && v.length < 2048 ? v : undefined);

export const Route = createFileRoute("/auth/callback")({
  head: () => ({
    meta: [{ title: "Signing you in — PettiPOS" }, { name: "robots", content: "noindex" }],
  }),
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    for (const k of ["code", "token_hash", "type", "next", "error_description"] as const) {
      const v = str(s[k]);
      if (v) out[k] = v;
    }
    return out;
  },
  component: AuthCallback,
});

/** Landing page for links in Supabase emails (sign-up confirmation, password reset, email change). */
function AuthCallback() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setSession } = useSession();
  const [error, setError] = useState<string | null>(search.error_description ?? null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || error) return;
    started.current = true;
    authService
      .completeLink({
        ...(search.code ? { code: search.code } : {}),
        ...(search.token_hash ? { tokenHash: search.token_hash } : {}),
        ...(search.type ? { type: search.type } : {}),
        ...(search.next ? { next: search.next } : {}),
      })
      .then(({ next, session }) => {
        qc.clear();
        setSession(session);
        const target = next === "/sell" && !session.membership ? "/setup" : next;
        navigate({ to: target, replace: true });
      })
      .catch((e) => setError(errorMessage(e)));
  }, [search, error, navigate, qc, setSession]);

  if (error) {
    return (
      <AuthLayout
        title="This link didn't work"
        subtitle={`${error} Links expire after a while and can be used once.`}
      >
        <div className="space-y-3">
          <Button size="xl" className="w-full" asChild>
            <Link to="/signin">Back to sign in</Link>
          </Button>
          <Button size="xl" variant="ghost" className="w-full" asChild>
            <Link to="/signin" search={{ reset: "1" }}>
              Send a new reset link
            </Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Signing you in…" subtitle="This only takes a moment.">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </AuthLayout>
  );
}
