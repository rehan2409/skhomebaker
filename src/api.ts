// Typed RPC client. Same call surface as the original Hatch SDK client:
// api.<action>(args).
//
// Primary route: POST /api/actions (Vercel Serverless Function + Turso).
// Local fallback: if the database is not connected yet the API returns a
// JSON error with code "DB_NOT_CONFIGURED", and if there is no backend at
// all that POST returns a 404 HTML page / fails outright — in both cases
// the identical action is served locally from localStorage by localApi.ts,
// with the exact same response shapes, so the UI/UX is unchanged and the
// site works before Turso is connected. Any other well-formed JSON
// envelope from the real backend (including { ok: false, error }
// validation errors) is always honoured and never falls back.
import type { Actions } from "./types";
import { localCall } from "./localApi";

let backendUnavailable = false;

async function call<K extends keyof Actions>(
  action: K,
  args: Actions[K]["req"],
): Promise<Actions[K]["res"]> {
  if (!backendUnavailable) {
    try {
      const res = await fetch("/api/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, args }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; result: Actions[K]["res"] }
        | { ok: false; error: string; code?: string }
        | null;
      if (data && typeof data.ok === "boolean") {
        if (data.ok) return data.result;
        if (data.code === "DB_NOT_CONFIGURED") {
          // Turso not connected yet: use the local fallback for this session.
          backendUnavailable = true;
        } else {
          throw new Error(data.error || "Something went wrong.");
        }
      }
      // Non-JSON response (e.g. GitHub Pages 404 page): no backend here.
      backendUnavailable = true;
    } catch (e) {
      // A backend validation error is thrown above as a plain Error with the
      // server's message; a network failure (TypeError) means no backend.
      if (e instanceof Error && !(e instanceof TypeError)) throw e;
      backendUnavailable = true;
    }
  }
  return localCall(action, args);
}

export const api = new Proxy(
  {} as { [K in keyof Actions]: (args: Actions[K]["req"]) => Promise<Actions[K]["res"]> },
  {
    get: (_t, prop: string) =>
      (args: unknown) => call(prop as keyof Actions, args as never),
  },
);

export type { ApiResponse } from "./types";
