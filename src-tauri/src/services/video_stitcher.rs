/**
 * Video stitching service for combining multiple clips into a single working media file.
 * This is the professional approach: create a derived proxy video for playback,
 * keeping originals untouched for final export.
 */

// FFmpeg is used via CLI (Command) - no library linking needed
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::Emitter;

use super::original_export::{self, WorkingMediaSource};

/// Re-export ExportSegment from models for use in this module
pub use crate::models::ExportSegment;

/// Global cancellation flag for export operations
static EXPORT_CANCEL_FLAG: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

/// Target resolution for proxy video (720p for smooth playback)
pub const PROXY_WIDTH: u32 = 1280;
pub const PROXY_HEIGHT: u32 = 720;
/// Target FPS for proxy video
pub const PROXY_FPS: f64 = 30.0;
/// Heights the proxy can have. A smaller one plays more smoothly on slow computers.
pub const PROXY_HEIGHTS: [u32; 3] = [720, 540, 360];
/// Height of the proxy unless another is asked for: light enough for any computer
pub const DEFAULT_PROXY_HEIGHT: u32 = 360;
/// Quality of the copy that keeps the size of the originals, when it has to be converted
const ORIGINAL_SIZE_CRF: u8 = 20;

/// The size of the proxy: one of PROXY_HEIGHTS in 16:9, 360p for anything else
pub fn proxy_size(height: Option<u32>) -> (u32, u32) {
    let height = height.filter(|h| PROXY_HEIGHTS.contains(h)).unwrap_or(DEFAULT_PROXY_HEIGHT);
    (height * 16 / 9, height)
}

/// What each clip becomes before the clips are joined
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Picture {
    /// Width and height
    pub size: (u32, u32),
    /// Frame rate as a fraction
    pub fps: (u32, u32),
    /// Quality: lower is better and bigger
    pub crf: u8,
}

/// Configuration for video stitching
#[derive(Debug, Clone)]
pub struct StitchConfig {
    /// Output file path
    pub output_path: String,
    /// Target resolution (optional, keeps original if None)
    pub target_resolution: Option<(u32, u32)>,
    /// Target FPS (optional, keeps original if None)
    pub target_fps: Option<f64>,
    /// Video codec for output
    pub codec: String,
    /// Video quality (CRF for x264/x265, lower = better quality)
    pub crf: u8,
    /// Whether to normalize all clips to same format first
    pub normalize: bool,
}

impl Default for StitchConfig {
    fn default() -> Self {
        Self {
            output_path: "output.mp4".to_string(),
            target_resolution: None,
            target_fps: None,
            codec: "libx264".to_string(),
            crf: 23,
            normalize: false,
        }
    }
}

impl StitchConfig {
    /// Create config for proxy video (360p unless 540p or 720p is asked for, @ 30fps)
    pub fn proxy(output_path: String, height: Option<u32>) -> Self {
        Self {
            output_path,
            target_resolution: Some(proxy_size(height)),
            target_fps: Some(PROXY_FPS),
            codec: "libx264".to_string(),
            crf: 28, // Lower quality for proxy (smaller file)
            normalize: true,
        }
    }

    /// A copy for editing at the size of the originals. One H.264 video is used as it
    /// is, at its own frame rate; others are converted at the size of the largest.
    pub fn original(output_path: String) -> Self {
        Self {
            output_path,
            target_resolution: None,
            target_fps: None,
            codec: "libx264".to_string(),
            crf: ORIGINAL_SIZE_CRF,
            normalize: true,
        }
    }

    /// Create config for final export (original quality or specified)
    pub fn export(output_path: String, resolution: Option<(u32, u32)>) -> Self {
        Self {
            output_path,
            target_resolution: resolution,
            target_fps: None,
            codec: "libx264".to_string(),
            crf: 18, // High quality for export
            normalize: true,
        }
    }
}

/// Result of video stitching operation
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct StitchResult {
    pub output_path: String,
    pub duration: f64,
    pub file_size: u64,
    /// The original videos in a working media file (empty for exports)
    #[serde(default)]
    pub sources: Vec<WorkingMediaSource>,
}

/// Normalize a single video to standard format (resolution, fps, codec)
///
/// This ensures all videos can be concatenated without playback issues.
///
/// # Arguments
/// * `input_path` - Path to input video
/// * `output_path` - Path for normalized output
/// * `picture` - Size, frame rate and quality of the output
/// * `on_progress` - Receives the percentage done
///
/// # Returns
/// Ok(()) on success, Err(String) on failure
pub fn normalize_video(
    input_path: &str,
    output_path: &str,
    picture: Picture,
    on_progress: &dyn Fn(u8),
) -> Result<(), String> {
    let Picture { size: (width, height), fps: (fps_num, fps_den), crf } = picture;
    if !Path::new(input_path).exists() {
        return Err(format!("Input video not found: {}", input_path));
    }

    // FFmpeg command to normalize video
    let duration = get_video_duration(input_path)?;
    let mut cmd = super::hidden_command("ffmpeg");
    cmd.args(PROGRESS_ARGS);
    cmd.arg("-i").arg(input_path);

    // A clip without sound gets a silent track. Otherwise joining the clips would
    // move the sound of every later clip forward.
    let audio = if original_export::probe(input_path)?.audio.is_some() {
        "0:a:0"
    } else {
        cmd.args(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-shortest"]);
        "1:a:0"
    };
    cmd.args(["-map", "0:v:0", "-map", audio]);

    // Video: fit into the size without changing its shape, at one frame rate
    cmd.arg("-vf").arg(format!(
        "scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1",
        w = width,
        h = height,
    ));
    cmd.arg("-r").arg(format!("{}/{}", fps_num, fps_den));

    // Video codec settings
    cmd.arg("-c:v").arg("libx264");
    cmd.arg("-preset").arg("fast");
    cmd.arg("-crf").arg(crf.to_string());

    // Audio: normalize to AAC
    cmd.arg("-c:a").arg("aac");
    cmd.arg("-b:a").arg("128k");
    cmd.arg("-ar").arg("48000"); // Standard sample rate
    cmd.arg("-ac").arg("2"); // Clips can only be joined with equal channel counts

    // Fast start for web playback
    cmd.arg("-movflags").arg("faststart");

    cmd.arg(output_path);
    cmd.arg("-y"); // Overwrite

    run_with_progress(cmd, duration, output_path, &AtomicBool::new(false), &|percent, _| {
        on_progress(percent)
    })
}

/// Stitch multiple video files together into a single video
///
/// # Arguments
/// * `video_paths` - Ordered list of video file paths to stitch
/// * `config` - Configuration for output
/// * `on_progress` - Receives the percentage done of the whole task
///
/// # Returns
/// Ok(()) on success, Err(String) on failure
pub fn stitch_videos(
    video_paths: &[String],
    config: &StitchConfig,
    on_progress: &dyn Fn(u8),
) -> Result<StitchResult, String> {
    if video_paths.is_empty() {
        return Err("No videos to stitch".to_string());
    }

    // The old list no longer describes the file once it starts being replaced.
    original_export::clear_sources(&config.output_path);
    let picture = picture(config, video_paths)?;

    if video_paths.len() == 1 {
        // Single video - normalize (or copy based on config)
        if config.target_resolution.is_none() && plays_as_is(&video_paths[0]) {
            remux_video(&video_paths[0], &config.output_path, on_progress)?;
        } else if config.normalize {
            normalize_video(&video_paths[0], &config.output_path, picture, on_progress)?;
        } else {
            copy_video(&video_paths[0], &config.output_path)?;
        }
        return finish_working_media(config, video_paths, &[config.output_path.clone()]);
    }

    // If normalizing, first normalize all clips
    let joining_from = if config.normalize { NORMALIZE_SHARE } else { 0 };
    let paths_to_stitch = if config.normalize {
        normalize_all_videos(video_paths, picture, &|percent| on_progress(scale(percent, 0, NORMALIZE_SHARE)))?
    } else {
        video_paths.to_vec()
    };
    let mut duration = 0.0;
    for path in &paths_to_stitch {
        duration += get_video_duration(path)?;
    }

    // Create concat file for FFmpeg
    let concat_file = create_concat_file(&paths_to_stitch)?;

    // Build FFmpeg command for concat
    let mut cmd = super::hidden_command("ffmpeg");
    cmd.args(PROGRESS_ARGS);
    cmd.arg("-f").arg("concat");
    cmd.arg("-safe").arg("0");
    cmd.arg("-i").arg(&concat_file);

    // Video codec
    cmd.arg("-c:v").arg(&config.codec);
    cmd.arg("-crf").arg(config.crf.to_string());
    cmd.arg("-preset").arg("fast");

    // Audio codec
    cmd.arg("-c:a").arg("aac");
    cmd.arg("-b:a").arg("128k");

    // Map streams
    cmd.arg("-map").arg("0:v:0");
    cmd.arg("-map").arg("0:a:0?");

    // Fast start
    cmd.arg("-movflags").arg("faststart");

    cmd.arg(&config.output_path);
    cmd.arg("-y");

    run_with_progress(cmd, duration, &config.output_path, &AtomicBool::new(false), &|percent, _| {
        on_progress(scale(percent, joining_from, 100))
    })?;

    let result = finish_working_media(config, video_paths, &paths_to_stitch);

    // Clean up concat file and normalized videos
    let _ = std::fs::remove_file(&concat_file);
    if config.normalize {
        cleanup_normalized_videos(&paths_to_stitch, video_paths);
    }

    result
}

/// Record where each original sits on the new working media timeline
///
/// `parts` are the files that were joined, in the same order as `video_paths`.
fn finish_working_media(
    config: &StitchConfig,
    video_paths: &[String],
    parts: &[String],
) -> Result<StitchResult, String> {
    let mut sources = Vec::new();
    let mut start = 0.0;
    for (path, part) in video_paths.iter().zip(parts) {
        let duration = get_video_duration(part)?;
        sources.push(WorkingMediaSource { path: path.clone(), start, duration });
        start += duration;
    }
    original_export::save_sources(&config.output_path, &sources)?;
    Ok(StitchResult { sources, ..get_result(&config.output_path)? })
}

/// Part of the work, in percent, that converting the clips takes. The rest is joining them.
const NORMALIZE_SHARE: u8 = 70;

/// Place the percentage done of one step on the part of the task from `from` to `to`
fn scale(percent: u8, from: u8, to: u8) -> u8 {
    (from as f64 + (to - from) as f64 * percent.min(100) as f64 / 100.0) as u8
}

/// Normalize all videos to a temporary directory
fn normalize_all_videos(
    video_paths: &[String],
    picture: Picture,
    on_progress: &dyn Fn(u8),
) -> Result<Vec<String>, String> {
    // A folder of its own: two joins at the same time would take each other's clips
    let temp_dir = std::env::temp_dir().join(format!("video_editor_norm_{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("Failed to create temp dir: {}", e))?;

    // Long clips take a larger part of the time.
    let mut durations = Vec::new();
    for path in video_paths {
        durations.push(get_video_duration(path)?);
    }
    let total: f64 = durations.iter().sum::<f64>().max(0.001);
    let share = |clips: usize| (durations[..clips].iter().sum::<f64>() / total * 100.0) as u8;

    let mut normalized_paths = Vec::new();
    for (i, input_path) in video_paths.iter().enumerate() {
        let output_path = temp_dir.join(format!("normalized_{}.mp4", i));
        let output_str = output_path.to_str()
            .ok_or("Invalid temp path")?
            .to_string();

        normalize_video(input_path, &output_str, picture, &|percent| {
            on_progress(scale(percent, share(i), share(i + 1)))
        })?;
        normalized_paths.push(output_str);
    }

    Ok(normalized_paths)
}

/// Clean up normalized videos (but not originals)
fn cleanup_normalized_videos(normalized_paths: &[String], original_paths: &[String]) {
    for path in normalized_paths {
        // Only delete if it's a temp file (not an original)
        if !original_paths.contains(path) {
            let _ = std::fs::remove_file(path);
        }
    }
    // Remove the folder of this join, empty by now
    if let Some(dir) = normalized_paths.first().and_then(|path| Path::new(path).parent()) {
        if dir.file_name().is_some_and(|name| name.to_string_lossy().starts_with("video_editor_norm_")) {
            let _ = fs::remove_dir(dir);
        }
    }
}

/// Get result info about the stitched video
fn get_result(output_path: &str) -> Result<StitchResult, String> {
    let metadata = fs::metadata(output_path)
        .map_err(|e| format!("Failed to get output metadata: {}", e))?;

    let duration = get_video_duration(output_path)?;

    Ok(StitchResult {
        output_path: output_path.to_string(),
        duration,
        file_size: metadata.len(),
        sources: Vec::new(),
    })
}

/// Copy a single video file (no stitching needed)
fn copy_video(input_path: &str, output_path: &str) -> Result<(), String> {
    if !Path::new(input_path).exists() {
        return Err(format!("Input video not found: {}", input_path));
    }

    let mut cmd = super::hidden_command("ffmpeg");
    cmd.arg("-i").arg(input_path);
    cmd.arg("-c").arg("copy");
    cmd.arg("-bsf:h264_mp4toannexb");
    cmd.arg("-movflags").arg("faststart");
    cmd.arg(output_path);
    cmd.arg("-y");

    let output = cmd.output()
        .map_err(|e| format!("Failed to execute FFmpeg copy: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg copy failed: {}", stderr));
    }

    Ok(())
}

/// Whether the editor can play a video as it is: H.264 is what every player knows
fn plays_as_is(path: &str) -> bool {
    super::video_processor::get_video_metadata(path).is_ok_and(|metadata| metadata.codec == "h264")
}

/// The picture of the copy. What the config leaves open comes from the originals:
/// the size of the largest (in even numbers, as the encoder needs them) and the
/// highest frame rate, so that no clip loses pictures.
fn picture(config: &StitchConfig, video_paths: &[String]) -> Result<Picture, String> {
    let given_fps = config.target_fps.map(|fps| ((fps * 1000.0).round() as u32, 1000));
    if let (Some(size), Some(fps)) = (config.target_resolution, given_fps) {
        return Ok(Picture { size, fps, crf: config.crf });
    }
    let mut largest = (0.0_f64, 0.0_f64);
    let mut fastest = (0_u32, 1_u32);
    for path in video_paths {
        let info = original_export::probe(path)?;
        if info.width * info.height > largest.0 * largest.1 {
            largest = (info.width, info.height);
        }
        let (num, den) = info.fps;
        if den > 0 && num as f64 / den as f64 > fastest.0 as f64 / fastest.1 as f64 {
            fastest = (num, den);
        }
    }
    let even = |x: f64| ((x / 2.0).round() as u32).max(1) * 2;
    Ok(Picture {
        size: config.target_resolution.unwrap_or((even(largest.0), even(largest.1))),
        fps: given_fps.unwrap_or(if fastest.0 > 0 { fastest } else { (30, 1) }),
        crf: config.crf,
    })
}

/// The picture of the video as it is, at its own size and frame rate. Only the sound
/// becomes AAC, which every player plays, and the index moves to the start so that the
/// player can jump at once. This takes about as long as reading the file.
fn remux_video(input_path: &str, output_path: &str, on_progress: &dyn Fn(u8)) -> Result<(), String> {
    let duration = get_video_duration(input_path)?;
    let mut cmd = super::hidden_command("ffmpeg");
    cmd.args(PROGRESS_ARGS);
    cmd.arg("-i").arg(input_path);
    cmd.args(["-map", "0:v:0", "-map", "0:a:0?", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k"]);
    cmd.args(["-movflags", "faststart"]);
    cmd.arg(output_path).arg("-y");
    run_with_progress(cmd, duration, output_path, &AtomicBool::new(false), &|percent, _| {
        on_progress(percent)
    })
}

/// Create concat file for FFmpeg concat demuxer
fn create_concat_file(video_paths: &[String]) -> Result<String, String> {
    let concat_dir = std::env::temp_dir();
    let concat_file = concat_dir.join("video_concat.txt");
    let concat_str = concat_file
        .to_str()
        .ok_or("Invalid concat file path")?;

    let mut content = String::new();
    for path in video_paths {
        // Use absolute paths and escape special characters
        let abs_path = if Path::new(path).is_absolute() {
            path.clone()
        } else {
            std::fs::canonicalize(path)
                .map_err(|e| format!("Failed to resolve path: {}", e))?
                .to_str()
                .ok_or("Invalid path")?
                .to_string()
        };
        // Escape single quotes in path
        let escaped_path = abs_path.replace('\'', "'\\''");
        content.push_str(&format!("file '{}'\n", escaped_path));
    }

    std::fs::write(concat_str, content)
        .map_err(|e| format!("Failed to write concat file: {}", e))?;

    Ok(concat_str.to_string())
}

/// Get duration of a video file in seconds using ffprobe
pub fn get_video_duration(video_path: &str) -> Result<f64, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }

    let output = super::hidden_command("ffprobe")
        .args([
            "-v", "quiet",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            video_path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    if !output.status.success() {
        return Err("Failed to get video duration".to_string());
    }

    let duration_str = String::from_utf8_lossy(&output.stdout);
    duration_str
        .trim()
        .parse::<f64>()
        .map_err(|_| "Invalid duration value".to_string())
}

// ============================================================================
// EXPORT FUNCTIONS - Segment-based video export with transcript cuts applied
// ============================================================================

/// Longest filter graph to pass on the command line (Windows allows 32767 characters)
const MAX_INLINE_GRAPH: usize = 24_000;

/// Export video from segments with progress tracking
///
/// Joins the given segments into one video, leaving out everything between them.
/// Segments of a working media file are taken from its original videos, so the
/// result has their full quality.
///
/// # Arguments
/// * `segments` - List of active segments to include in export
/// * `output_path` - Path for the final exported video
/// * `resolution` - Optional target resolution (width, height)
/// * `quality` - Quality preset ("low", "medium", or "high")
/// * `keep_original_audio` - Keep the channels and sample rate of the original sound
/// * `cancel_flag` - Arc<AtomicBool> for cancellation support
/// * `on_progress` - Receives progress while encoding
///
/// # Returns
/// Ok(StitchResult) with output_path, duration, and file_size on success
pub fn export_video_from_segments(
    segments: Vec<ExportSegment>,
    output_path: String,
    resolution: Option<(u32, u32)>,
    quality: Option<String>,
    keep_original_audio: bool,
    cancel_flag: Arc<AtomicBool>,
    on_progress: &dyn Fn(crate::models::ExportProgress),
) -> Result<StitchResult, String> {
    use crate::models;

    // Map quality preset to CRF and encoding preset
    // CRF: lower = better quality (18 is visually lossless, 23 is good quality)
    // Preset: slower = better compression but slower encoding
    let (crf, preset) = match quality.as_deref() {
        Some("low") => (23, "medium"),  // Smaller file, good quality
        Some("medium") => (20, "slow"), // Balanced
        Some("high") => (15, "slower"), // Best quality, larger file
        _ => (18, "slow"),              // Default high quality
    };

    let mut originals = Vec::new();
    for segment in segments {
        match original_export::load_sources(&segment.video_path) {
            Some(sources) => {
                originals.extend(original_export::to_original_segments(&[segment], &sources))
            }
            None => originals.push(segment),
        }
    }
    let plan = original_export::plan_export(
        &originals,
        resolution,
        keep_original_audio,
        original_export::probe,
    )?;

    // FFmpeg would destroy an original by writing to it while reading from it.
    if let Ok(output) = fs::canonicalize(&output_path) {
        if plan.inputs.iter().any(|input| fs::canonicalize(input).is_ok_and(|path| path == output)) {
            return Err(
                "Cannot replace an original video. Choose a different name for the export.".to_string()
            );
        }
    }

    // Build FFmpeg command with progress output
    let mut cmd = super::hidden_command("ffmpeg");
    cmd.args(PROGRESS_ARGS);
    for input in &plan.inputs {
        cmd.arg("-i").arg(input);
    }
    let graph_file = if plan.graph.len() > MAX_INLINE_GRAPH {
        let path = std::env::temp_dir().join(format!("video_clean_up_tool_export_{}.txt", uuid::Uuid::new_v4()));
        fs::write(&path, &plan.graph).map_err(|e| format!("Failed to write export plan: {}", e))?;
        cmd.arg("-/filter_complex").arg(&path);
        Some(path)
    } else {
        cmd.arg("-filter_complex").arg(&plan.graph);
        None
    };
    cmd.args(["-map", "[v]", "-map", "[a]"])
       .arg("-r").arg(format!("{}/{}", plan.fps.0, plan.fps.1))
       .args(["-c:v", "libx264"])
       .args(["-preset", preset])
       .args(["-crf", &crf.to_string()])
       .args(["-c:a", "aac"])
       .arg("-b:a").arg(format!("{}k", plan.audio.kbps))
       .args(["-movflags", "+faststart"])
       .arg("-y")
       .arg(&output_path);

    let result = run_with_progress(cmd, plan.duration, &output_path, &cancel_flag, &|progress, eta| {
        on_progress(models::ExportProgress {
            stage: "encoding".to_string(),
            progress,
            current_frame: None,
            total_frames: None,
            estimated_time_remaining: eta,
            message: Some(format!("Encoding: {}%", progress)),
        });
    });
    if let Some(path) = graph_file {
        let _ = fs::remove_file(path);
    }
    result?;

    get_result(&output_path)
}

/// Make FFmpeg report progress for `run_with_progress`, and nothing else but errors
const PROGRESS_ARGS: [&str; 5] = ["-v", "error", "-nostats", "-progress", "-"];

/// Run FFmpeg, reporting percent done and seconds left, until it ends or is cancelled
///
/// The command must start with `PROGRESS_ARGS`.
fn run_with_progress(
    mut cmd: std::process::Command,
    total_duration: f64,
    output_path: &str,
    cancel_flag: &AtomicBool,
    on_progress: &dyn Fn(u8, Option<f64>),
) -> Result<(), String> {
    cmd.stdin(Stdio::null())
       .stdout(Stdio::piped())
       .stderr(Stdio::piped());

    let mut child = cmd.spawn()
        .map_err(|e| format!("Failed to spawn FFmpeg: {}", e))?;

    // Parse progress from stdout
    if let Some(stdout) = child.stdout.take() {
        let start_time = std::time::Instant::now();

        for line in BufReader::new(stdout).lines() {
            if cancel_flag.load(Ordering::SeqCst) {
                // Stop FFmpeg and delete partial output
                let _ = child.kill();
                let _ = child.wait();
                let _ = std::fs::remove_file(output_path);
                return Err("Export cancelled".to_string());
            }

            let line = line.map_err(|e| format!("Failed to read output: {}", e))?;

            // out_time_ms is in microseconds, despite its name
            let Some(done) = line.strip_prefix("out_time_ms=").and_then(|v| v.parse::<f64>().ok()) else {
                continue;
            };
            let fraction = (done / 1_000_000.0 / total_duration.max(0.001)).clamp(0.0, 1.0);
            let eta = (fraction > 0.01)
                .then(|| start_time.elapsed().as_secs_f64() * (1.0 - fraction) / fraction);
            on_progress((fraction * 100.0) as u8, eta);
        }
    }

    let output = child.wait_with_output()
        .map_err(|e| format!("Failed to wait for FFmpeg: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg failed: {}", stderr));
    }
    Ok(())
}

/// Get the global export cancellation flag
///
/// This allows the commands module to access the cancellation flag
/// for the cancel_export command.
pub fn get_export_cancel_flag() -> Option<Arc<AtomicBool>> {
    EXPORT_CANCEL_FLAG.lock().unwrap().as_ref().map(|flag| flag.clone())
}

/// Set the export cancellation flag
///
/// Called when starting a new export to enable cancellation.
pub fn set_export_cancel_flag(flag: Arc<AtomicBool>) {
    *EXPORT_CANCEL_FLAG.lock().unwrap() = Some(flag);
}

/// Stitch videos asynchronously with progress events
pub fn stitch_videos_async(
    video_paths: Vec<String>,
    config: StitchConfig,
    app: tauri::AppHandle,
) {
    thread::spawn(move || {
        let shown = std::cell::Cell::new(None);
        let on_progress = |progress: u8| {
            // FFmpeg reports twice a second, mostly with the same percentage.
            if shown.replace(Some(progress)) != Some(progress) {
                let _ = app.emit("stitch-progress", StitchProgress {
                    stage: "Preparing video".to_string(),
                    progress,
                });
            }
        };
        on_progress(0);

        match stitch_videos(&video_paths, &config, &on_progress) {
            Ok(result) => {
                let _ = app.emit("stitch-complete", result);
            }
            Err(e) => {
                let _ = app.emit("stitch-error", e);
            }
        }
    });
}

/// Progress event for stitching
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct StitchProgress {
    pub stage: String,
    pub progress: u8,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_proxy_config() {
        let config = StitchConfig::proxy("/tmp/output.mp4".to_string(), None);
        assert_eq!(config.target_resolution, Some((640, 360)));
        assert_eq!(config.target_fps, Some(PROXY_FPS));
        assert!(config.normalize);
    }

    #[test]
    fn proxy_can_be_smaller_for_slow_computers() {
        assert_eq!(proxy_size(Some(720)), (1280, 720));
        assert_eq!(proxy_size(Some(540)), (960, 540));
        // Only the offered sizes
        assert_eq!(proxy_size(Some(1080)), (640, 360));
        assert_eq!(proxy_size(None), (640, 360));
    }

    #[test]
    fn original_size_keeps_the_video_as_it_is() {
        if super::super::hidden_command("ffmpeg").arg("-version").output().is_err() {
            eprintln!("Skipped: FFmpeg is not installed");
            return;
        }
        let dir = std::env::temp_dir().join(format!("video_clean_up_tool_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let clip = |name: &str, size: &str, rate: u32| {
            let path = dir.join(name).to_string_lossy().into_owned();
            let source = format!("testsrc=size={}:rate={}", size, rate);
            let status = super::super::hidden_command("ffmpeg")
                .args(["-v", "error", "-f", "lavfi", "-i", &source, "-f", "lavfi", "-i", "sine"])
                .args(["-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", &path])
                .status()
                .unwrap();
            assert!(status.success());
            path
        };
        let large = clip("large.mp4", "320x240", 25);
        let small = clip("small.mp4", "160x120", 50);
        let out = |name: &str| dir.join(name).to_string_lossy().into_owned();

        // One video: its own picture and frame rate
        stitch_videos(&[large.clone()], &StitchConfig::original(out("one.mp4")), &|_| {}).unwrap();
        let one = original_export::probe(&out("one.mp4"));
        // Several: converted at the size of the largest and the highest frame rate
        stitch_videos(&[small, large], &StitchConfig::original(out("two.mp4")), &|_| {}).unwrap();
        let two = original_export::probe(&out("two.mp4"));
        let _ = fs::remove_dir_all(&dir);

        let one = one.unwrap();
        assert_eq!((one.width, one.height, one.fps), (320.0, 240.0, (25, 1)));
        let two = two.unwrap();
        assert_eq!((two.width, two.height, two.fps), (320.0, 240.0, (50, 1)));
    }

    #[test]
    fn test_export_config() {
        let config = StitchConfig::export("/tmp/export.mp4".to_string(), Some((1920, 1080)));
        assert_eq!(config.target_resolution, Some((1920, 1080)));
        assert_eq!(config.crf, 18); // High quality
        assert!(config.normalize);
    }

    #[test]
    fn test_stitch_videos_empty_list() {
        let videos: Vec<String> = vec![];
        let config = StitchConfig::default();
        let result = stitch_videos(&videos, &config, &|_| {});
        assert!(result.is_err());
    }

    #[test]
    fn progress_covers_converting_and_joining() {
        if super::super::hidden_command("ffmpeg").arg("-version").output().is_err() {
            eprintln!("Skipped: FFmpeg is not installed");
            return;
        }
        let dir = std::env::temp_dir().join(format!("video_clean_up_tool_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        // The second clip has no sound and is three times as long.
        let clips: Vec<String> = [("1", true), ("3", false)]
            .iter()
            .map(|(seconds, sound)| {
                let path = dir.join(format!("{}.mp4", seconds)).to_string_lossy().into_owned();
                let mut cmd = super::super::hidden_command("ffmpeg");
                cmd.args(["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30"]);
                if *sound {
                    cmd.args(["-f", "lavfi", "-i", "sine"]);
                }
                assert!(cmd.args(["-t", seconds, &path]).status().unwrap().success());
                path
            })
            .collect();

        let seen = std::cell::RefCell::new(Vec::new());
        let config = StitchConfig::proxy(dir.join("out.mp4").to_string_lossy().into_owned(), Some(360));
        let result = stitch_videos(&clips, &config, &|percent| seen.borrow_mut().push(percent));
        let info = original_export::probe(&dir.join("out.mp4").to_string_lossy());
        let _ = fs::remove_dir_all(&dir);

        assert!((result.unwrap().duration - 4.0).abs() < 0.2);
        // The smaller size that was asked for
        let info = info.unwrap();
        assert_eq!((info.width, info.height), (640.0, 360.0));
        let seen = seen.into_inner();
        assert!(seen.is_sorted(), "{:?}", seen);
        // A quarter of the conversion after the first clip
        assert!(seen.iter().any(|p| (15..=18).contains(p)), "{:?}", seen);
        assert!(seen.iter().any(|p| (65..=70).contains(p)), "{:?}", seen);
        assert!(*seen.last().unwrap() >= 95, "{:?}", seen);
    }

    #[test]
    fn test_get_video_duration_file_not_found() {
        let result = get_video_duration("/nonexistent/video.mp4");
        assert!(result.is_err());
    }

    #[test]
    fn test_proxy_dimensions() {
        assert_eq!(PROXY_WIDTH, 1280);
        assert_eq!(PROXY_HEIGHT, 720);
        assert_eq!(PROXY_FPS, 30.0);
    }
}
