import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { fromNodeHeaders } from "better-auth/node";
import { sdk, type AuthenticatedUser } from "./sdk";
import { getKoboAuth, mapToAppUser } from "../kobo-auth";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: AuthenticatedUser | null;
};
export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: AuthenticatedUser | null = null;
  try {
    if (opts.req.path.startsWith("/api/scheduled/")) {
      user = await sdk.authenticateRequest(opts.req);
    } else {
      const auth = await getKoboAuth();
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(opts.req.headers),
      });
      if (session?.user?.id) {
        user = (await mapToAppUser(
          session.user.id
        )) as AuthenticatedUser | null;
      }
    }
  } catch {
    user = null;
  }
  return { req: opts.req, res: opts.res, user };
}
