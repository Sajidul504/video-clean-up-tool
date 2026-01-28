/**
 * Video stitching service for combining multiple clips into a single working media file.
 * This is the professional approach: create a derived proxy video for playback,
 * keeping originals untouched for final export.
 */

use ffmpeg_next as ffmpeg;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter};

/// Re-export ExportSegment from models for use in this module
pub use crate::models::ExportSegment;

/// Global cancellation flag for export operations
static EXPORT_CANCEL_FLAG: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

/// Target resolution for proxy video (720p for smooth playback)
pub const PROXY_WIDTH: u32 = 1280;
pub const PROXY_HEIGHT: u32 = 720;
/// Target FPS for proxy video
pub const PROXY_FPS: f64 = 30.0;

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
    /// Create config for proxy video (720p @ 30fps)
    pub fn proxy(output_path: String) -> Self {
        Self {
            output_path,
            target_resolution: Some((PROXY_WIDTH, PROXY_HEIGHT)),
            target_fps: Some(PROXY_FPS),
            codec: "libx264".to_string(),
            crf: 28, // Lower quality for proxy (smaller file)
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
}

/// Normalize a single video to standard format (resolution, fps, codec)
///
/// This ensures all videos can be concatenated without playback issues.
///
/// # Arguments
/// * `input_path` - Path to input video
/// * `output_path` - Path for normalized output
///
/// # Returns
/// Ok(()) on success, Err(String) on failure
pub fn normalize_video(input_path: &str, output_path: &str) -> Result<(), String> {
    if !Path::new(input_path).exists() {
        return Err(format!("Input video not found: {}", input_path));
    }

    // FFmpeg command to normalize video
    let mut cmd = Command::new("ffmpeg");
    cmd.arg("-i").arg(input_path);

    // Video: scale to 720p, set fps to 30
    cmd.arg("-vf").arg(format!("scale={}:{}", PROXY_WIDTH, PROXY_HEIGHT));
    cmd.arg("-r").arg(PROXY_FPS.to_string());

    // Video codec settings
    cmd.arg("-c:v").arg("libx264");
    cmd.arg("-preset").arg("fast");
    cmd.arg("-crf").arg("28"); // Lower quality for proxy

    // Audio: normalize to AAC
    cmd.arg("-c:a").arg("aac");
    cmd.arg("-b:a").arg("128k");
    cmd.arg("-ar").arg("48000"); // Standard sample rate

    // Fast start for web playback
    cmd.arg("-movflags").arg("faststart");

    cmd.arg(output_path);
    cmd.arg("-y"); // Overwrite

    let output = cmd.output()
        .map_err(|e| format!("Failed to execute FFmpeg normalize: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg normalize failed: {}", stderr));
    }

    Ok(())
}

/// Stitch multiple video files together into a single video
///
/// # Arguments
/// * `video_paths` - Ordered list of video file paths to stitch
/// * `config` - Configuration for output
///
/// # Returns
/// Ok(()) on success, Err(String) on failure
pub fn stitch_videos(video_paths: &[String], config: &StitchConfig) -> Result<StitchResult, String> {
    if video_paths.is_empty() {
        return Err("No videos to stitch".to_string());
    }

    if video_paths.len() == 1 {
        // Single video - normalize (or copy based on config)
        if config.normalize {
            normalize_video(&video_paths[0], &config.output_path)?;
        } else {
            copy_video(&video_paths[0], &config.output_path)?;
        }
        return get_result(&config.output_path);
    }

    // If normalizing, first normalize all clips
    let paths_to_stitch = if config.normalize {
        let normalized_paths = normalize_all_videos(video_paths)?;
        normalized_paths
    } else {
        video_paths.to_vec()
    };

    // Create concat file for FFmpeg
    let concat_file = create_concat_file(&paths_to_stitch)?;

    // Build FFmpeg command for concat
    let mut cmd = Command::new("ffmpeg");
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

    let output = cmd.output()
        .map_err(|e| format!("Failed to execute FFmpeg: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg stitching failed: {}", stderr));
    }

    // Clean up concat file and normalized videos
    let _ = std::fs::remove_file(&concat_file);
    if config.normalize {
        cleanup_normalized_videos(&paths_to_stitch, video_paths);
    }

    get_result(&config.output_path)
}

/// Normalize all videos to a temporary directory
fn normalize_all_videos(video_paths: &[String]) -> Result<Vec<String>, String> {
    let temp_dir = std::env::temp_dir().join("video_editor_norm");
    fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("Failed to create temp dir: {}", e))?;

    let mut normalized_paths = Vec::new();
    for (i, input_path) in video_paths.iter().enumerate() {
        let output_path = temp_dir.join(format!("normalized_{}.mp4", i));
        let output_str = output_path.to_str()
            .ok_or("Invalid temp path")?
            .to_string();

        normalize_video(input_path, &output_str)?;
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
    // Try to remove temp dir
    let temp_dir = std::env::temp_dir().join("video_editor_norm");
    let _ = fs::remove_dir(temp_dir);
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
    })
}

/// Copy a single video file (no stitching needed)
fn copy_video(input_path: &str, output_path: &str) -> Result<(), String> {
    if !Path::new(input_path).exists() {
        return Err(format!("Input video not found: {}", input_path));
    }

    let mut cmd = Command::new("ffmpeg");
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

/// Get duration of a video file in seconds
pub fn get_video_duration(video_path: &str) -> Result<f64, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }

    ffmpeg::init()
        .map_err(|e| format!("Failed to initialize FFmpeg: {}", e))?;

    let input = ffmpeg::format::input(video_path)
        .map_err(|e| format!("Failed to open video: {}", e))?;

    // duration is in microseconds (AV_TIME_BASE = 1000000)
    let duration_micros = input.duration();
    if duration_micros > 0 {
        Ok(duration_micros as f64 / 1_000_000.0)
    } else {
        // Fallback to video stream duration if container duration is 0
        let stream = input.streams()
            .best(ffmpeg::media::Type::Video)
            .ok_or("No video stream found")?;

        // Convert from stream timebase to seconds
        let tb = stream.time_base();
        Ok(stream.duration() as f64 * tb.numerator() as f64 / tb.denominator() as f64)
    }
}

// ============================================================================
// EXPORT FUNCTIONS - Segment-based video export with transcript cuts applied
// ============================================================================

/// Create concat file for FFmpeg from export segments
///
/// This uses the FFmpeg concat demuxer with precise time-based segment extraction
/// using the 'inpoint' and 'outpoint' directives. This approach is lossless as it
/// avoids re-encoding the video segments during extraction.
pub fn create_segment_concat_file(segments: &[ExportSegment]) -> Result<String, String> {
    let concat_dir = std::env::temp_dir();
    let concat_file = concat_dir.join("export_concat.txt");
    let concat_str = concat_file.to_str()
        .ok_or("Invalid concat file path")?;

    let mut content = String::new();
    for segment in segments.iter() {
        // Use absolute path and escape single quotes
        let abs_path = if Path::new(&segment.video_path).is_absolute() {
            segment.video_path.clone()
        } else {
            std::fs::canonicalize(&segment.video_path)
                .map_err(|e| format!("Failed to resolve path: {}", e))?
                .to_str()
                .ok_or("Invalid path")?
                .to_string()
        };
        let escaped_path = abs_path.replace('\'', "'\\''");
        // Format: file path with inpoint/outpoint for precise segment extraction
        content.push_str(&format!(
            "file '{}'\ninpoint {}\noutpoint {}\n",
            escaped_path, segment.start_time, segment.end_time
        ));
    }

    std::fs::write(concat_str, content)
        .map_err(|e| format!("Failed to write concat file: {}", e))?;

    Ok(concat_str.to_string())
}

/// Export video from segments with progress tracking
///
/// This function takes a list of active (non-deleted) segments and creates a
/// continuous video file with all deleted segments removed. Uses FFmpeg concat
/// demuxer with precise time-based extraction.
///
/// # Arguments
/// * `segments` - List of active segments to include in export
/// * `output_path` - Path for the final exported video
/// * `resolution` - Optional target resolution (width, height)
/// * `quality` - Quality preset ("low", "medium", or "high")
/// * `cancel_flag` - Arc<AtomicBool> for cancellation support
/// * `app` - Tauri AppHandle for emitting progress events
///
/// # Returns
/// Ok(StitchResult) with output_path, duration, and file_size on success
pub fn export_video_from_segments(
    segments: Vec<ExportSegment>,
    output_path: String,
    resolution: Option<(u32, u32)>,
    quality: Option<String>,
    cancel_flag: Arc<AtomicBool>,
    app: &AppHandle,
) -> Result<StitchResult, String> {
    use crate::models;

    if segments.is_empty() {
        return Err("No segments to export".to_string());
    }

    // Map quality preset to CRF and encoding preset
    // CRF: lower = better quality (18 is visually lossless, 23 is good quality)
    // Preset: slower = better compression but slower encoding
    let (crf, preset) = match quality.as_deref() {
        Some(q) if q == "low" => (23, "medium"),   // Smaller file, good quality
        Some(q) if q == "medium" => (20, "slow"),   // Balanced
        Some(q) if q == "high" => (15, "slower"), // Best quality, larger file
        _ => (18, "slow"),  // Default high quality
    };

    // Create concat file
    let concat_file = create_segment_concat_file(&segments)?;

    // Calculate total duration for progress tracking
    let total_duration: f64 = segments.iter().map(|s| s.duration).sum();

    // Build FFmpeg command with progress output
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-f", "concat"])
       .args(["-safe", "0"])
       .arg("-i").arg(&concat_file)
       .args(["-progress", "-"])  // Output progress to stdout
       .args(["-nostats"])        // Suppress regular stats
       .args(["-c:v", "libx264"])
       .args(["-preset", preset])
       .args(["-crf", &crf.to_string()]);

    // Add resolution scaling if specified
    if let Some((width, height)) = resolution {
        cmd.args(["-vf", &format!("scale={}:{}", width, height)]);
    }

    cmd.args(["-c:a", "aac"])
       .args(["-b:a", "128k"])
       .args(["-pix_fmt", "yuv420p"])
       .args(["-movflags", "+faststart"])
       .arg(&output_path)
       .arg("-y");

    // Spawn process and capture progress
    cmd.stdout(Stdio::piped())
       .stderr(Stdio::piped());

    let mut child = cmd.spawn()
        .map_err(|e| format!("Failed to spawn FFmpeg: {}", e))?;

    // Parse progress from stdout
    if let Some(stdout) = child.stdout.take() {
        let reader = BufReader::new(stdout);
        let start_time = std::time::Instant::now();

        for line in reader.lines() {
            if cancel_flag.load(Ordering::SeqCst) {
                // Kill process and delete partial output
                let _ = child.kill();
                let _ = std::fs::remove_file(&output_path);
                return Err("Export cancelled".to_string());
            }

            let line = line.map_err(|e| format!("Failed to read output: {}", e))?;

            // Parse out_time_ms for progress (format: out_time_ms=12345678)
            if line.starts_with("out_time_ms=") {
                let elapsed_ms = line.split('=')
                    .nth(1)
                    .and_then(|s| s.parse::<u64>().ok())
                    .unwrap_or(0);

                let progress = if total_duration > 0.0 {
                    ((elapsed_ms as f64 / 1_000_000.0) / total_duration * 100.0) as u8
                } else {
                    0
                };

                // Calculate ETA
                let elapsed_sec = start_time.elapsed().as_secs_f64();
                let eta = if progress > 0 {
                    Some((elapsed_sec / progress as f64) * (100.0 - progress as f64))
                } else {
                    None
                };

                let _ = app.emit("export-progress", models::ExportProgress {
                    stage: "encoding".to_string(),
                    progress,
                    current_frame: None,
                    total_frames: None,
                    estimated_time_remaining: eta,
                    message: Some(format!("Encoding: {}%", progress)),
                });
            }
        }
    }

    let output = child.wait_with_output()
        .map_err(|e| format!("Failed to wait for FFmpeg: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg export failed: {}", stderr));
    }

    // Clean up concat file
    let _ = std::fs::remove_file(&concat_file);

    get_result(&output_path)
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
        // Emit start event
        let _ = app.emit("stitch-progress", StitchProgress {
            stage: "Starting".to_string(),
            progress: 0,
        });

        match stitch_videos(&video_paths, &config) {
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
        let config = StitchConfig::proxy("/tmp/output.mp4".to_string());
        assert_eq!(config.target_resolution, Some((PROXY_WIDTH, PROXY_HEIGHT)));
        assert_eq!(config.target_fps, Some(PROXY_FPS));
        assert!(config.normalize);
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
        let result = stitch_videos(&videos, &config);
        assert!(result.is_err());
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
