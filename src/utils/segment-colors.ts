/** One colour for each type of removal, the same on the waveform, below it and in the legend */

import type { Segment } from "../types/segment";

export type RemovalType = "filler_word" | "silence" | "transcript_cut" | "user_cut";

interface RemovalStyle {
  /** Name in the legend */
  label: string;
  /** Legend dot */
  dot: string;
  /** Block below the waveform */
  block: string;
  /** Waveform: background, loudest level and average level */
  background: string;
  peak: string;
  average: string;
}

export const REMOVAL_STYLES: Record<RemovalType, RemovalStyle> = {
  filler_word: {
    label: "Fillers",
    dot: "bg-[#d97706]",
    block: "bg-[#d97706]/35 border-[#d97706] hover:bg-[#d97706]/55",
    background: "#8a4b06",
    peak: "#d98a2b",
    average: "#f3bd74",
  },
  silence: {
    label: "Silences",
    dot: "bg-[#8b5cf6]",
    block: "bg-[#8b5cf6]/35 border-[#8b5cf6] hover:bg-[#8b5cf6]/55",
    background: "#5b35b0",
    peak: "#9f7bf0",
    average: "#cdbaf9",
  },
  transcript_cut: {
    label: "Deleted words",
    dot: "bg-[#db2777]",
    block: "bg-[#db2777]/35 border-[#db2777] hover:bg-[#db2777]/55",
    background: "#8f1a4e",
    peak: "#dc5a93",
    average: "#f2a9c8",
  },
  user_cut: {
    label: "Your cuts",
    dot: "bg-[#0891b2]",
    block: "bg-[#0891b2]/35 border-[#0891b2] hover:bg-[#0891b2]/55",
    background: "#056479",
    peak: "#2cb5d6",
    average: "#a5e3f1",
  },
};

export const REMOVAL_TYPES = Object.keys(REMOVAL_STYLES) as RemovalType[];

export function removalType(segment: Pick<Segment, "type">): RemovalType {
  return segment.type === "content" ? "filler_word" : segment.type;
}
