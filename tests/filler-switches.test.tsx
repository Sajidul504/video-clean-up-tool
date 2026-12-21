import { act, fireEvent, render, screen } from "@testing-library/react";
import { AIToolsPanel } from "../src/components/AIToolsPanel";
import { useAnalysis } from "../src/hooks/useAnalysis";
import { calculateStatistics } from "../src/services/analysis-service";
import { DEFAULT_EXPORT_OPTIONS } from "../src/types/export-settings";
import { fillerGroup } from "../src/utils/filler-groups";
import type { Segment } from "../src/types/segment";

const listeners: Record<string, (data: unknown) => void> = {};
jest.mock("../src/hooks/useTauriEvent", () => ({
  useTauriEvent: (name: string, { onEvent }: { onEvent: (data: unknown) => void }) => {
    listeners[name] = onEvent;
  },
}));
jest.mock("../src/services/analysis-service", () => ({
  ...jest.requireActual("../src/services/analysis-service"),
  analyzeVideoFull: async () => {},
}));

const found = ["um", "like", "uh", "like", "you know", "silence"].map((content, i) => ({
  id: `${content}-${i}`,
  clip_id: "clip",
  start_time: i,
  end_time: i + 0.5,
  duration: 0.5,
  segment_type: content === "silence" ? "silence" : "filler_word",
  is_active: false,
  confidence: 0.9,
  manually_edited: false,
  content,
}));

function Panel() {
  const { state, analyzeVideo, toggleSegment, setFillersRemoved, reset } = useAnalysis();
  return (
    <>
      <AIToolsPanel
        clipId="clip"
        videoPath="video.mp4"
        {...state}
        onAnalyze={analyzeVideo}
        onSegmentToggle={toggleSegment}
        onFillersRemovedChange={setFillersRemoved}
        onReset={reset}
        exportOptions={DEFAULT_EXPORT_OPTIONS}
        onExportOptionsChange={() => {}}
      />
      <output>{state.segments.filter((s) => !s.isActive).map((s) => s.content).join()}</output>
    </>
  );
}

async function analyze() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Analyze Video" }));
  });
  act(() =>
    listeners["analysis-complete"]({ clip_id: "clip", segments: found, statistics: calculateStatistics([], 10) })
  );
}
const cut = () => screen.getByRole("status").textContent;
const switchFor = (name: string) => screen.getByRole("checkbox", { name: `Cut "${name}"` });

beforeEach(() => localStorage.clear());

it("switches all filler words of one kind off and on, and nothing else", async () => {
  render(<Panel />);
  await analyze();
  expect(cut()).toBe("um,like,uh,like,you know,silence");

  fireEvent.click(switchFor("like"));
  expect(cut()).toBe("um,uh,you know,silence");
  expect(switchFor("like")).not.toBeChecked();
  fireEvent.click(switchFor("um, uh"));
  expect(cut()).toBe("you know,silence");
  fireEvent.click(switchFor("like"));
  expect(cut()).toBe("like,like,you know,silence");
});

it("remembers the choice for the next analysis", async () => {
  const { unmount } = render(<Panel />);
  await analyze();
  fireEvent.click(switchFor("like"));
  unmount();
  render(<Panel />);
  await analyze();
  expect(cut()).toBe("um,uh,you know,silence");
});

it("shows how many of a kind are cut", async () => {
  render(<Panel />);
  await analyze();
  expect(screen.getAllByText("2 of 2")).toHaveLength(2);
  fireEvent.click(screen.getAllByText("like", { selector: "p" })[0]);
  expect(screen.getByText("1 of 2")).toBeInTheDocument();
  expect(switchFor("like")).toBeChecked();
});

it("puts every spelling of a hesitation sound in one group", () => {
  const group = (content: string) => fillerGroup({ type: "filler_word", content } as Segment);
  for (const word of ["um", "umm", "uh", "uhh", "uhm", "er", "erm", "hm", "hmm", "mm"]) {
    expect(group(word)).toBe("um, uh");
  }
  expect(group("like")).toBe("like");
  expect(fillerGroup({ type: "silence", content: "silence" } as Segment)).toBeNull();
});
