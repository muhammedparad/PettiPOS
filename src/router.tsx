import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { errorCode, isRetryable } from "./lib/errors";
import { routeTree } from "./routeTree.gen";

function createQueryClient() {
  let expiredNotice = 0;
  const onError = (e: unknown) => {
    const code = errorCode(e);
    if (code === "UNAUTHENTICATED") {
      // Session expired or was revoked: drop it so protected screens redirect to sign in.
      queryClient.setQueryData(["session"], { user: null, membership: null });
      if (Date.now() - expiredNotice > 10_000) {
        expiredNotice = Date.now();
        toast.error("Your session has ended. Please sign in again.");
      }
    } else if (code === "NO_SHOP") {
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    }
  };
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (n, e) => isRetryable(e) && n < 2,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
  return queryClient;
}

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = createQueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
