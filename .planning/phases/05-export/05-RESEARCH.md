# Phase 05: Export - Research

**Researched:** 2026-01-28
**Domain:** FFmpeg video processing, Tauri 2 file dialogs, Rust async patterns
**Confidence:** HIGH

## Summary

Phase 5 implements the final export functionality that renders the edited video with all transcript cuts applied. The research confirms that FFmpeg segment removal and stitching is a well-understood problem with established patterns.

The standard approach uses a two-stage process:
1. **Segment extraction**: Extract only the active (non-deleted) segments from the source video
2. **Concatenation**: Stitch the segments together using FFmpeg's concat demuxer

For progress tracking, FFmpeg's `-progress -` flag outputs structured progress information to stdout that can be parsed in real-time. The Tauri 2 dialog plugin provides both Rust (`tauri-plugin-dialog`) and JavaScript (`@tauri-apps/plugin-dialog`) APIs for native file save dialogs.

Cancellation uses Rust's `Arc<AtomicBool>` pattern combined with tokio task abort for clean shutdown. The project already has `stitch_videos` infrastructure in `src-tauri/src/services/video_stitcher.rs` that can be extended for export.

**Primary recommendation:** Use the concat demuxer approach for segment stitching with progress parsing via `-progress -` flag, extend existing `video_stitcher.rs` service rather than creating new export service.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `ffmpeg-next` | 7 | FFmpeg bindings for Rust | Already in project, provides FFmpeg command execution |
| `tauri-plugin-dialog` | 2 | Native file save dialogs | Official Tauri 2 plugin for cross-platform file dialogs |
| `tokio` | 1 | Async runtime | Already in project, handles async task spawning and cancellation |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `std::process::Command` | (stdlib) | Execute FFmpeg CLI with custom flags | For progress tracking (`-progress -`) not exposed by ffmpeg-next |
| `Arc<AtomicBool>` | (stdlib) | Thread-safe cancellation flag | For clean cancellation of in-progress exports |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| FFmpeg concat demuxer | FFmpeg filter_complex with trim/select | Filter complex re-encodes entire video (slower), concat demuxer is lossless for same-codec videos |
| Stderr progress parsing | FFmpeg progress API via ffmpeg-next | ffmpeg-next doesn't expose progress callbacks easily, CLI with `-progress -` is more direct |
| Tokio task abort | Child process kill | Tokio abort is cleaner for spawned threads, child kill for external FFmpeg processes |

**Installation:**
```bash
# Already installed in project
# ffmpeg-next = "7"
# tauri-plugin-dialog = "2"
# tokio = { version = "1", features = ["sync", "rt-multi-thread", "macros", "fs", "process"] }
```

## Architecture Patterns

### Recommended Project Structure
```
src-tauri/src/
├── commands/
│   └── mod.rs           # Add export_video command
├── services/
│   ├── video_stitcher.rs  # Extend with export functions
│   └── export.rs          # NEW: Export-specific logic (progress, cancellation)
└── lib.rs

src/
├── hooks/
│   ├── useTauriCommand.ts    # Existing
│   └── useExport.ts          # NEW: Export-specific hook
├── components/
│   └── ExportDialog.tsx      # NEW: Export settings UI
└── store/
    └── exportStore.ts        # NEW: Export state management
```

### Pattern 1: Two-Stage Export Process

**What:** Extract active segments, then concatenate

**When to use:** When removing multiple segments from a video while preserving quality

**Example:**
```rust
// Source: https://markheath.net/post/cut-and-concatenate-with-ffmpeg
// Based on established FFmpeg patterns

// Stage 1: Extract each active segment
for (i, segment) in active_segments.iter().enumerate() {
    Command::new("ffmpeg")
        .args(["-i", input_path])
        .args(["-ss", &segment.start.to_string()])
        .args(["-t", &segment.duration().to_string()])
        .args(["-c", "copy"])  // Stream copy - no re-encoding
        .arg(format!("{}_part{}.mp4", temp_dir, i))
        .spawn()?;
}

// Stage 2: Concatenate using concat demuxer
let concat_file = create_concat_file(temp_dir, &part_files)?;
Command::new("ffmpeg")
    .args(["-f", "concat"])
    .args(["-safe", "0"])
    .args(["-i", &concat_file])
    .args(["-c", "copy"])  // Lossless concatenation
    .arg(output_path)
    .spawn()?;
```

### Pattern 2: Progress Tracking with FFmpeg

**What:** Parse FFmpeg progress output for real-time updates

**When to use:** For any long-running FFmpeg operation

**Example:**
```rust
// Source: https://gist.github.com/slhck/702c68069ff45f9f125ee9aaa0a54ceb
// FFmpeg progress parsing pattern

use std::process::{Command, Stdio};
use std::io::{BufRead, BufReader};

fn export_with_progress(
    input: &str,
    output: &str,
    segments: &[Segment],
    app: AppHandle,
) -> Result<(), String> {
    // Build FFmpeg command with progress flag
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-progress", "-"])  // Output progress to stdout
       .args(["-nostats"])        // Suppress regular stats
       // ... other args

    let mut child = cmd.stdout(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn FFmpeg: {}", e))?;

    // Parse progress line by line
    let stdout = child.stdout.take().unwrap();
    let reader = BufReader::new(stdout);

    for line in reader.lines() {
        let line = line.map_err(|e| format!("Failed to read output: {}", e))?;

        // Parse progress key=value format
        if line.starts_with("out_time_ms=") {
            let elapsed_ms = line.split('=').nth(1)
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(0);
            let progress = (elapsed_ms as f64 / total_duration_ms * 100.0) as u8;

            // Emit to frontend
            let _ = app.emit("export-progress", ExportProgress {
                stage: "encoding".to_string(),
                progress,
                current_frame: None,
                total_frames: None,
            });
        }
    }

    Ok(())
}
```

### Pattern 3: Cancellation with AtomicBool

**What:** Thread-safe cancellation flag for long-running operations

**When to use:** For any cancellable async operation in Tauri

**Example:**
```rust
// Source: https://dev.to/yexiyue/how-to-implement-git-clone-operation-progress-display-and-cancellation-in-rust-with-tauri-and-git2-37ec
// Tauri cancellation pattern

use std::sync::atomic::{Arc, AtomicBool, Ordering};
use std::sync::Mutex;

// Global cancellation state (or use Tauri state)
static EXPORT_CANCEL: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

#[tauri::command]
pub fn export_video(
    video_path: String,
    segments: Vec<ExportSegment>,
    output_path: String,
    resolution: (u32, u32),
    app: AppHandle,
) -> Result<(), String> {
    let cancel_flag = Arc::new(AtomicBool::new(false));
    *EXPORT_CANCEL.lock().unwrap() = Some(cancel_flag.clone());

    thread::spawn(move || {
        match export_video_internal(video_path, segments, output_path, resolution, cancel_flag, &app) {
            Ok(_) => {
                let _ = app.emit("export-complete", output_path);
            }
            Err(e) if e.contains("cancelled") => {
                let _ = app.emit("export-cancelled", ());
            }
            Err(e) => {
                let _ = app.emit("export-error", e);
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub fn cancel_export() -> Result<(), String> {
    if let Some(flag) = EXPORT_CANCEL.lock().unwrap().as_ref() {
        flag.store(true, Ordering::SeqCst);
    }
    Ok(())
}

fn export_video_internal(
    // ... parameters
    cancel_flag: Arc<AtomicBool>,
    app: &AppHandle,
) -> Result<(), String> {
    // Check cancellation periodically
    if cancel_flag.load(Ordering::SeqCst) {
        return Err("cancelled".to_string());
    }

    // For FFmpeg child process
    let mut child = Command::new("ffmpeg")
        // ... args
        .spawn()?;

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            child.kill().unwrap();
            return Err("cancelled".to_string());
        }

        // Check if process completed
        match child.try_wait() {
            Ok(Some(status)) => {
                if status.success() {
                    return Ok(());
                } else {
                    return Err("FFmpeg failed".to_string());
                }
            }
            Ok(None) => {
                // Still running, emit progress
                // ...
            }
            Err(e) => return Err(format!("Process error: {}", e)),
        }

        thread::sleep(Duration::from_millis(100));
    }
}
```

### Pattern 4: Tauri 2 Save File Dialog

**What:** Native file picker for choosing export destination

**When to use:** Whenever user needs to specify output file location

**Example:**
```rust
// Source: https://v2.tauri.app/plugin/dialog/
// Tauri 2 dialog plugin

use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn show_save_dialog(app: AppHandle) -> Result<Option<String>, String> {
    let file_path = app.dialog()
        .file()
        .add_filter("MP4 Video", &["mp4"])
        .set_title("Export Video")
        .blocking_save_file();

    Ok(file_path.map(|p| p.to_string_lossy().to_string()))
}
```

Or from frontend (simpler):
```javascript
// Source: https://v2.tauri.app/reference/javascript/dialog/
import { save } from '@tauri-apps/plugin-dialog';

const filePath = await save({
  filters: [
    {
      name: 'MP4 Video',
      extensions: ['mp4']
    }
  ]
});

if (filePath) {
  await invoke('export_video', { outputPath: filePath });
}
```

### Anti-Patterns to Avoid

- **Re-encoding entire video**: Using filter_complex for every export when stream copy (`-c copy`) would suffice. Much slower, quality loss.
- **Blocking the main thread**: Running FFmpeg directly in command handler without spawning thread. Freezes UI.
- **No cancellation support**: Long-running export without cancellation option. Poor UX.
- **Ignoring aspect ratio**: Hardcoding dimensions without considering source aspect ratio. Distorted output.
- **Not cleaning temp files**: Leaving intermediate segment files in temp directory. Disk waste.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| FFmpeg command execution | Custom CLI wrapper | `std::process::Command` | Built-in, handles process spawning, stdin/stdout, signal handling |
| File save dialog | Custom file picker UI | `tauri-plugin-dialog` | Native platform dialog, consistent UX, handles permissions |
| Progress parsing | Regex on stderr | FFmpeg `-progress -` flag | Structured key=value format, designed for parsing |
| Cancellation | Custom flag with mutex | `Arc<AtomicBool>` | Lock-free reads, thread-safe, standard pattern |
| Async spawning | Custom thread pool | `thread::spawn` or `tokio::spawn` | Already in project, sufficient for this use case |

**Key insight:** Video export is a well-solved problem. FFmpeg handles the heavy lifting. The only custom logic needed is segment list generation and progress event emission.

## Common Pitfalls

### Pitfall 1: Re-encoding When Stream Copy Would Work

**What goes wrong:** Export takes 10x longer than necessary, quality degradation

**Why it happens:** Using `-vf scale` or filter_complex on entire video when segments could be concatenated with `-c copy`

**How to avoid:**
- Use `-c copy` for segments with same codec/resolution as source
- Only re-encode when changing resolution (which is required for this project's export presets)

**Warning signs:** Export duration is proportional to video length rather than just output size

### Pitfall 2: Ignoring Keyframe Alignment

**What goes wrong:** Video artifacts at segment boundaries, audio sync issues

**Why it happens:** Cutting video at arbitrary timestamps without considering keyframe positions

**How to avoid:**
- Use `-ss` before `-i` for faster seeking (keyframe-aligned)
- For precise cuts, accept slight re-encoding at segment boundaries
- Or use `-ss` after `-i` with re-encoding for frame-accurate cuts

**Warning signs:** Glitches at segment splice points

### Pitfall 3: No Progress Feedback

**What goes wrong:** User has no idea if export is working or frozen

**Why it happens:** Not emitting progress events during long operation

**How to avoid:**
- Always use `-progress -` flag with FFmpeg
- Emit progress events at least every 100ms
- Include stage information (preparing, encoding, finalizing)

**Warning signs:** UI becomes unresponsive, no progress indicator

### Pitfall 4: Temp File Leaks

**What goes wrong:** Disk space fills up with partial exports

**Why it happens:** Not cleaning up intermediate segment files

**How to avoid:**
- Use dedicated temp directory
- Clean up on success and error
- Use RAII pattern or defer cleanup

**Warning signs:** Temp directory growing large over time

### Pitfall 5: Cancellation Leaves Corrupted Output

**What goes wrong:** Partial export file exists and may be mistaken for complete

**Why it happens:** Killing FFmpeg process without cleanup

**How to avoid:**
- Always delete output file on cancellation
- Or write to temp file, rename on success only

**Warning signs:** User opens "exported" video and it's truncated

## Code Examples

### Export Command Structure

```rust
#[tauri::command]
pub fn export_video(
    video_path: String,
    active_segments: Vec<Segment>,
    output_path: String,
    resolution: (u32, u32),
    quality: ExportQuality,
    app: AppHandle,
) -> Result<(), String> {
    // Return immediately following ultra-low-latency pattern
    let cancel_flag = Arc::new(AtomicBool::new(false));

    thread::spawn(move || {
        if let Err(e) = export_video_internal(
            video_path,
            active_segments,
            output_path,
            resolution,
            quality,
            cancel_flag,
            &app,
        ) {
            let _ = app.emit("export-error", e);
        }
    });

    Ok(())
}
```

### Resolution Preset Configuration

```rust
pub enum ExportResolution {
    FHD,  // 1920x1080
    QHD,  // 2560x1440 (2K)
    UHD,  // 3840x2160 (4K)
}

impl ExportResolution {
    pub fn dimensions(&self) -> (u32, u32) {
        match self {
            ExportResolution::FHD => (1920, 1080),
            ExportResolution::QHD => (2560, 1440),
            ExportResolution::UHD => (3840, 2160),
        }
    }

    pub fn bitrate_kbps(&self, quality: ExportQuality) -> u32 {
        // Based on source: https://trac.ffmpeg.org/wiki/Scaling
        match (self, quality) {
            (ExportResolution::FHD, ExportQuality::High) => 5000,
            (ExportResolution::FHD, ExportQuality::Medium) => 3500,
            (ExportResolution::FHD, ExportQuality::Low) => 2500,
            (ExportResolution::QHD, ExportQuality::High) => 10000,
            (ExportResolution::QHD, ExportQuality::Medium) => 7000,
            (ExportResolution::QHD, ExportQuality::Low) => 5000,
            (ExportResolution::UHD, ExportQuality::High) => 20000,
            (ExportResolution::UHD, ExportQuality::Medium) => 14000,
            (ExportResolution::UHD, ExportQuality::Low) => 10000,
        }
    }
}
```

### FFmpeg Command for Export with Resolution Change

```bash
# Input: source video with cuts to be applied
# Output: exported video at target resolution

# Generate concat file from active segments
# segments.txt:
# file '/tmp/segment_0.mp4'
# file '/tmp/segment_1.mp4'
# file '/tmp/segment_2.mp4'

# Export command
ffmpeg -f concat -safe 0 -i segments.txt \
  -vf scale=1920:1080:flags=lanczos \
  -c:v libx264 \
  -preset medium \
  -crf 18 \
  -pix_fmt yuv420p \
  -c:a aac \
  -b:a 128k \
  -movflags +faststart \
  -progress - \
  -nostats \
  output.mp4
```

### Frontend Export Hook Pattern

```typescript
// src/hooks/useExport.ts
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { save } from '@tauri-apps/plugin-dialog';
import { useState, useCallback } from 'react';

interface ExportProgress {
  stage: 'preparing' | 'encoding' | 'finalizing' | 'completed';
  progress: number;
  estimatedTimeRemaining?: number;
}

export function useExport() {
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);

  const exportVideo = useCallback(async (videoPath: string, segments: Segment[]) => {
    // Show save dialog
    const outputPath = await save({
      filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
    });

    if (!outputPath) return;

    setIsExporting(true);

    // Listen for progress
    const unlisten = await listen<ExportProgress>('export-progress', (event) => {
      setProgress(event.payload);
    });

    try {
      await invoke('export_video', {
        videoPath,
        segments: segments.filter(s => s.isActive),
        outputPath,
        resolution: '1080p', // or from settings
        quality: 'high',
      });
    } finally {
      setIsExporting(false);
      setProgress(null);
      unlisten();
    }
  }, []);

  const cancelExport = useCallback(async () => {
    await invoke('cancel_export');
  }, []);

  return { exportVideo, cancelExport, isExporting, progress };
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Filter complex for all cuts | Concat demuxer for segment stitching | ~2015 | Faster exports, no re-encoding when not needed |
| Regex on stderr for progress | `-progress -` flag with structured output | ~2018 | More reliable progress parsing |
| Single-threaded export | Background thread with async events | Ongoing | Non-blocking UI, better UX |
| No cancellation | AtomicBool + process kill | Industry standard | User can abort long exports |

**Deprecated/outdated:**
- `-ss` after `-i` for fast seeks: Use `-ss` before `-i` for keyframe seeking (faster)
- Merging with `-c copy` on incompatible codecs: Will fail, use concat demuxer
- Parsing `time=` from stderr: Use `-progress -` for structured output

## Open Questions

1. **Segment duration calculation**
   - What we know: Segments have startTime/endTime
   - What's unclear: Whether to use frame-accurate cuts (re-encode) or keyframe-aligned (stream copy)
   - Recommendation: Start with stream copy for speed, offer frame-accurate as advanced option

2. **Audio handling with cuts**
   - What we know: FFmpeg concat handles audio automatically when using concat demuxer
   - What's unclear: Whether audio needs separate processing for sync
   - Recommendation: Let concat demuxer handle audio, test sync during implementation

3. **Time estimation algorithm**
   - What we know: FFmpeg provides `out_time_ms` in progress output
   - What's unclear: Best formula for ETA (linear vs accounting for encoding speed variation)
   - Recommendation: Simple linear estimate: (total - elapsed) / current_speed

## Sources

### Primary (HIGH confidence)
- **/websites/rs_ffmpeg-next** - FFmpeg Rust bindings, transcode patterns, progress logging
- **/websites/rs_tauri_2_9_5** - Tauri 2 async patterns, thread spawning, event emission
- **/tauri-apps/tauri-docs** - Official Tauri 2 documentation
- **https://v2.tauri.app/plugin/dialog/** - Tauri 2 dialog plugin documentation with save file examples
- **https://markheath.net/post/cut-and-concatenate-with-ffmpeg** - Verified concat demuxer pattern (October 2015, updated 2025)
- **https://gist.github.com/slhck/702c68069ff45f9f125ee9aaa0a54ceb** - FFmpeg progress parsing algorithm
- **https://trac.ffmpeg.org/wiki/Scaling** - FFmpeg scale filter official documentation

### Secondary (MEDIUM confidence)
- **https://video.stackexchange.com/questions/681885** - Multiple segment removal discussion
- **https://superuser.com/questions/1061877** - Trim and merge without re-encoding
- **https://www.streaminglearningcenter.com/** - FFmpeg scaling quality optimization
- **https://dev.to/yexiyue/how-to-implement-git-clone-operation-progress-display-and-cancellation-in-rust-with-tauri-and-git2-37ec** - Tauri cancellation pattern with AtomicBool and tokio (April 2024)
- **https://github.com/tauri-apps/tauri/discussions/5894** - Tauri async command cancellation discussion
- **https://docs.rs/tauri-plugin-dialog/latest/tauri_plugin_dialog/** - Rust API reference for dialog plugin

### Tertiary (LOW confidence)
- Various StackOverflow and Reddit discussions on FFmpeg usage (verified against official docs where possible)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All libraries already in project or official Tauri plugins
- Architecture: HIGH - Based on existing codebase patterns and official documentation
- Pitfalls: HIGH - Common issues well-documented in FFmpeg and Tauri communities

**Research date:** 2026-01-28
**Valid until:** 2026-03-01 (FFmpeg and Tauri 2 patterns are stable)
