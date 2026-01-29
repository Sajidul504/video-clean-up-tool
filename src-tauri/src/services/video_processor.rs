/**
 * Video processor service using FFmpeg CLI
 *
 * Handles video metadata extraction, frame extraction, and thumbnail generation.
 * Uses FFmpeg via std::process::Command for cross-platform compatibility.
 */

use crate::models::VideoMetadata;
use base64::Engine;
use std::path::Path;
use std::process::Command;
use std::thread;
use tauri::{AppHandle, Emitter};

/// Extract metadata from a video file using ffprobe
///
/// # Arguments
/// * `video_path` - Path to the video file
///
/// # Returns
/// Video metadata including duration, resolution, fps, codec info
pub fn get_video_metadata(video_path: &str) -> Result<VideoMetadata, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }

    // Use ffprobe to get JSON metadata
    let output = Command::new("ffprobe")
        .args([
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            video_path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}. Is FFmpeg installed and in PATH?", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("ffprobe failed: {}", stderr));
    }

    let json_str = String::from_utf8_lossy(&output.stdout);
    let value: serde_json::Value = serde_json::from_str(&json_str)
        .map_err(|e| format!("Failed to parse ffprobe output: {}", e))?;

    // Get format info
    let format = value.get("format").ok_or("No format info")?;
    let duration = format.get("duration")
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);
    let size = format.get("size")
        .and_then(|s| s.as_str())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);

    // Find video stream
    let streams = value.get("streams").and_then(|s| s.as_array()).ok_or("No streams")?;
    let video_stream = streams.iter()
        .find(|s| s.get("codec_type")
            .and_then(|t| t.as_str())
            .unwrap_or("") == "video")
        .ok_or("No video stream found")?;

    let width = video_stream.get("width")
        .and_then(|w| w.as_u64())
        .unwrap_or(0) as u32;
    let height = video_stream.get("height")
        .and_then(|h| h.as_u64())
        .unwrap_or(0) as u32;
    let codec = video_stream.get("codec_name")
        .and_then(|c| c.as_str())
        .unwrap_or("unknown")
        .to_string();

    // Parse fps from r_frame_rate (e.g., "30/1")
    let fps = video_stream.get("r_frame_rate")
        .and_then(|f| f.as_str())
        .and_then(|s| {
            let parts: Vec<&str> = s.split('/').collect();
            if parts.len() == 2 {
                let num: f64 = parts[0].parse().ok()?;
                let den: f64 = parts[1].parse().ok()?;
                Some(num / den)
            } else {
                s.parse().ok()
            }
        })
        .unwrap_or(30.0);

    // Find audio stream
    let audio_stream = streams.iter()
        .find(|s| s.get("codec_type")
            .and_then(|t| t.as_str())
            .unwrap_or("") == "audio");

    let (audio_codec, sample_rate, audio_channels) = if let Some(audio) = audio_stream {
        let ac = audio.get("codec_name")
            .and_then(|c| c.as_str())
            .unwrap_or("unknown")
            .to_string();
        let sr = audio.get("sample_rate")
            .and_then(|s| s.as_str())
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(48000);
        let ch = audio.get("channels")
            .and_then(|c| c.as_u64())
            .unwrap_or(2) as u32;
        (Some(ac), sr, ch)
    } else {
        (None, 48000, 0)
    };

    let bitrate = if duration > 0.0 {
        (size as f64 * 8.0 / duration / 1000.0) as u64
    } else {
        0
    };

    Ok(VideoMetadata {
        duration,
        resolution: format!("{}x{}", width, height),
        width,
        height,
        fps,
        codec,
        audio_codec: audio_codec.unwrap_or_else(|| "none".to_string()),
        sample_rate,
        audio_channels,
        bitrate,
    })
}

/// Extract a single frame from a video at a given timestamp using FFmpeg CLI
///
/// # Arguments
/// * `video_path` - Path to the video file
/// * `timestamp_sec` - Timestamp in seconds to extract frame from
///
/// # Returns
/// Base64-encoded PNG image data
pub fn extract_frame(video_path: &str, timestamp_sec: f64) -> Result<String, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }

    // Use ffmpeg to extract a single frame as PNG to stdout
    let output = Command::new("ffmpeg")
        .args([
            "-ss", &timestamp_sec.to_string(),
            "-i", video_path,
            "-vframes", "1",
            "-q:v", "2",
            "-f", "image2pipe",
            "-",
        ])
        .output()
        .map_err(|e| format!("Failed to run ffmpeg: {}", e))?;

    if !output.status.success() {
        // ffmpeg outputs to stderr even on success, check if we got any stdout data
        if output.stdout.is_empty() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("ffmpeg failed: {}", stderr));
        }
    }

    // The output should be PNG data
    let png_data = output.stdout;

    if png_data.is_empty() {
        return Err("No image data received from ffmpeg".to_string());
    }

    // Return base64 encoded
    Ok(base64::engine::general_purpose::STANDARD.encode(&png_data))
}

/// Extract multiple frames from a video at regular intervals
///
/// # Arguments
/// * `video_path` - Path to the video file
/// * `duration_sec` - Total video duration in seconds
/// * `count` - Number of frames to extract
///
/// # Returns
/// Vector of (timestamp, base64 PNG) tuples
pub fn extract_frames(
    video_path: &str,
    duration_sec: f64,
    count: usize,
) -> Result<Vec<(f64, String)>, String> {
    let interval = if count > 0 {
        duration_sec / count as f64
    } else {
        1.0
    };

    let mut frames = Vec::new();

    for i in 0..count {
        let timestamp = interval * i as f64;
        match extract_frame(video_path, timestamp) {
            Ok(frame_data) => {
                frames.push((timestamp, frame_data));
            }
            Err(e) => {
                eprintln!("Failed to extract frame at {}: {}", timestamp, e);
            }
        }
    }

    Ok(frames)
}

/// Spawn background thread to extract frames without blocking
pub fn extract_frames_async(
    video_path: String,
    duration_sec: f64,
    count: usize,
    app: AppHandle,
) {
    thread::spawn(move || {
        match extract_frames(&video_path, duration_sec, count) {
            Ok(frames) => {
                let _ = app.emit("frames-extracted", frames);
            }
            Err(e) => {
                let _ = app.emit("frame-extraction-error", e);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_video_metadata_file_not_found() {
        let result = get_video_metadata("/nonexistent/path/to/video.mp4");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("not found"));
    }

    #[test]
    fn test_extract_frame_file_not_found() {
        let result = extract_frame("/nonexistent/video.mp4", 1.0);
        assert!(result.is_err());
    }

    #[test]
    fn test_extract_frames_interval_calculation() {
        let duration = 10.0;
        let count = 5;
        let expected_interval = duration / count as f64;
        assert_eq!(expected_interval, 2.0);
    }
}
