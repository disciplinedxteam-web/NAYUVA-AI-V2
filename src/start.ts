import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { securityMessage, validationSentence } from "./lib/security";
import { announceSecurity } from "./lib/security-events";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// Every server action passes through here. In the browser a refused action (403 wrong role, 429 too many
// requests) is handed to the full-screen security notice; on the server a failed input check becomes a
// clean 400 with one plain sentence instead of a raw list of issues.
const securityMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      throw announceSecurity(error);
    }
  })
  .server(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      const sentence = validationSentence(error);
      if (sentence === null) throw error;
      const { setResponseStatus } = await import("@tanstack/react-start/server");
      setResponseStatus(400);
      throw new Error(securityMessage({ status: 400, reason: sentence }));
    }
  });

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth, securityMiddleware],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
