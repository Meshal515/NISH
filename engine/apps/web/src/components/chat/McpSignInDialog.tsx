import { T, useGT } from "gt-react";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { ensureLocalApi } from "../../localApi";
import { nishText } from "../nish/text";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";

/** A step's outcome: the page to approve on (null: already signed in), or why it failed. */
export type McpSignInStep<A> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false; readonly message: string };

type SignIn =
  | { readonly phase: "starting" }
  | { readonly phase: "ready" | "finishing"; readonly url: string }
  | { readonly phase: "failed"; readonly url: string | null; readonly message: string };

/** NISH's app can catch the address the browser is sent back to; false where it can't. */
const listenForSignIn = (url: string): boolean =>
  (
    window as unknown as { NishNative?: { oauthListen?: (url: string) => boolean } }
  ).NishNative?.oauthListen?.(url) ?? false;

/**
 * The paste-back sign-in for an MCP server: the user approves in a browser, then pastes the
 * address it lands on, which is often a localhost page on another machine. Callers decide who
 * signs in, the agent or T3.
 */
export function useMcpSignInDialog(
  options: {
    readonly server: string;
    readonly start: () => Promise<McpSignInStep<string | null>>;
    readonly complete: (callbackUrl: string) => Promise<McpSignInStep<unknown>>;
  } | null,
) {
  const gt = useGT();
  const formId = useId();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const [signIn, setSignIn] = useState<SignIn | null>(null);
  const [callbackUrl, setCallbackUrl] = useState("");
  // Counts attempts, so a result that lands after a close or a restart changes nothing.
  const attempt = useRef(0);
  // True while the app is listening for the browser's way back, so nothing needs pasting.
  const [listening, setListening] = useState(false);
  // A second thread may report the same failure while the browser is open.
  const [active, setActive] = useState<typeof options>(null);

  const close = () => {
    attempt.current += 1;
    setSignIn(null);
    setActive(null);
    setListening(false);
  };
  const done = (server: string) => {
    close();
    toastManager.add({ type: "success", title: gt`Signed in to ${{ server }}` });
  };
  const begin = async () => {
    const flow = active ?? options;
    if (!flow) return;
    const current = ++attempt.current;
    setActive(flow);
    setSignIn({ phase: "starting" });
    setCallbackUrl("");
    setListening(false);
    const result = await flow.start();
    if (current !== attempt.current) return;
    if (!result.ok) {
      setSignIn({ phase: "failed", url: null, message: result.message });
    } else if (result.value === null) {
      done(flow.server);
    } else {
      setSignIn({ phase: "ready", url: result.value });
      setListening(listenForSignIn(result.value));
    }
  };
  const finish = async (url: string, address: string = callbackUrl) => {
    if (!active || address.trim().length === 0) return;
    const current = attempt.current;
    setSignIn({ phase: "finishing", url });
    const result = await active.complete(address.trim());
    if (current !== attempt.current) return;
    if (!result.ok) {
      setSignIn({ phase: "failed", url, message: result.message });
    } else {
      done(active.server);
    }
  };
  const url = signIn !== null && signIn.phase !== "starting" ? signIn.url : null;

  useEffect(() => {
    if (!listening || url === null) return;
    const onLanded = (event: Event) => {
      const address = (event as CustomEvent<string>).detail;
      setListening(false);
      setCallbackUrl(address);
      void finish(url, address);
    };
    window.addEventListener("nish-oauth", onLanded);
    return () => window.removeEventListener("nish-oauth", onLanded);
  });

  const dialog = active && (
    <Dialog
      open={signIn !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{gt`Sign in to ${{ server: active.server }}`}</DialogTitle>
          <DialogDescription>
            {listening ? (
              nishText.signInWaiting
            ) : (
              <T>
                Approve access in your browser. It then opens a page that may not load: copy that
                page's address and paste it here.
              </T>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {signIn?.phase === "starting" ? (
            <p className="text-sm text-muted-foreground">
              <T>Starting the sign-in…</T>
            </p>
          ) : null}
          {url !== null && listening ? (
            <div className="grid justify-items-start gap-1">
              <Button variant="outline" onClick={() => setListening(listenForSignIn(url))}>
                <ExternalLinkIcon aria-hidden />
                {nishText.signInOpen}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setListening(false)}>
                {nishText.signInPaste}
              </Button>
            </div>
          ) : url !== null ? (
            <form
              id={formId}
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void finish(url);
              }}
            >
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void ensureLocalApi().shell.openExternal(url)}
                >
                  <ExternalLinkIcon aria-hidden />
                  <T>Open sign-in page</T>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => copyToClipboard(url)}>
                  {isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
                  <T>Copy link</T>
                </Button>
              </div>
              <label className="grid gap-1.5 text-sm">
                <T>Address of the page your browser opened</T>
                <Input
                  // Browsers can hide `http://`, which the environment adds back.
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={callbackUrl}
                  maxLength={16_384}
                  disabled={signIn?.phase === "finishing"}
                  onChange={(event) => setCallbackUrl(event.target.value)}
                />
              </label>
            </form>
          ) : null}
          {signIn?.phase === "failed" ? (
            <p role="alert" className="mt-3 text-sm text-destructive-foreground">
              {signIn.message}
            </p>
          ) : null}
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" onClick={close}>
            <T>Cancel</T>
          </Button>
          {url === null && signIn?.phase === "failed" ? (
            <Button onClick={() => void begin()}>
              <T>Try again</T>
            </Button>
          ) : (
            <Button
              type="submit"
              form={formId}
              disabled={
                url === null || signIn?.phase === "finishing" || callbackUrl.trim().length === 0
              }
            >
              <T>Finish sign-in</T>
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );

  return { begin, dialog };
}
