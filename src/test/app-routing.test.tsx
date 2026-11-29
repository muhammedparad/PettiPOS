import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

  it("matches a page for / instead of falling back to not found", () => {
    const matches = router.matchRoutes("/");
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it.each([
    ["/dashboard", "/dashboard"],
    ["/sell", "/sell"],
    ["/products", "/products"],
    ["/sales", "/sales"],
    ["/customers", "/customers"],
    ["/more", "/more"],
    ["/subscription", "/subscription"],
    ["/business", "/business"],
    ["/setup", "/setup"],
    ["/install", "/install"],
    ["/pending", "/pending"],
    ["/account-status", "/account-status"],
    ["/admin", "/admin"],
    ["/signin", "/signin"],
    ["/signup", "/signup"],
    ["/privacy", "/privacy"],
    ["/terms", "/terms"],
    ["/auth/callback", "/auth/callback"],
    ["/reset-password", "/reset-password"],
    ["/r/AbCdEfGhIjKlMnOpQrStUvWxYz012345", "/r/$token"],
  ])("matches %s", (path, id) => {
    expect(router.matchRoutes(path).at(-1)?.routeId).toBe(id);
  });
});
