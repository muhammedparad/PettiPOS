import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Clock, Download, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthLayout } from "@/components/sello/AuthLayout";
import { qk, useAccountContext, useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

export const Route = createFileRoute("/pending")({
  head: () => ({
    meta: [{ title: "Pending Approval — PettiPOS" }, { name: "robots", content: "noindex" }],
  }),
  component: PendingApproval,
});

function PendingApproval() {
  const { status } = useSession();
  const { data: ctx, refetch, isFetching } = useAccountContext(status !== "signedOut");
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (status === "signedOut") {
      navigate({ to: "/signin" });
      return;
    }
    if (!ctx) return;
    if (ctx.profile.isSuperAdmin) {
      navigate({ to: "/admin" });
    } else if (ctx.profile.approvalStatus === "approved") {
      navigate({ to: ctx.membership ? "/sell" : "/setup" });
    } else if (
      ctx.profile.approvalStatus === "rejected" ||
      ctx.profile.approvalStatus === "suspended"
    ) {
      navigate({ to: "/account-status" });
    }
  }, [status, ctx, navigate]);

  const signOut = async () => {
    await authService.signOut();
    qc.clear();
    navigate({ to: "/signin" });
  };

  return (
    <AuthLayout
      title="Pending Approval"
      subtitle="Your PettiPOS account is registered and awaiting Super Admin review."
      panelTitle="Almost Ready!"
      panelSubtitle="Our team reviews every new shop registration to keep the platform safe and reliable."
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3.5 rounded-2xl border border-purple-200 bg-purple-50/70 p-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-purple-100 text-[#6302D1]">
            <Clock className="size-5" />
          </div>
          <div className="text-sm">
            <p className="font-semibold text-slate-900">
              {ctx?.profile.email || "Account under review"}
            </p>
            <p className="mt-1 text-slate-600 leading-relaxed">
              Once a Super Admin approves your account, you can set up your shop and start selling
              immediately.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <Button
            asChild
            size="xl"
            className="w-full h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold"
          >
            <Link to="/sell">
              Explore App in Preview Mode
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="xl"
            className="w-full h-12 rounded-xl border-purple-200 text-[#6302D1] hover:bg-purple-50 font-semibold"
          >
            <Link to="/install">
              <Download className="size-4" />
              Install PettiPOS App
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xl"
            onClick={() => refetch()}
            disabled={isFetching}
            className="w-full h-11 rounded-xl font-medium"
          >
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            Check Approval Status
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={signOut}
            className="w-full text-slate-600 hover:text-slate-900"
          >
            <LogOut className="size-4" />
            Sign Out
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
