import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { AIToolsPanel } from "../src/components/AIToolsPanel";
import { calculateStatistics } from "../src/services/analysis-service";
import { DEFAULT_EXPORT_OPTIONS } from "../src/types/export-settings";
import type { Segment } from "../src/types/segment";
import { applyRemoval, getRemovedRanges } from "../src/utils/edit-ranges";

const segment = (id: string, startTime: number, endTime: number, isActive = false): Segment => ({
  id,
  type: "filler_word",
  startTime,
  endTime,
  isActive,
  content: id,
});
const detected = [segment("um", 1, 2), segment("uh", 4, 5, true)];

describe("applyRemoval", () => {
  it("keeps every detected item while removal is off, and the choices for later", () => {
    expect(getRemovedRanges(applyRemoval(detected, false), 10)).toEqual([]);
    expect(getRemovedRanges(applyRemoval(detected, true), 10)).toEqual([{ start: 1, end: 2 }]);
    expect(detected.map((s) => s.isActive)).toEqual([false, true]);
  });
});

describe("export switches", () => {
  function Panel({ segments, onToggle }: { segments: Segment[]; onToggle?: (id: string) => void }) {
    const [options, setOptions] = useState(DEFAULT_EXPORT_OPTIONS);
    const shown = applyRemoval(segments, options.removeDetected);
    return (
      <>
        <AIToolsPanel
          clipId="clip"
          videoPath="video.mp4"
          isAnalyzing={false}
          progress={0}
          stage=""
          segments={shown}
          statistics={segments.length > 0 ? calculateStatistics(shown, 10) : null}
          error={null}
          onAnalyze={() => {}}
          onSegmentToggle={onToggle ?? (() => {})}
          onFillersRemovedChange={() => {}}
          onReset={() => {}}
          exportOptions={options}
          onExportOptionsChange={setOptions}
        />
        <output>{JSON.stringify(options)}</output>
      </>
    );
  }
  const removal = () => screen.getByRole("checkbox", { name: "Remove detected items" });
  const audio = () => screen.getByRole("checkbox", { name: "Keep original audio quality" });

  it("can be switched off and on again", () => {
    render(<Panel segments={detected} />);
    expect(removal()).toBeChecked();
    expect(audio()).not.toBeChecked();
    expect(screen.getByText("10.0%")).toBeInTheDocument();

    fireEvent.click(removal());
    expect(removal()).not.toBeChecked();
    expect(screen.getByText("0.0%")).toBeInTheDocument();
    expect(screen.queryByText("OFF")).not.toBeInTheDocument();

    fireEvent.click(removal());
    expect(screen.getByText("10.0%")).toBeInTheDocument();
    expect(screen.getByText("OFF")).toBeInTheDocument();

    fireEvent.click(audio());
    expect(screen.getByRole("status")).toHaveTextContent(
      JSON.stringify({ removeDetected: true, keepOriginalAudio: true })
    );
  });

  it("offers the audio switch before anything is detected", () => {
    render(<Panel segments={[]} />);
    expect(audio()).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Remove detected items" })).toBeNull();
  });
});
