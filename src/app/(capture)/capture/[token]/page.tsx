import { ShieldCheck } from "lucide-react";

import { peekHandoffState } from "@/lib/id-capture/handoff";

import { CaptureShell } from "@/app/(capture)/_components/CaptureShell";
import {
  CancelledPanel,
  ConsumedPanel,
  ExpiredPanel,
  InvalidPanel,
  StatePanel,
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
  // The message centers; the button sits at the bottom of the page, in
  // thumb reach (both are flex children of CaptureShell's column).
  return (
    <>
      <StatePanel icon={ShieldCheck} tone="brand" title="Continue on this phone">
        You scanned the code from your computer. Tap Continue to connect this
        phone — each code works once, so tap only when you&apos;re ready.
      </StatePanel>
      <form action={redeemCaptureAction} className="w-full">
        <input type="hidden" name="token" value={token} />
        <button
          type="submit"
          className="h-12 w-full rounded-full bg-lf text-[16px] font-medium text-white transition-[scale] duration-[120ms] ease-out outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          Continue
        </button>
      </form>
    </>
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
