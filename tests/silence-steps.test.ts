import {
  DEFAULT_SILENCE_SECONDS,
  SILENCE_STEPS,
  formatSeconds,
  silenceStep,
} from "../src/utils/silence-steps";

describe("silence slider steps", () => {
  it("has 1 second in the middle and goes from below 1 to 10 seconds", () => {
    expect(SILENCE_STEPS[(SILENCE_STEPS.length - 1) / 2]).toBe(1);
    expect(SILENCE_STEPS[0]).toBeLessThan(1);
    expect(SILENCE_STEPS[SILENCE_STEPS.length - 1]).toBe(10);
  });

  it("takes bigger steps above 1 second", () => {
    const gaps = SILENCE_STEPS.slice(1).map((s, i) => s - SILENCE_STEPS[i]);
    gaps.slice(1).forEach((gap, i) => expect(gap).toBeGreaterThanOrEqual(gaps[i] - 1e-9));
  });

  it("starts at 2 seconds", () => {
    expect(SILENCE_STEPS[silenceStep(DEFAULT_SILENCE_SECONDS * 1000)]).toBe(2);
  });

  it("snaps an old value in milliseconds to the nearest step", () => {
    expect(SILENCE_STEPS[silenceStep(1900)]).toBe(2);
    expect(SILENCE_STEPS[silenceStep(500)]).toBe(0.5);
    expect(SILENCE_STEPS[silenceStep(60000)]).toBe(10);
  });

  it("shows seconds", () => {
    expect(formatSeconds(0.5)).toBe("0.5 s");
    expect(formatSeconds(1.25)).toBe("1.25 s");
    expect(formatSeconds(10)).toBe("10 s");
    expect(formatSeconds(0.30000000000000004)).toBe("0.3 s");
  });
});
