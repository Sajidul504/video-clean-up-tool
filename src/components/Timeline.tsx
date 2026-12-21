/**
 * Timeline with a ruler, the audio waveform and the detected segments.
 *
 * Pressing the ruler or the waveform moves the playhead there. Pressing a detected segment below the waveform removes or keeps it.
 * Segments can be dragged to another place, or by their edges to another length.
 * With "Add cut" switched on, dragging over the waveform makes a new cut.
 */

import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AudioLines, Maximize2, Scissors, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Tooltip } from "./ui/tooltip";
import { cn } from "@/lib/utils";
import { formatTime } from "@utils/time-formatter";
import { LiveTime } from "./LiveTime";
import { getRemovedRanges, splitByType, type TimeRange } from "@utils/edit-ranges";
import { isShortcut } from "@utils/play-shortcut";
import { REMOVAL_STYLES, REMOVAL_TYPES, removalType } from "@utils/segment-colors";
import { drawTimeline, RULER_HEIGHT, WAVEFORM_HEIGHT } from "@utils/timeline-drawing";
import type { Segment } from "../types/segment";
import type { WaveformData } from "../types/video-metadata";
import type { ClipBoundary } from "../hooks/useProjectTimeline";

interface TimelineProps {
  duration: number;
  /** Position in the unedited video */
  currentTime: number;
  /** Undefined while the audio is still being read */
  waveform?: WaveformData;
  /** Detected segments, transcript cuts and the user's own cuts */
  segments: Segment[];
  zoom: number; // pixels per second
  onSeek: (time: number) => void;
  /** The mouse button went down on the timeline */
  onScrubStart: () => void;
  /** The mouse button was released: play from the last position given to onSeek */
  onScrubEnd: () => void;
  onSegmentToggle: (segmentId: string) => void;
  /** The user made a new cut */
  onCutAdd: (range: TimeRange) => void;
  /** The user moved or resized a segment */
  onCutChange: (segmentId: string, range: TimeRange) => void;
  onZoomChange: (zoom: number) => void;
  clipBoundaries?: ClipBoundary[];
}

export interface TimelineHandle {
  /** Move the playhead while the video plays, without rendering the app again */
  showTime: (time: number) => void;
}

const LANE_HEIGHT = 28;
const TRACK_HEIGHT = RULER_HEIGHT + WAVEFORM_HEIGHT + LANE_HEIGHT;
const MAX_ZOOM = 500;
/** Zooming out stops here, or where the whole video fits */
const MIN_ZOOM = 10;
const ZOOM_STEP = 1.5;
/** Small segments stay visible and clickable */
const MIN_SEGMENT_WIDTH = 4;
/** Where the playhead lands when the view moves along, as a part of its width */
const PAGE_MARGIN = 0.1;
/** A bigger step than this is a jump, not playback */
const JUMP_SECONDS = 1;

/** The mouse must move this many pixels before a press counts as dragging */
const DRAG_DISTANCE = 3;
/** Shortest cut that can be made by dragging, in seconds */
const MIN_CUT = 0.05;
/** The edges of narrower segments are only outside of them, to leave room for moving */
const WIDE_SEGMENT = 20;

/** What the mouse is changing */
interface Edit {
  part: "whole" | "start" | "end" | "new";
  segment: Segment;
  /** Where it was pressed */
  time: number;
  x: number;
  moved: boolean;
}

const NEW_CUT: Segment = {
  id: "new-cut",
  type: "user_cut",
  content: "cut",
  startTime: 0,
  endTime: 0,
  isActive: false,
};

const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** The segment as it is with the mouse at `time` */
function editedSegment({ part, segment, time: from }: Edit, time: number, duration: number): Segment {
  const { startTime, endTime } = segment;
  const by = time - from;
  switch (part) {
    case "new":
      return { ...segment, startTime: Math.min(from, time), endTime: Math.max(from, time) };
    case "start":
      return { ...segment, startTime: limit(startTime + by, 0, endTime - MIN_CUT) };
    case "end":
      return { ...segment, endTime: limit(endTime + by, startTime + MIN_CUT, duration) };
    case "whole": {
      const shift = limit(by, -startTime, Math.max(0, duration - endTime));
      return { ...segment, startTime: startTime + shift, endTime: endTime + shift };
    }
  }
}

const NO_CLIPS: ClipBoundary[] = [];

function clickHint(segment: Segment): string {
  if (segment.type === "user_cut") return "Click to delete";
  return segment.isActive ? "Click to remove" : "Click to keep";
}

function segmentLabel(segment: Segment): string {
  if (segment.type === "silence") return "silence";
  return segment.content || "segment";
}

/** Detected segments below the waveform */
const SegmentLane = memo(function SegmentLane({
  segments,
  zoom,
  onToggle,
  onGrab,
}: {
  segments: Segment[];
  zoom: number;
  onToggle: (segmentId: string) => void;
  onGrab: (e: React.PointerEvent<HTMLElement>, segment: Segment, part: Edit["part"]) => void;
}) {
  return segments.map((segment) => {
    const width = Math.max(MIN_SEGMENT_WIDTH, (segment.endTime - segment.startTime) * zoom);
    const label = segmentLabel(segment);
    const edge = cn(
      "absolute -inset-y-1 cursor-ew-resize",
      width >= WIDE_SEGMENT ? "w-2.5" : "w-1.5"
    );
    const times = `${formatTime(segment.startTime)} - ${formatTime(segment.endTime)}`;
    return (
      <button
        key={segment.id}
        type="button"
        tabIndex={-1}
        aria-pressed={!segment.isActive}
        aria-label={`${label} (${times})`}
        title={`${label} (${times}). ${clickHint(segment)}, drag to move, or drag an edge to change the length.`}
        className={cn(
          "absolute rounded-sm border text-left hover:z-10",
          "text-[10px] leading-none font-medium text-foreground cursor-pointer transition-colors",
          segment.isActive
            ? "bg-success/25 border-success/70 hover:bg-success/45"
            : REMOVAL_STYLES[removalType(segment)].block
        )}
        style={{
          left: segment.startTime * zoom,
          width,
          top: RULER_HEIGHT + WAVEFORM_HEIGHT + 5,
          height: LANE_HEIGHT - 9,
        }}
        onPointerDown={(e) => {
          const { edge } = (e.target as HTMLElement).dataset;
          onGrab(e, segment, edge === "start" || edge === "end" ? edge : "whole");
        }}
        // Leave the keyboard focus where it is.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggle(segment.id)}
      >
        <span className="block px-1 overflow-hidden whitespace-nowrap">{width >= 28 && label}</span>
        <span data-edge="start" className={cn(edge, "-left-1.5")} />
        <span data-edge="end" className={cn(edge, "-right-1.5")} />
      </button>
    );
  });
});

export const Timeline = forwardRef<TimelineHandle, TimelineProps>(function Timeline(
  {
    duration,
    currentTime,
    waveform,
    segments,
    zoom,
    onSeek,
    onScrubStart,
    onScrubEnd,
    onSegmentToggle,
    onCutAdd,
    onCutChange,
    onZoomChange,
    clipBoundaries = NO_CLIPS,
  },
  ref
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const playheadTimeRef = useRef(currentTime);
  const playheadVisibleRef = useRef(true);
  const draggingRef = useRef(false);
  // Time that must stay at the same place in the view when the zoom changes
  const zoomAnchorRef = useRef<{ time: number; x: number } | null>(null);

  const editRef = useRef<Edit | null>(null);
  // Letting go of a dragged segment is a click for the browser
  const ignoreClickRef = useRef(false);

  // The segment being dragged or the new cut, with the times it has now
  const [edited, setEdited] = useState<Segment | null>(null);
  const [cutting, setCutting] = useState(false);
  const [viewWidth, setViewWidth] = useState(0);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  const isEmpty = duration <= 0;
  const trackWidth = Math.max(duration * zoom, viewWidth);

  const shownSegments = useMemo(() => {
    if (!edited) return segments;
    return edited.id === NEW_CUT.id
      ? [...segments, edited]
      : segments.map((segment) => (segment.id === edited.id ? edited : segment));
  }, [segments, edited]);
  const typedRanges = useMemo(
    () => splitByType(getRemovedRanges(shownSegments, duration), shownSegments),
    [shownSegments, duration]
  );

  // ---- Drawing ----

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || viewWidth === 0) return;
    const scale = window.devicePixelRatio || 1;
    const height = RULER_HEIGHT + WAVEFORM_HEIGHT + 1;
    canvas.width = Math.round(viewWidth * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const style = getComputedStyle(document.documentElement);
    drawTimeline(ctx, {
      width: viewWidth,
      scrollLeft: scrollRef.current?.scrollLeft ?? 0,
      zoom,
      duration,
      waveform,
      removed: typedRanges,
      clipBoundaries,
      colors: {
        background: style.getPropertyValue("--color-muted"),
        text: style.getPropertyValue("--color-muted-foreground"),
        line: style.getPropertyValue("--color-border"),
      },
    });
  }, [viewWidth, zoom, duration, waveform, typedRanges, clipBoundaries]);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const measure = () => setViewWidth(scroller.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  // ---- Playhead ----

  const placePlayhead = useCallback((time: number) => {
    playheadTimeRef.current = time;
    if (playheadRef.current) {
      playheadRef.current.style.transform = `translateX(${time * zoom}px)`;
    }
  }, [zoom]);

  const isPlayheadVisible = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return true;
    const x = playheadTimeRef.current * zoom - scroller.scrollLeft;
    return x >= 0 && x <= scroller.clientWidth;
  }, [zoom]);

  // Turn the page when the playhead leaves the view. If the user scrolled away from
  // it, only a jump brings the view back.
  const follow = useCallback((jumped: boolean) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (!isPlayheadVisible() && (playheadVisibleRef.current || jumped)) {
      scroller.scrollLeft = playheadTimeRef.current * zoom - scroller.clientWidth * PAGE_MARGIN;
    }
    playheadVisibleRef.current = isPlayheadVisible();
  }, [zoom, isPlayheadVisible]);

  const showTime = useCallback((time: number) => {
    // While dragging, the playhead stays under the mouse.
    if (draggingRef.current) return;
    const jumped = Math.abs(time - playheadTimeRef.current) > JUMP_SECONDS;
    placePlayhead(time);
    follow(jumped);
  }, [placePlayhead, follow]);

  useImperativeHandle(ref, () => ({ showTime }), [showTime]);

  // ---- Zoom ----

  // Before the playhead effect, which needs the new scroll position
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    if (anchor && scrollRef.current) {
      scrollRef.current.scrollLeft = anchor.time * zoom - anchor.x;
    }
    placePlayhead(playheadTimeRef.current);
    playheadVisibleRef.current = isPlayheadVisible();
  }, [zoom, placePlayhead, isPlayheadVisible]);

  const currentTimeRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (currentTimeRef.current === currentTime) return;
    currentTimeRef.current = currentTime;
    showTime(currentTime);
  }, [currentTime, showTime]);

  useLayoutEffect(draw, [draw]);

  // The colours come from the theme
  useEffect(() => {
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [draw]);

  const fitZoom = isEmpty || viewWidth === 0 ? MIN_ZOOM : viewWidth / duration;

  /** Zoom around a place in the view: the mouse, the playhead or the middle */
  const changeZoom = useCallback((wanted: number, x?: number) => {
    const scroller = scrollRef.current;
    if (!scroller || isEmpty) return;
    const next = Math.max(Math.min(MIN_ZOOM, fitZoom), Math.min(MAX_ZOOM, wanted));
    if (next === zoom) return;
    const anchorX =
      x ??
      (isPlayheadVisible()
        ? playheadTimeRef.current * zoom - scroller.scrollLeft
        : scroller.clientWidth / 2);
    zoomAnchorRef.current = { time: (scroller.scrollLeft + anchorX) / zoom, x: anchorX };
    onZoomChange(next);
  }, [isEmpty, fitZoom, zoom, isPlayheadVisible, onZoomChange]);

  // React listens to the wheel passively, which cannot stop the page from zooming.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const x = e.clientX - scroller.getBoundingClientRect().left;
        changeZoom(e.deltaY < 0 ? zoom * ZOOM_STEP : zoom / ZOOM_STEP, x);
      } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      }
    };
    scroller.addEventListener("wheel", handleWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", handleWheel);
  }, [changeZoom, zoom]);

  const handleScroll = useCallback(() => {
    playheadVisibleRef.current = isPlayheadVisible();
    draw();
  }, [isPlayheadVisible, draw]);

  // ---- Mouse ----

  // The track moves along when the view scrolls, so its edge is always time 0.
  const timeAt = useCallback((e: React.PointerEvent) => {
    const left = trackRef.current?.getBoundingClientRect().left ?? 0;
    return limit((e.clientX - left) / zoom, 0, duration);
  }, [zoom, duration]);

  const scrubTo = (time: number) => {
    placePlayhead(time);
    onSeek(time);
  };

  const handleGrab = useCallback(
    (e: React.PointerEvent<HTMLElement>, segment: Segment, part: Edit["part"]) => {
      // Do not move the playhead
      e.stopPropagation();
      ignoreClickRef.current = false;
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      editRef.current = { part, segment, time: timeAt(e), x: e.clientX, moved: false };
    },
    [timeAt]
  );

  const handleToggle = useCallback((segmentId: string) => {
    if (!ignoreClickRef.current) onSegmentToggle(segmentId);
    ignoreClickRef.current = false;
  }, [onSegmentToggle]);

  const finishEdit = (edit: Edit, e: React.PointerEvent) => {
    setEdited(null);
    const { startTime: start, endTime: end } = editedSegment(edit, timeAt(e), duration);
    if (edit.part !== "new") {
      ignoreClickRef.current = true;
      onCutChange(edit.segment.id, { start, end });
    } else if (end - start >= MIN_CUT) {
      onCutAdd({ start, end });
    }
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "c") && !e.repeat && !isEmpty) setCutting((on) => !on);
      else if (isShortcut(e, "escape")) setCutting(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isEmpty]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEmpty) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (cutting) {
      editRef.current = { part: "new", segment: NEW_CUT, time: timeAt(e), x: e.clientX, moved: false };
      return;
    }
    draggingRef.current = true;
    onScrubStart();
    scrubTo(timeAt(e));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEmpty) return;
    const time = timeAt(e);
    setHoverTime(time);
    const edit = editRef.current;
    if (edit) {
      edit.moved ||= Math.abs(e.clientX - edit.x) >= DRAG_DISTANCE;
      if (edit.moved) setEdited(editedSegment(edit, time, duration));
    } else if (draggingRef.current) {
      scrubTo(time);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const edit = editRef.current;
    editRef.current = null;
    if (edit?.moved) {
      finishEdit(edit, e);
      return;
    }
    if (edit?.part === "new") {
      // Only a click: move the playhead as usual
      onScrubStart();
    } else if (!draggingRef.current) {
      return;
    }
    scrubTo(timeAt(e));
    draggingRef.current = false;
    playheadVisibleRef.current = true;
    onScrubEnd();
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editRef.current) {
      editRef.current = null;
      setEdited(null);
    } else {
      handlePointerUp(e);
    }
  };

  const removedCount = segments.filter((s) => !s.isActive).length;
  const hoverX = hoverTime === null ? 0 : hoverTime * zoom;

  return (
    <div className="flex flex-col shrink-0 bg-muted border-t border-border">
      {/* Timeline Header */}
      <div className="h-10 px-4 flex items-center justify-between shrink-0 bg-card border-b border-border">
        <div className="flex items-center gap-2">
          <AudioLines className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">Timeline</span>
          {clipBoundaries.length > 1 && (
            <Badge variant="outline" className="text-xs border-primary text-primary">
              {clipBoundaries.length} clips
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Tooltip content={cutting ? "Stop adding cuts (C or Esc)" : "Drag over the waveform to cut a part out (C)"}>
            <Button
              variant={cutting ? "default" : "outline"}
              size="sm"
              onClick={() => setCutting(!cutting)}
              disabled={isEmpty}
              className="h-7 gap-1.5 px-2 text-xs"
              aria-pressed={cutting}
            >
              <Scissors className="w-3.5 h-3.5" />
              Add cut
            </Button>
          </Tooltip>
          <Tooltip content="Show the whole video">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => changeZoom(fitZoom, 0)}
              className="h-7 w-7"
              aria-label="Show the whole video"
            >
              <Maximize2 className="w-4 h-4" />
            </Button>
          </Tooltip>
          <Tooltip content="Zoom out (Ctrl + Scroll down)">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => changeZoom(zoom / ZOOM_STEP)}
              className="h-7 w-7"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
          </Tooltip>
          <Badge variant="secondary" className="text-xs tabular-nums min-w-[4.5rem] justify-center">
            {zoom < 10 ? zoom.toFixed(1) : Math.round(zoom)} px/s
          </Badge>
          <Tooltip content="Zoom in (Ctrl + Scroll up)">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => changeZoom(zoom * ZOOM_STEP)}
              className="h-7 w-7"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Track */}
      <div
        ref={scrollRef}
        className="relative overflow-x-auto overflow-y-hidden"
        onScroll={handleScroll}
      >
        <div
          ref={trackRef}
          data-testid="timeline-track"
          className={cn("relative overflow-clip select-none touch-none", !isEmpty && (cutting ? "cursor-crosshair" : "cursor-pointer"))}
          style={{ width: trackWidth || "100%", height: TRACK_HEIGHT }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={() => setHoverTime(null)}
        >
          {/* Ruler and waveform. Stays in view and is drawn again when scrolling.
              The track must not use overflow-hidden: the canvas would stick to it and scroll away. */}
          <canvas
            ref={canvasRef}
            className="sticky left-0 block pointer-events-none"
            style={{ width: viewWidth, height: RULER_HEIGHT + WAVEFORM_HEIGHT + 1 }}
          />

          {isEmpty ? (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <AudioLines className="w-5 h-5 opacity-40" />
              No video loaded
            </div>
          ) : (
            <>
              <SegmentLane
                segments={shownSegments}
                zoom={zoom}
                onToggle={handleToggle}
                onGrab={handleGrab}
              />

              {/* Hover indicator */}
              {hoverTime !== null && (
                <div
                  className="absolute inset-y-0 left-0 w-0 pointer-events-none z-10"
                  style={{ transform: `translateX(${hoverX}px)` }}
                >
                  <div className="absolute inset-y-0 -left-px w-px bg-foreground/50" />
                  <span
                    className={cn(
                      "absolute top-0.5 text-[10px] font-mono text-white bg-black/85 px-1.5 py-0.5 rounded",
                      hoverX > trackWidth - 60 ? "right-1" : "left-1"
                    )}
                  >
                    {formatTime(hoverTime)}
                  </span>
                </div>
              )}

              {/* Playhead: zero wide, so its middle is exactly on the time */}
              <div
                ref={playheadRef}
                data-testid="playhead"
                className="absolute inset-y-0 left-0 w-0 pointer-events-none z-20"
              >
                <div className="absolute inset-y-0 -left-px w-0.5 bg-destructive" />
                <div className="absolute top-0 -left-1.5 border-x-[6px] border-t-[9px] border-x-transparent border-t-destructive" />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Segment Summary Bar */}
      <div className="h-9 px-4 flex items-center justify-between shrink-0 bg-card border-t border-border">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>Detected: <span className="text-foreground font-medium">{segments.length}</span></span>
          <span>•</span>
          <span>Kept: <span className="text-success font-medium">{segments.length - removedCount}</span></span>
          <span>•</span>
          <span>Removed: <span className="text-foreground font-medium">{removedCount}</span></span>
          {removedCount > 0 && (
            <div className="flex items-center gap-3 pl-3 border-l border-border" aria-label="Colours">
              {REMOVAL_TYPES.map((type) => {
                const count = segments.filter((s) => !s.isActive && removalType(s) === type).length;
                const { label, dot } = REMOVAL_STYLES[type];
                return count > 0 && (
                  <span key={type} className="flex items-center gap-1.5">
                    <span className={cn("w-2.5 h-2.5 rounded-sm", dot)} />
                    {label}: <span className="text-foreground font-medium">{count}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
        <div className="text-xs text-muted-foreground tabular-nums font-medium bg-muted px-2 py-0.5 rounded">
          <LiveTime time={currentTime} scale="source" /> / {formatTime(duration)}
        </div>
      </div>
    </div>
  );
});

export default Timeline;
