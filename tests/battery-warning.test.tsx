import { act, fireEvent, render, screen } from "@testing-library/react";
import { BatteryWarningDialog } from "../src/components/BatteryWarningDialog";
import { BATTERY_WARNING_OFF_KEY, useBatteryWarning } from "../src/hooks/useBatteryWarning";

let power = "battery";
let model = "large";
const calls: [string, unknown][] = [];
jest.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args?: unknown) => {
    calls.push([command, args]);
    if (command === "get_power_source") return power;
    if (command === "get_active_model") return model;
    if (command === "get_available_models") {
      return [{ name: "small", sizeBytes: 466 * 1024 * 1024, isDownloaded: true }];
    }
  },
}));

let goAhead: Promise<boolean>;
function Analyze() {
  const { warning, confirmPower, answer } = useBatteryWarning();
  return (
    <>
      <button onClick={() => (goAhead = confirmPower())}>Analyze</button>
      <BatteryWarningDialog warning={warning} onAnswer={answer} />
    </>
  );
}

async function analyze() {
  render(<Analyze />);
  await act(async () => {
    fireEvent.click(screen.getByText("Analyze"));
  });
}

beforeEach(() => {
  power = "battery";
  model = "large";
  calls.length = 0;
  localStorage.clear();
});

describe("battery warning", () => {
  it("asks before Large runs on battery, and switching to Small goes ahead", async () => {
    await analyze();
    expect(screen.getByText("Running on battery")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("Switch to Small"));
    });
    await expect(goAhead).resolves.toBe(true);
    expect(calls).toContainEqual(["set_active_model", { modelName: "small" }]);
    expect(screen.queryByText("Running on battery")).toBeNull();
  });

  it("keeps the chosen model when asked to", async () => {
    await analyze();
    await act(async () => {
      fireEvent.click(screen.getByText("Keep Large"));
    });
    await expect(goAhead).resolves.toBe(true);
    expect(calls.some(([command]) => command === "set_active_model")).toBe(false);
  });

  it("does not start when the warning is closed", async () => {
    await analyze();
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    await expect(goAhead).resolves.toBe(false);
  });

  it("stays quiet when plugged in or with a fast model", async () => {
    power = "mains";
    await analyze();
    await expect(goAhead).resolves.toBe(true);
    expect(screen.queryByText("Running on battery")).toBeNull();

    power = "battery";
    model = "small";
    fireEvent.click(screen.getAllByText("Analyze")[0]);
    await expect(goAhead).resolves.toBe(true);
  });

  it("stops warning once told to", async () => {
    await analyze();
    fireEvent.click(screen.getByLabelText("Don't warn me again"));
    await act(async () => {
      fireEvent.click(screen.getByText("Keep Large"));
    });
    expect(localStorage.getItem(BATTERY_WARNING_OFF_KEY)).toBe("1");

    calls.length = 0;
    fireEvent.click(screen.getByText("Analyze"));
    await expect(goAhead).resolves.toBe(true);
    expect(calls).toEqual([]);
  });
});
