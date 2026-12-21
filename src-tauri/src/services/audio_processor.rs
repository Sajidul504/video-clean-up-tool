/**
 * Audio processor service using FFmpeg CLI
 *
 * Audio processing for silence detection and feature extraction.
 */

use serde::{Deserialize, Serialize};
use std::path::Path;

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
    /// Silence that may stay, in seconds. Only what goes over it is reported.
    pub min_duration: f64,
    /// Amplitude threshold (0-1) below which is considered silence
    pub amplitude_threshold: f64,
}

impl Default for SilenceDetectionConfig {
    fn default() -> Self {
        Self {
            min_duration: 0.5,
            amplitude_threshold: 0.02,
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

/// Less silence than this over the limit is not worth a cut, in seconds
const MIN_EXCESS: f64 = 0.05;

/// Sample rate used for analysis. Audio is always resampled to this rate first,
/// so times never depend on the rate of the original recording.
pub const ANALYSIS_SAMPLE_RATE: u32 = 16_000;

/// Loudness of a recording in 10 ms steps, with silence thresholds that fit it.
pub struct Loudness {
    /// Loudness per step in dBFS
    pub db: Vec<f32>,
    /// Anything below this counts as silence, per step
    pub threshold_db: Vec<f32>,
}

impl Loudness {
    /// Length of one step in seconds
    pub const STEP: f64 = 0.01;

    /// Length of the stretches that get their own threshold, in steps
    const WINDOW: usize = 1000;
    /// Distance between the starts of two stretches, in steps
    const HOP: usize = 100;

    /// Measure loudness and pick thresholds.
    ///
    /// `base_amplitude` is the requested threshold (0-1). It is raised above the
    /// background noise of a noisy recording and lowered for a quiet one, so that
    /// hiss still counts as silence and quiet speech does not.
    pub fn measure(samples: &[f32], sample_rate: u32, base_amplitude: f64) -> Self {
        let step = (sample_rate as usize / 100).max(1);
        let half = step / 2;
        let db: Vec<f32> = (0..samples.len().div_ceil(step))
            .map(|i| {
                let from = (i * step).saturating_sub(half);
                let to = ((i + 1) * step + half).min(samples.len());
                let window = &samples[from..to];
                let power = window.iter().map(|s| s * s).sum::<f32>() / window.len() as f32;
                10.0 * (power + 1e-9).log10()
            })
            .collect();

        // Background noise and speech level of a stretch
        let levels = |part: &[f32]| {
            let mut sorted = part.to_vec();
            sorted.sort_by(f32::total_cmp);
            let percentile = |p: usize| sorted.get(sorted.len() * p / 100).copied().unwrap_or(-90.0);
            (percentile(5), percentile(90))
        };
        let base_db = 20.0 * (base_amplitude.max(1e-4) as f32).log10();
        let threshold = |(noise, speech): (f32, f32)| base_db.max(noise + 8.0).min(speech - 12.0);

        // One recording can hold a loud and a quiet speaker, so every stretch with
        // speech gets its own threshold. Where stretches overlap the lowest one
        // counts: missing a silence is better than cutting off quiet speech.
        let overall = levels(&db);
        let mut local = vec![f32::INFINITY; db.len()];
        for start in (0..db.len()).step_by(Self::HOP) {
            let end = (start + Self::WINDOW).min(db.len());
            let start = end.saturating_sub(Self::WINDOW);
            let (noise, speech) = levels(&db[start..end]);
            let has_speech = speech - noise >= 15.0 && speech >= overall.1 - 25.0;
            if has_speech {
                let value = threshold((noise, speech));
                local[start..end].iter_mut().for_each(|t| *t = t.min(value));
            }
            if end == db.len() {
                break;
            }
        }
        let fallback = threshold(overall);
        let threshold_db =
            local.into_iter().map(|t| if t.is_finite() { t } else { fallback }).collect();

        Self { db, threshold_db }
    }

    pub fn is_loud(&self, step: usize) -> bool {
        self.db.get(step).is_some_and(|&db| db >= self.threshold_db[step])
    }

    /// Runs of sound as (first step, end step), ignoring gaps of up to `max_gap`
    /// steps inside a run and runs shorter than `min_len` steps.
    pub fn loud_runs(&self, max_gap: usize, min_len: usize) -> Vec<(usize, usize)> {
        let mut runs: Vec<(usize, usize)> = Vec::new();
        for i in (0..self.db.len()).filter(|&i| self.is_loud(i)) {
            match runs.last_mut() {
                Some(run) if i - run.1 <= max_gap => run.1 = i + 1,
                _ => runs.push((i, i + 1)),
            }
        }
        runs.retain(|run| run.1 - run.0 >= min_len);
        runs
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
    let silences = detect_silences(&audio_samples, ANALYSIS_SAMPLE_RATE, &config.silence)?;

    Ok(AudioAnalysisResult {
        duration,
        silences,
        sample_rate,
        channels,
    })
}

/// Get audio duration and metadata using ffprobe
fn get_audio_info(video_path: &str) -> Result<(f64, u32, u32), String> {
    let output = super::hidden_command("ffprobe")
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
    let format_output = super::hidden_command("ffprobe")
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
    let output = super::hidden_command("ffmpeg")
        .args([
            "-i", video_path,
            "-vn",
            "-acodec", "pcm_f32le",
            "-ac", "1",
            "-ar", &ANALYSIS_SAMPLE_RATE.to_string(),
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
///
/// `padding` seconds of pause are left next to speech, so cutting a silence never
/// clips the end or start of a word. The start and end of the file have no speech
/// next to them and are not padded.
/// Find the part of each silence that goes over `config.min_duration`
///
/// The allowed pause stays next to the speech, half of it on each side. Before the
/// first and after the last sound there is only one side, which gets all of it.
fn detect_silences(
    samples: &[f32],
    sample_rate: u32,
    config: &SilenceDetectionConfig,
) -> Result<Vec<SilenceSegment>, String> {
    if samples.is_empty() {
        return Ok(Vec::new());
    }

    let loudness = Loudness::measure(samples, sample_rate, config.amplitude_threshold);
    let total = samples.len() as f64 / sample_rate as f64;

    // Sounds shorter than 50 ms (clicks, lip noise) do not end a silence.
    let mut quiet = Vec::new();
    let mut cursor = 0usize;
    for (from, to) in loudness.loud_runs(3, 5) {
        quiet.push((cursor, from));
        cursor = to;
    }
    quiet.push((cursor, loudness.db.len()));

    let mut silences = Vec::new();
    for (from, to) in quiet {
        let raw_start = from as f64 * Loudness::STEP;
        let raw_end = (to as f64 * Loudness::STEP).min(total);
        let (before, after) = if to == loudness.db.len() {
            (config.min_duration, 0.0)
        } else if from == 0 {
            (0.0, config.min_duration)
        } else {
            (config.min_duration / 2.0, config.min_duration / 2.0)
        };
        let (start, end) = (raw_start + before, raw_end - after);
        if end - start < MIN_EXCESS {
            continue;
        }

        let amplitude = |db: &[f32]| 10f32.powf(db[from..to].iter().sum::<f32>() / (to - from) as f32 / 20.0);
        let quietness = calculate_silence_confidence(
            amplitude(&loudness.db),
            amplitude(&loudness.threshold_db),
        );
        silences.push(SilenceSegment {
            start,
            end,
            duration: end - start,
            confidence: 0.5 + 0.5 * quietness,
        });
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
    let output = super::hidden_command("ffprobe")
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

    /// Speech-like tone in the given (start, end) ranges over constant noise.
    fn recording(secs: f64, rate: u32, speech: &[(f64, f64)], level: f32, noise: f32) -> Vec<f32> {
        (0..(secs * rate as f64) as usize)
            .map(|i| {
                let t = i as f64 / rate as f64;
                let hiss = if i % 2 == 0 { noise } else { -noise };
                let voiced = speech.iter().any(|&(a, b)| t >= a && t < b);
                hiss + if voiced { (t * 880.0).sin() as f32 * level } else { 0.0 }
            })
            .collect()
    }

    fn assert_one_silence(samples: &[f32], rate: u32, start: f64, end: f64) {
        let found = detect_silences(samples, rate, &SilenceDetectionConfig::default()).unwrap();
        assert_eq!(found.len(), 1, "{:?}", found);
        assert!((found[0].start - start).abs() < 0.03, "{:?}", found);
        assert!((found[0].end - end).abs() < 0.03, "{:?}", found);
        assert!(found[0].confidence >= 0.5);
    }

    #[test]
    fn only_the_excess_of_a_silence_is_reported() {
        let samples = recording(6.0, 16_000, &[(0.0, 2.0), (4.0, 6.0)], 0.5, 0.0005);
        assert_one_silence(&samples, 16_000, 2.25, 3.75);

        let config = SilenceDetectionConfig { min_duration: 1.2, ..Default::default() };
        let found = detect_silences(&samples, 16_000, &config).unwrap();
        assert_eq!(found.len(), 1);
        assert!((2.0 - found[0].duration - 1.2).abs() < 0.03, "{:?}", found);
    }

    #[test]
    fn silence_at_the_start_and_end_keeps_the_pause_next_to_speech() {
        let samples = recording(6.0, 16_000, &[(2.0, 4.0)], 0.5, 0.0005);
        let found = detect_silences(&samples, 16_000, &SilenceDetectionConfig::default()).unwrap();
        assert_eq!(found.len(), 2, "{:?}", found);
        assert!(found[0].start == 0.0 && (found[0].end - 1.5).abs() < 0.03, "{:?}", found);
        assert!((found[1].start - 4.5).abs() < 0.03 && (found[1].end - 6.0).abs() < 0.03, "{:?}", found);
    }

    #[test]
    fn silence_is_found_in_noisy_and_in_quiet_recordings() {
        let noisy = recording(6.0, 16_000, &[(0.0, 2.0), (4.0, 6.0)], 0.6, 0.03);
        assert_one_silence(&noisy, 16_000, 2.25, 3.75);

        // Quieter than the default threshold throughout: speech must not be cut.
        let quiet = recording(6.0, 16_000, &[(0.0, 2.0), (4.0, 6.0)], 0.015, 0.0002);
        assert_one_silence(&quiet, 16_000, 2.25, 3.75);
    }

    #[test]
    fn quiet_speech_next_to_loud_speech_is_not_silence() {
        // Two clips joined: a quiet one (-41 dB), then a loud one (-21 dB) with more noise.
        let mut samples = recording(15.0, 16_000, &[(0.0, 5.0), (7.0, 15.0)], 0.012, 0.0002);
        samples.extend(recording(15.0, 16_000, &[(0.0, 6.0), (8.0, 15.0)], 0.12, 0.002));
        let found = detect_silences(&samples, 16_000, &SilenceDetectionConfig::default()).unwrap();
        assert_eq!(found.len(), 2, "{:?}", found);
        assert!((found[0].start - 5.25).abs() < 0.03 && (found[0].end - 6.75).abs() < 0.03, "{:?}", found);
        assert!((found[1].start - 21.25).abs() < 0.03 && (found[1].end - 22.75).abs() < 0.03, "{:?}", found);
    }

    #[test]
    fn long_silence_with_only_noise_is_found() {
        let samples = recording(60.0, 16_000, &[(0.0, 5.0), (50.0, 60.0)], 0.3, 0.002);
        assert_one_silence(&samples, 16_000, 5.25, 49.75);
    }

    #[test]
    fn short_pauses_and_clicks_are_not_silences() {
        let pause = recording(4.0, 16_000, &[(0.0, 2.0), (2.3, 4.0)], 0.5, 0.0005);
        assert!(detect_silences(&pause, 16_000, &SilenceDetectionConfig::default()).unwrap().is_empty());

        let click = recording(6.0, 16_000, &[(0.0, 2.0), (3.0, 3.01), (4.0, 6.0)], 0.5, 0.0005);
        assert_one_silence(&click, 16_000, 2.25, 3.75);
    }
}
