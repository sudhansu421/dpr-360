import { Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { promptInstall, useInstallState } from "@/lib/install-prompt";

/** One-tap install where the browser allows it, otherwise the steps for this phone. */
export function InstallCard() {
  const state = useInstallState();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Smartphone className="size-4" /> App on the phone
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {state === "installed" ? (
          <p>Nirvanta is installed on this device. Open it from the home screen.</p>
        ) : state === "can-prompt" ? (
          <>
            <p className="text-muted-foreground">
              Put Nirvanta on the home screen so site staff open it like any other app.
            </p>
            <Button size="sm" onClick={() => void promptInstall()}>
              Install app
            </Button>
          </>
        ) : state === "ios" ? (
          <p className="text-muted-foreground">
            On iPhone: open this site in Safari, tap the Share button, then{" "}
            <b>Add to Home Screen</b>.
          </p>
        ) : (
          <p className="text-muted-foreground">
            On Android: open this site in Chrome, tap the ⋮ menu, then <b>Install app</b> or{" "}
            <b>Add to Home screen</b>. On iPhone: Safari → Share → <b>Add to Home Screen</b>.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          The app needs internet; it doesn't work offline yet.
        </p>
      </CardContent>
    </Card>
  );
}

/** Small menu entry: only shown when the browser can install right away. */
export function InstallMenuButton({ onDone }: { onDone?: () => void }) {
  const state = useInstallState();
  if (state !== "can-prompt") return null;
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      onClick={() => {
        void promptInstall().finally(onDone);
      }}
    >
      <Smartphone className="mr-1 size-4" /> Install app
    </Button>
  );
}
