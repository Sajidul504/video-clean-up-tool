/**
 * Waveform generator service using FFmpeg CLI
 *
 * Generates audio waveform data for timeline visualization.
 */

use std::path::Path;
use std::process::Command;
use tauri::Emitter;

/// Waveform data for visualization
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct WaveformData {
    pub amplitudes: Vec<f32>,
    pub samples_per_second: usize,
    pub duration: f64,
}

/// Generate audio waveform data from a video file
///
/// # Arguments
/// * `video_path` - Path to the video file
/// * `samples_per_second` - Number of amplitude samples per second
///
/// # Returns
/// Waveform data with normalized amplitudes (0.0 - 1.0)
pub fn generate_waveform(video_path: &str, samples_per_second: usize) -> Result<WaveformData, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }

    // Get duration using ffprobe
    let duration = get_audio_duration(video_path)?;

    // Use ffmpeg to extract audio as raw f32 data
    let output = Command::new("ffmpeg")
        .args([
            "-i", video_path,
            "-vn",  // No video
            "-acodec", "pcm_f32le",  // 32-bit float PCM
            "-ac", "1",  // Mono
            "-ar", "48000",  // 48kHz sample rate
            "-f", "f32le",  // Raw 32-bit float little-endian
            "-",  // Output to stdout
        ])
        .output()
        .map_err(|e| format!("Failed to run ffmpeg: {}", e))?;

    if !output.status.success() && output.stdout.is_empty() {
        return Err("Failed to extract audio data".to_string());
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

    if samples.is_empty() {
        return Err("No audio samples extracted".to_string());
    }

    let sample_rate = 48000u32;
    let target_samples = (duration * samples_per_second as f64) as usize;
    let samples_per_window = (sample_rate as usize / samples_per_second).max(1);

    // Downsample to target sample rate
    let mut amplitudes = Vec::with_capacity(target_samples);
    let mut current_max = 0.0f32;

    for (i, &sample) in samples.iter().enumerate() {
        let abs_sample = sample.abs();
        current_max = current_max.max(abs_sample);

        if (i + 1) % samples_per_window == 0 {
            amplitudes.push(current_max);
            current_max = 0.0;

            if amplitudes.len() >= target_samples {
                break;
            }
        }
    }

    // Handle remaining samples
    if !amplitudes.is_empty() && current_max > 0.0 {
        amplitudes.push(current_max);
    }

    // Pad if needed
    while amplitudes.len() < target_samples {
        amplitudes.push(0.0);
    }

    // Normalize to 0-1 range
    let max_amp = amplitudes.iter().cloned().fold(0.0_f32, |a, b| a.max(b));
    if max_amp > 0.0 {
        for amp in &mut amplitudes {
            *amp /= max_amp;
        }
    }

    Ok(WaveformData {
        amplitudes,
        samples_per_second,
        duration,
    })
}

/// Get audio duration using ffprobe
fn get_audio_duration(video_path: &str) -> Result<f64, String> {
    let output = Command::new("ffprobe")
        .args([
            "-v", "quiet",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            video_path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    if !output.status.success() {
        return Err("Failed to get duration".to_string());
    }

    let duration_str = String::from_utf8_lossy(&output.stdout);
    duration_str
        .trim()
        .parse::<f64>()
        .map_err(|_| "Invalid duration value".to_string())
}

/// Generate waveform asynchronously (background thread)
pub fn generate_waveform_async(
    video_path: String,
    samples_per_second: usize,
    app: tauri::AppHandle,
) {
    std::thread::spawn(move || {
        match generate_waveform(&video_path, samples_per_second) {
            Ok(waveform) => {
                let _ = app.emit("waveform-ready", waveform);
            }
            Err(e) => {
                let _ = app.emit("waveform-error", e);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_waveform_file_not_found() {
        let result = generate_waveform("/nonexistent/video.mp4", 10);
        assert!(result.is_err());
    }

    #[test]
    fn test_waveform_data_structure() {
        let data = WaveformData {
            amplitudes: vec![0.0, 0.5, 1.0, 0.5, 0.0],
            samples_per_second: 10,
            duration: 0.5,
        };

        assert_eq!(data.amplitudes.len(), 5);
        assert_eq!(data.samples_per_second, 10);
        assert_eq!(data.duration, 0.5);
    }
}
