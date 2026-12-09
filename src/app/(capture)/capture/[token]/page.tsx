import { ShieldCheck } from "lucide-react";

import { peekHandoffState } from "@/lib/id-capture/handoff";

import { CaptureShell } from "@/app/(capture)/_components/CaptureShell";
import {
  CancelledPanel,
  ConsumedPanel,
  ExpiredPanel,
  InvalidPanel,
} from "@/app/(capture)/_components/TerminalStates";

import { redeemCaptureAction } from "./actions";

// This page reports live database state -- a cached TOKEN_CONSUMED served
// for a fresh token, or a cached continue screen served for a spent one,
// would both be wrong.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CaptureTokenPageProps = {
  params: Promise<{ token: string }>;
};

/**
 * The READY composition. Named ContinuePanel, not ReadyPanel, so it is
 * never confused with ReadyPlaceholder -- two different screens on two
 * different URLs, one before the redeem and one after. Defined inline
 * (not in _components/) because it is the one composition Phase 17
 * replaces outright, unlike the four terminal states and ReadyPlaceholder,
 * which survive unchanged.
 */
function ContinuePanel({ token }: { token: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <ShieldCheck
        aria-hidden="true"
        className="mb-4 h-10 w-10 text-capture-accent"
      />
      <h1 className="mb-2 text-xl font-semibold text-capture-ink">
        Continue on this phone
      </h1>
      <p className="mb-6 text-base text-capture-ink-muted">
        You scanned the code from your computer. Tap Continue to connect this
        phone — each code works once, so tap only when you&apos;re ready.
      </p>
      <form action={redeemCaptureAction} className="w-full">
        <input type="hidden" name="token" value={token} />
        <button
          type="submit"
          className="min-h-[48px] w-full rounded-[10px] bg-capture-accent font-semibold text-capture-canvas"
        >
          Continue
        </button>
      </form>
    </div>
  );
}

export default async function CaptureTokenPage({
  params,
}: CaptureTokenPageProps) {
  const { token } = await params;

  // The GET must consume nothing -- peekHandoffState is a read-only peek;
  // the token-consuming service call is never invoked during render
  // (16-04's <redeem_semantics>). See actions.ts for its one call site.
  const state = await peekHandoffState(token);

  let body: React.ReactNode;
  switch (state) {
    case "READY":
      body = <ContinuePanel token={token} />;
      break;
    case "EXPIRED":
      body = <ExpiredPanel />;
      break;
    case "ALREADY_CANCELLED":
      body = <CancelledPanel />;
      break;
    case "TOKEN_CONSUMED":
      body = <ConsumedPanel />;
      break;
    case "INVALID":
    default:
      // Defensive default: any HandoffState this page does not recognise
      // still falls through to InvalidPanel rather than rendering nothing.
      body = <InvalidPanel />;
      break;
  }

  return <CaptureShell>{body}</CaptureShell>;
}
