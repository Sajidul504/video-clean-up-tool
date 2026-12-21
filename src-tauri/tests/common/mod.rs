/**
 * Common test utilities for integration tests
 *
 * Provides shared helpers, mock data, and test fixtures
 * for all integration tests.
 */

use std::path::{Path, PathBuf};
use std::fs;
use std::time::Duration;

/// Test project identifier
pub const TEST_PROJECT_ID: &str = "test-project";

/// Test clip identifier
pub const TEST_CLIP_ID: &str = "test-clip";

/// Common test video paths (useful when actual test videos exist)
pub fn get_test_video_path(name: &str) -> PathBuf {
    let mut path = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    path.push("tests");
    path.push("fixtures");
    path.push(name);
    path
}

/// Get a temporary directory for test outputs
pub fn get_temp_dir() -> PathBuf {
    let temp = std::env::temp_dir();
    temp.join("video-clean-up-tool-tests")
}

/// Clean up test temporary directory
pub fn cleanup_temp_dir() {
    let temp_dir = get_temp_dir();
    if temp_dir.exists() {
        let _ = fs::remove_dir_all(&temp_dir);
    }
}

/// Create a temporary file for testing
pub fn create_temp_file(name: &str) -> PathBuf {
    let temp_dir = get_temp_dir();
    fs::create_dir_all(&temp_dir).ok();
    temp_dir.join(name)
}

/// Mock video metadata for testing
#[derive(Debug, Clone)]
pub struct MockVideoMetadata {
    pub duration: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub codec: String,
    pub has_audio: bool,
}

impl Default for MockVideoMetadata {
    fn default() -> Self {
        Self {
            duration: 10.0,
            width: 1920,
            height: 1080,
            fps: 30.0,
            codec: "h264".to_string(),
            has_audio: true,
        }
    }
}

/// Create mock audio data for testing
pub fn create_mock_audio_samples(duration_seconds: f64, sample_rate: u32) -> Vec<f32> {
    let total_samples = (duration_seconds * sample_rate as f64) as usize;
    let mut samples = Vec::with_capacity(total_samples);

    // Generate a simple sine wave pattern
    for i in 0..total_samples {
        let t = i as f32 / sample_rate as f32;
        let sample = (t * 440.0 * 2.0 * std::f32::consts::PI).sin() * 0.5;
        samples.push(sample.abs());
    }

    samples
}

/// Create mock silence data for testing
pub fn create_mock_silence_samples(duration_seconds: f64, sample_rate: u32) -> Vec<f32> {
    let total_samples = (duration_seconds * sample_rate as f64) as usize;
    vec![0.0; total_samples]
}

/// Wait for a condition with timeout
pub fn wait_for<F>(condition: F, timeout_ms: u64) -> bool
where
    F: Fn() -> bool,
{
    let start = std::time::Instant::now();
    let timeout = Duration::from_millis(timeout_ms);

    while start.elapsed() < timeout {
        if condition() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(10));
    }

    false
}

/// Helper to check if FFmpeg is available
pub fn is_ffmpeg_available() -> bool {
    std::process::Command::new("ffmpeg")
        .arg("-version")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

/// Helper to check if FFprobe is available
pub fn is_ffprobe_available() -> bool {
    std::process::Command::new("ffprobe")
        .arg("-version")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

/// Generate a unique test ID
pub fn generate_test_id() -> String {
    format!("test-{}", std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis())
}

/// Mock progress events for testing async operations
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MockProgress {
    pub progress: u8,
    pub stage: String,
}

/// Mock error event for testing
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MockError {
    pub error: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mock_audio_samples_generation() {
        let samples = create_mock_audio_samples(1.0, 48000);
        assert_eq!(samples.len(), 48000);

        // Check that we have some non-zero values
        assert!(samples.iter().any(|&s| s > 0.0));
    }

    #[test]
    fn test_mock_silence_samples_generation() {
        let samples = create_mock_silence_samples(1.0, 48000);
        assert_eq!(samples.len(), 48000);

        // All should be zero
        assert!(samples.iter().all(|&s| s == 0.0));
    }

    #[test]
    fn test_temp_dir_creation() {
        let temp_dir = get_temp_dir();
        assert!(temp_dir.ends_with("video-clean-up-tool-tests"));
    }

    #[test]
    fn test_generate_test_id() {
        let id1 = generate_test_id();
        let id2 = generate_test_id();

        assert!(id1.starts_with("test-"));
        assert!(id2.starts_with("test-"));
        assert_ne!(id1, id2); // Should be unique
    }

    #[test]
    fn test_wait_for_condition_immediate() {
        let result = wait_for(|| true, 100);
        assert!(result);
    }

    #[test]
    fn test_wait_for_condition_timeout() {
        let result = wait_for(|| false, 10);
        assert!(!result);
    }
}
