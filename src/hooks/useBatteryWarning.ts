/**
 * Warns before a slow speech model runs on battery.
 *
 * The person chooses: switch to Small, keep their model, or not start at all.
 * Nothing changes unless they pick it.
 */

import { useCallback, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** localStorage key: "1" once the person asked not to be warned again */
export const BATTERY_WARNING_OFF_KEY = "batteryWarningOff";

/** Models slow enough to take longer than the video and drain the battery */
const SLOW_MODELS = ["large", "medium"];

interface ModelInfo {
  name: string;
  sizeBytes: number;
  isDownloaded: boolean;
}

export interface BatteryWarning {
  /** The slow model that is chosen in Settings */
  model: string;
  /** Bytes to download before Small can be used, 0 when it is already there */
  smallDownload: number;
}

export type BatteryChoice = "small" | "keep" | "cancel";

export function useBatteryWarning() {
  const [warning, setWarning] = useState<BatteryWarning | null>(null);
  const answerRef = useRef<((goAhead: boolean) => void) | null>(null);

  /** Whether to go ahead. Asks first when a slow model would run on battery. */
  const confirmPower = useCallback(async (): Promise<boolean> => {
    if (localStorage.getItem(BATTERY_WARNING_OFF_KEY) === "1") return true;
    let model: string;
    let models: ModelInfo[];
    try {
      const [power, active] = await Promise.all([
        invoke<string>("get_power_source"),
        invoke<string>("get_active_model"),
      ]);
      if (power !== "battery" || !SLOW_MODELS.includes(active)) return true;
      model = active;
      models = await invoke<ModelInfo[]>("get_available_models");
    } catch {
      return true;
    }
    const small = models.find((m) => m.name === "small");
    return new Promise<boolean>((resolve) => {
      answerRef.current = resolve;
      setWarning({
        model,
        smallDownload: small && !small.isDownloaded ? small.sizeBytes : 0,
      });
    });
  }, []);

  const answer = useCallback(async (choice: BatteryChoice, dontWarnAgain: boolean) => {
    if (dontWarnAgain && choice !== "cancel") {
      localStorage.setItem(BATTERY_WARNING_OFF_KEY, "1");
    }
    if (choice === "small") {
      try {
        await invoke("set_active_model", { modelName: "small" });
      } catch (err) {
        console.error("[BatteryWarning] Could not switch to Small:", err);
      }
    }
    setWarning(null);
    answerRef.current?.(choice !== "cancel");
    answerRef.current = null;
  }, []);

  return { warning, confirmPower, answer };
}
