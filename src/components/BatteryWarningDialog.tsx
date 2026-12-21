/**
 * Shown before a slow speech model runs on battery. The person picks what happens.
 */

import { useState } from "react";
import { BatteryWarning as BatteryIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Button } from "./ui/button";
import type { BatteryChoice, BatteryWarning } from "@hooks/useBatteryWarning";

export interface BatteryWarningDialogProps {
  warning: BatteryWarning | null;
  onAnswer: (choice: BatteryChoice, dontWarnAgain: boolean) => void;
}

const capitalize = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function BatteryWarningDialog({ warning, onAnswer }: BatteryWarningDialogProps) {
  const [dontWarnAgain, setDontWarnAgain] = useState(false);
  const model = capitalize(warning?.model ?? "");
  const download = warning?.smallDownload
    ? ` (${Math.round(warning.smallDownload / 1024 / 1024)} MB download)`
    : "";
  const choose = (choice: BatteryChoice) => {
    onAnswer(choice, dontWarnAgain);
    setDontWarnAgain(false);
  };

  return (
    <Dialog open={warning !== null} onOpenChange={(open) => !open && choose("cancel")}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <BatteryIcon className="w-5 h-5 text-warning-text" />
            <DialogTitle>Running on battery</DialogTitle>
          </div>
          <DialogDescription>
            The {model} model works the processor and graphics hard. On battery it can take
            longer than the video itself and drain the battery quickly.
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-foreground py-3">
          The Small model is several times faster and uses far less power, but it is a little
          less accurate. You can change the model at any time in Settings.
        </p>

        <label className="flex items-center gap-2 pb-2 text-sm text-muted-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontWarnAgain}
            onChange={(e) => setDontWarnAgain(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          Don't warn me again
        </label>

        <DialogFooter>
          <Button variant="outline" onClick={() => choose("keep")}>
            Keep {model}
          </Button>
          <Button onClick={() => choose("small")} autoFocus>
            Switch to Small{download}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
