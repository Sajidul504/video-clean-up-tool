/**
 * Finds everything that can be cut from a video: silences and filler words.
 */

use super::audio_processor::{self, AudioAnalysisConfig, SilenceDetectionConfig, SilenceSegment};
use super::filler_detector::{self, FillerDetectionConfig};
use super::segment_analyzer::{
    self, EditStatistics, SegmentAnalysisConfig, TimelineSegment,
};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

/// What to look for, as set in the Detection Settings panel
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectionSettings {
    pub filler_words_enabled: bool,
    /// 0-100: how unsure a detection may be. At 100 everything is reported.
    pub filler_sensitivity: f64,
    pub silence_enabled: bool,
    /// Loudness below which audio counts as silence, in dB
    pub silence_threshold: f64,
    /// Silence that stays in the video, in milliseconds. Only the excess is removed.
    pub min_silence_duration: f64,
}

impl Default for DetectionSettings {
    fn default() -> Self {
        Self {
            filler_words_enabled: true,
            filler_sensitivity: 60.0,
            silence_enabled: true,
            silence_threshold: -55.0,
            min_silence_duration: 2000.0,
        }
    }
}

/// A silence this long is rarely a pause: something is being shown without sound
const LONG_SILENCE: f64 = 10.0;
/// Shorter silences than this are cut without looking at the picture
const CHECK_PICTURE_FROM: f64 = 3.0;
/// Average change between pictures half a second apart (0-255) that means a video
/// or another scene is being shown. A person sitting and talking stays well below it.
const MOVING_PICTURE: f64 = 10.0;

/// Whether a silence should stay in the video unless the user removes it
///
/// `silence` is the part over the limit and `allowed` the limit itself, in seconds.
fn keep_silence(
    silence: &SilenceSegment,
    allowed: f64,
    picture_change: impl Fn(f64, f64) -> Option<f64>,
) -> bool {
    let whole = silence.duration + allowed;
    whole >= LONG_SILENCE
        || (whole >= CHECK_PICTURE_FROM
            && picture_change(silence.start, silence.duration).is_some_and(|c| c >= MOVING_PICTURE))
}

/// Average change (0-255) between pictures half a second apart in a part of a video.
/// `None` if there is no picture to compare.
fn picture_change(video_path: &str, start: f64, duration: f64) -> Option<f64> {
    const SIZE: usize = 64 * 36;
    let output = super::hidden_command("ffmpeg")
        .args(["-v", "error", "-ss", &start.to_string(), "-t", &duration.to_string()])
        .args(["-i", video_path, "-an", "-vf", "fps=2,scale=64:36,format=gray"])
        .args(["-f", "rawvideo", "-"])
        .output()
        .ok()?;
    average_change(&output.stdout, SIZE)
}

/// Average difference between neighbouring pictures of `size` bytes each
fn average_change(pictures: &[u8], size: usize) -> Option<f64> {
    let pictures: Vec<&[u8]> = pictures.chunks_exact(size).collect();
    if pictures.len() < 2 {
        return None;
    }
    let total: u64 = pictures
        .windows(2)
        .flat_map(|pair| pair[0].iter().zip(pair[1]))
        .map(|(a, b)| a.abs_diff(*b) as u64)
        .sum();
    Some(total as f64 / ((pictures.len() - 1) * size) as f64)
}

/// Find silences and filler words in a video (blocking)
///
/// `on_progress` receives 0-100 and a description of the current stage.
pub fn analyze_video(
    video_path: &str,
    clip_id: &str,
    settings: &DetectionSettings,
    app: Option<&AppHandle>,
    on_progress: &dyn Fn(u8, &str),
) -> Result<(Vec<TimelineSegment>, EditStatistics), String> {
    on_progress(0, "Finding silences");
    let allowed_silence = settings.min_silence_duration / 1000.0;
    let audio_config = AudioAnalysisConfig {
        silence: SilenceDetectionConfig {
            min_duration: allowed_silence,
            amplitude_threshold: 10f64.powf(settings.silence_threshold / 20.0),
            ..Default::default()
        },
        ..Default::default()
    };
    let mut audio = audio_processor::analyze_audio(video_path, &audio_config)
        .map_err(|e| format!("Audio analysis failed: {}", e))?;
    if !settings.silence_enabled {
        audio.silences.clear();
    }
    let (kept, cut): (Vec<_>, Vec<_>) = audio
        .silences
        .into_iter()
        .partition(|silence| {
            keep_silence(silence, allowed_silence, |s, d| picture_change(video_path, s, d))
        });
    audio.silences = cut;

    let mut fillers = Vec::new();
    if settings.filler_words_enabled {
        let filler_config = FillerDetectionConfig {
            min_confidence: 1.0 - settings.filler_sensitivity / 100.0,
            ..Default::default()
        };
        let report = |progress: u8, stage: &str| {
            on_progress(10 + (progress as u32 * 85 / 100) as u8, stage);
        };
        fillers = filler_detector::detect_fillers_from_audio(video_path, &filler_config, app, &report)
            .map_err(|e| format!("Filler detection failed: {}", e))?;
    }

    // Both detectors have already applied the settings.
    let segment_config = SegmentAnalysisConfig {
        min_silence_duration: 0.0,
        min_confidence: 0.0,
        ..Default::default()
    };
    let mut segments =
        segment_analyzer::generate_segments(clip_id, &audio, &fillers, &segment_config).segments;

    // Kept silences are listed too, so the user can still remove them.
    audio.silences = kept;
    let kept = segment_analyzer::generate_segments(clip_id, &audio, &[], &segment_config).segments;
    segments.extend(kept.into_iter().map(|segment| TimelineSegment { is_active: true, ..segment }));
    segments.sort_by(|a, b| a.start_time.total_cmp(&b.start_time));

    let statistics = segment_analyzer::calculate_edit_stats(&segments, audio.duration);
    Ok((segments, statistics))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn silence(duration: f64) -> SilenceSegment {
        SilenceSegment { start: 5.0, end: 5.0 + duration, duration, confidence: 0.9 }
    }

    #[test]
    fn long_silences_and_moving_pictures_are_kept() {
        let (still, moving) = (|_, _| Some(4.0), |_, _| Some(16.0));
        assert!(!keep_silence(&silence(1.0), 0.5, moving), "too short to be a video");
        assert!(!keep_silence(&silence(6.0), 0.5, still));
        assert!(!keep_silence(&silence(6.0), 0.5, |_, _| None), "audio only");
        assert!(keep_silence(&silence(6.0), 0.5, moving));
        assert!(keep_silence(&silence(65.0), 0.5, still));
        assert!(keep_silence(&silence(9.6), 0.5, still), "10.1 seconds in total");
    }

    #[test]
    fn change_is_averaged_over_neighbouring_pictures() {
        assert_eq!(average_change(&[0, 0, 10, 30, 10, 30], 2), Some(10.0));
        assert_eq!(average_change(&[7, 7], 2), None);
    }
}
