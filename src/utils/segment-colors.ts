/**
 * One colour for each type of removal, the same on the waveform, below it and in the legend.
 * The colours are from the secondary palette of Southern Virginia University.
 */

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
    // Yellow Sunset
    dot: "bg-[#ffb703]",
    block: "bg-[#ffb703]/35 border-[#ffb703] hover:bg-[#ffb703]/55",
    background: "#996e02",
    peak: "#ffc229",
    average: "#ffdb81",
  },
  silence: {
    label: "Silences",
    // Silver
    dot: "bg-[#a0a1a2]",
    block: "bg-[#a0a1a2]/35 border-[#a0a1a2] hover:bg-[#a0a1a2]/55",
    background: "#606161",
    peak: "#aeafb0",
    average: "#d0d0d0",
  },
  transcript_cut: {
    label: "Deleted words",
    // Medium Red Sunset
    dot: "bg-[#f02d3a]",
    block: "bg-[#f02d3a]/35 border-[#f02d3a] hover:bg-[#f02d3a]/55",
    background: "#901b23",
    peak: "#f24c58",
    average: "#f8969c",
  },
  user_cut: {
    label: "Your cuts",
    // Orange Sunset
    dot: "bg-[#fb8500]",
    block: "bg-[#fb8500]/35 border-[#fb8500] hover:bg-[#fb8500]/55",
    background: "#975000",
    peak: "#fc9726",
    average: "#fdc280",
  },
};

export const REMOVAL_TYPES = Object.keys(REMOVAL_STYLES) as RemovalType[];

export function removalType(segment: Pick<Segment, "type">): RemovalType {
  return segment.type === "content" ? "filler_word" : segment.type;
}
