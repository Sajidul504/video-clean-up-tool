/**
 * Finds everything that can be cut from a video: silences and filler words.
 */

use super::audio_processor::{self, AudioAnalysisConfig, SilenceDetectionConfig};
use super::filler_detector::{self, FillerDetectionConfig};
use super::segment_analyzer::{self, EditStatistics, SegmentAnalysisConfig, TimelineSegment};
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
    /// Shortest silence to report, in milliseconds
    pub min_silence_duration: f64,
}

impl Default for DetectionSettings {
    fn default() -> Self {
        Self {
            filler_words_enabled: true,
            filler_sensitivity: 75.0,
            silence_enabled: true,
            silence_threshold: -40.0,
            min_silence_duration: 500.0,
        }
    }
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
    let audio_config = AudioAnalysisConfig {
        silence: SilenceDetectionConfig {
            min_duration: settings.min_silence_duration / 1000.0,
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
    let analysis = segment_analyzer::generate_segments(clip_id, &audio, &fillers, &segment_config);
    let statistics = segment_analyzer::calculate_edit_stats(&analysis.segments, audio.duration);
    Ok((analysis.segments, statistics))
}
