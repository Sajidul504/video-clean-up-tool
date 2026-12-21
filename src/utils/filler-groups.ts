import type { Segment } from "../types/segment";

const HESITATION = /^(u+h*m+|u+h+|e+r+m*|h*m+)$/i;

/**
 * Kind of filler word, for switching all of one kind on or off. Hesitation sounds
 * belong together; every other word or phrase is a kind of its own. Null for
 * anything that is not a filler word.
 */
export function fillerGroup(segment: Segment): string | null {
  if (segment.type !== "filler_word" || !segment.content) return null;
  return HESITATION.test(segment.content) ? "um, uh" : segment.content;
}

const STORAGE_KEY = "video-clean-up-tool-kept-fillers";

/** The kinds of filler words that the user keeps in every video */
export function loadKeptFillers(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function saveKeptFiller(group: string, kept: boolean) {
  const others = loadKeptFillers().filter((other) => other !== group);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(kept ? [...others, group] : others));
}
