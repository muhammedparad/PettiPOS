import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Ban, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthLayout } from "@/components/sello/AuthLayout";
import { useAccountContext, useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

export const Route = createFileRoute("/account-status")({
  head: () => ({
    meta: [{ title: "Account Status — PettiPOS" }, { name: "robots", content: "noindex" }],
  }),
  component: AccountStatusPage,
});

function AccountStatusPage() {
  const { status } = useSession();
  const { data: ctx, refetch, isFetching } = useAccountContext(status !== "signedOut");
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (status === "signedOut") navigate({ to: "/signin" });
  }, [status, navigate]);

  const approval = ctx?.profile.approvalStatus;
  const subStatus = ctx?.subscription?.status;

  useEffect(() => {
    if (!ctx) return;
    if (
      approval === "approved" &&
      (!subStatus || subStatus === "free" || subStatus === "trial" || subStatus === "active")
    ) {
      navigate({ to: ctx.membership ? "/sell" : "/setup" });
    }
  }, [ctx, approval, subStatus, navigate]);

  const signOut = async () => {
    await authService.signOut();
    qc.clear();
    navigate({ to: "/signin" });
  };

  const isRejected = approval === "rejected";
  const isSuspended = approval === "suspended" || subStatus === "suspended";
  const isExpired = subStatus === "expired" || subStatus === "cancelled";

  const title = isRejected
    ? "Registration Not Approved"
    : isSuspended
      ? "Access Suspended"
      : isExpired
        ? "Subscription Expired"
        : "Account Access Restricted";

  const subtitle = isRejected
    ? ctx?.profile.rejectionReason || "Your registration could not be approved at this time."
    : isSuspended
      ? ctx?.profile.rejectionReason ||
        "Your account or shop access has been suspended by an administrator."
      : "Your trial or plan period has ended. Your business data is safely preserved.";

  return (
    <AuthLayout
      title={title}
      subtitle={subtitle}
      panelTitle="Account Status"
      panelSubtitle="Your business records remain safely preserved. Contact support or an administrator for assistance."
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
            {isRejected || isSuspended ? (
              <Ban className="size-5" />
            ) : (
              <AlertTriangle className="size-5" />
            )}
          </div>
          <div className="text-sm text-slate-700">
            <p className="font-semibold text-slate-900">{ctx?.profile.email}</p>
            <p className="mt-1 leading-relaxed">
              {isExpired
                ? "Please contact your PettiPOS administrator to renew or upgrade your shop plan."
                : "If you believe this was a mistake, reach out to support or refresh to check updated status."}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {isExpired && (
            <Button
              type="button"
              size="xl"
              onClick={() => navigate({ to: "/subscription" })}
              className="w-full h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold"
            >
              Manage or Renew Subscription
            </Button>
          )}
          <Button
            type="button"
            size="xl"
            onClick={() => refetch()}
            disabled={isFetching}
            className="w-full h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold"
          >
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh Status
          </Button>
          <Button type="button" variant="ghost" onClick={signOut} className="w-full text-slate-600">
            <LogOut className="size-4" />
            Sign Out
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
