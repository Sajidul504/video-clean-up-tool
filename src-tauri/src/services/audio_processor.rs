/**
 * Audio processor service using FFmpeg CLI
 *
 * Audio processing for silence detection and feature extraction.
 */

use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;

/// Audio analysis result
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioAnalysisResult {
    /// Duration of audio in seconds
    pub duration: f64,
    /// Detected silence segments
    pub silences: Vec<SilenceSegment>,
    /// Audio sample rate
    pub sample_rate: u32,
    /// Number of channels
    pub channels: u32,
}

/// Silence segment in audio
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SilenceSegment {
    /// Start time in seconds
    pub start: f64,
    /// End time in seconds
    pub end: f64,
    /// Duration in seconds
    pub duration: f64,
    /// Confidence score (0-1)
    pub confidence: f64,
}

/// Configuration for silence detection
#[derive(Debug, Clone)]
pub struct SilenceDetectionConfig {
    /// Minimum silence duration in seconds
    pub min_duration: f64,
    /// Amplitude threshold (0-1) below which is considered silence
    pub amplitude_threshold: f64,
    /// Padding to add before/after silence in seconds
    pub padding: f64,
}

impl Default for SilenceDetectionConfig {
    fn default() -> Self {
        Self {
            min_duration: 0.5,
            amplitude_threshold: 0.02,
            padding: 0.1,
        }
    }
}

/// Configuration for audio analysis
#[derive(Debug, Clone)]
pub struct AudioAnalysisConfig {
    /// Silence detection settings
    pub silence: SilenceDetectionConfig,
    /// Whether to extract MFCC features
    pub extract_features: bool,
    /// Number of MFCC coefficients
    pub n_mfcc: usize,
}

impl Default for AudioAnalysisConfig {
    fn default() -> Self {
        Self {
            silence: SilenceDetectionConfig::default(),
            extract_features: false,
            n_mfcc: 13,
        }
    }
}

/// Analyze audio for silences using FFmpeg CLI
pub fn analyze_audio(
    video_path: &str,
    config: &AudioAnalysisConfig,
) -> Result<AudioAnalysisResult, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }

    // Get duration and audio info
    let (duration, sample_rate, channels) = get_audio_info(video_path)?;

    // Extract audio samples for analysis
    let audio_samples = extract_audio_samples(video_path)?;

    // Detect silences
    let silences = detect_silences(&audio_samples, sample_rate, &config.silence)?;

    Ok(AudioAnalysisResult {
        duration,
        silences,
        sample_rate,
        channels,
    })
}

/// Get audio duration and metadata using ffprobe
fn get_audio_info(video_path: &str) -> Result<(f64, u32, u32), String> {
    let output = Command::new("ffprobe")
        .args([
            "-v", "quiet",
            "-print_format", "json",
            "-show_streams",
            "-select_streams", "a",
            video_path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    if !output.status.success() {
        return Err("No audio stream found".to_string());
    }

    let json_str = String::from_utf8_lossy(&output.stdout);
    let value: serde_json::Value = serde_json::from_str(&json_str)
        .map_err(|e| format!("Failed to parse ffprobe output: {}", e))?;

    let streams = value.get("streams")
        .and_then(|s| s.as_array())
        .ok_or("No streams found")?;

    let audio_stream = streams.first()
        .ok_or("No audio stream found")?;

    let sample_rate = audio_stream.get("sample_rate")
        .and_then(|s| s.as_str())
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(48000);

    let channels = audio_stream.get("channels")
        .and_then(|c| c.as_u64())
        .unwrap_or(2) as u32;

    // Get duration from format
    let format_output = Command::new("ffprobe")
        .args([
            "-v", "quiet",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            video_path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    let duration_str = String::from_utf8_lossy(&format_output.stdout);
    let duration = duration_str
        .trim()
        .parse::<f64>()
        .unwrap_or(0.0);

    Ok((duration, sample_rate, channels))
}

/// Extract raw audio samples using FFmpeg
fn extract_audio_samples(video_path: &str) -> Result<Vec<f32>, String> {
    let output = Command::new("ffmpeg")
        .args([
            "-i", video_path,
            "-vn",
            "-acodec", "pcm_f32le",
            "-ac", "1",
            "-ar", "48000",
            "-f", "f32le",
            "-",
        ])
        .output()
        .map_err(|e| format!("Failed to run ffmpeg: {}", e))?;

    if !output.status.success() && output.stdout.is_empty() {
        return Err("Failed to extract audio".to_string());
    }

    // Parse raw audio data
    let audio_data = output.stdout;
    let samples: Vec<f32> = audio_data
        .chunks(4)
        .filter_map(|chunk| {
            if chunk.len() == 4 {
                let bytes = [chunk[0], chunk[1], chunk[2], chunk[3]];
                Some(f32::from_le_bytes(bytes))
            } else {
                None
            }
        })
        .collect();

    Ok(samples)
}

/// Detect silence segments from audio samples
fn detect_silences(
    samples: &[f32],
    sample_rate: u32,
    config: &SilenceDetectionConfig,
) -> Result<Vec<SilenceSegment>, String> {
    if samples.is_empty() {
        return Ok(Vec::new());
    }

    let mut silences = Vec::new();
    let window_size = (sample_rate as usize * 10) / 1000; // 10ms windows
    let mut in_silence = false;
    let mut silence_start = 0usize;

    for (i, chunk) in samples.chunks(window_size).enumerate() {
        // Calculate RMS of window
        let rms: f32 = if chunk.is_empty() {
            0.0
        } else {
            let sum_squares: f32 = chunk.iter().map(|&s| s * s).sum();
            (sum_squares / chunk.len() as f32).sqrt()
        };

        let current_time = (i * window_size) as f64 / sample_rate as f64;

        if rms < config.amplitude_threshold as f32 {
            if !in_silence {
                silence_start = i * window_size;
                in_silence = true;
            }
        } else {
            if in_silence {
                let silence_end = i * window_size;
                let start_time = silence_start as f64 / sample_rate as f64;
                let end_time = silence_end as f64 / sample_rate as f64;
                let duration = end_time - start_time;

                if duration >= config.min_duration {
                    let padded_start = (start_time - config.padding).max(0.0);
                    let padded_end = end_time + config.padding;

                    silences.push(SilenceSegment {
                        start: padded_start,
                        end: padded_end,
                        duration: padded_end - padded_start,
                        confidence: calculate_silence_confidence(rms, config.amplitude_threshold as f32),
                    });
                }
                in_silence = false;
            }
        }
    }

    // Handle silence at end
    if in_silence {
        let silence_end = samples.len();
        let start_time = silence_start as f64 / sample_rate as f64;
        let end_time = silence_end as f64 / sample_rate as f64;
        let duration = end_time - start_time;

        if duration >= config.min_duration {
            let padded_start = (start_time - config.padding).max(0.0);
            let padded_end = (end_time + config.padding).min(samples.len() as f64 / sample_rate as f64);

            silences.push(SilenceSegment {
                start: padded_start,
                end: padded_end,
                duration: padded_end - padded_start,
                confidence: 0.9,
            });
        }
    }

    Ok(silences)
}

/// Calculate confidence score for silence detection
fn calculate_silence_confidence(rms: f32, threshold: f32) -> f64 {
    if rms >= threshold {
        return 0.0;
    }
    1.0 - (rms / threshold).min(1.0) as f64
}

/// Get audio duration without processing full file
pub fn get_audio_duration(video_path: &str) -> Result<f64, String> {
    let output = Command::new("ffprobe")
        .args([
            "-v", "quiet",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            video_path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    let duration_str = String::from_utf8_lossy(&output.stdout);
    duration_str
        .trim()
        .parse::<f64>()
        .map_err(|_| "Invalid duration".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_silence_config_default() {
        let config = SilenceDetectionConfig::default();
        assert_eq!(config.min_duration, 0.5);
        assert_eq!(config.amplitude_threshold, 0.02);
        assert_eq!(config.padding, 0.1);
    }

    #[test]
    fn test_silence_confidence_calculation() {
        let conf = calculate_silence_confidence(0.01, 0.02);
        assert!(conf > 0.0 && conf <= 1.0);

        let conf_zero = calculate_silence_confidence(0.0, 0.02);
        assert_eq!(conf_zero, 1.0);

        let conf_max = calculate_silence_confidence(0.02, 0.02);
        assert_eq!(conf_max, 0.0);
    }

    #[test]
    fn test_silence_segment_structure() {
        let segment = SilenceSegment {
            start: 1.0,
            end: 2.0,
            duration: 1.0,
            confidence: 0.9,
        };

        assert_eq!(segment.start, 1.0);
        assert_eq!(segment.end, 2.0);
        assert_eq!(segment.duration, 1.0);
        assert_eq!(segment.confidence, 0.9);
    }

    #[test]
    fn test_detect_silences_empty() {
        let result = detect_silences(&[], 48000, &SilenceDetectionConfig::default());
        assert!(result.is_ok());
        assert!(result.unwrap().is_empty());
    }
}
