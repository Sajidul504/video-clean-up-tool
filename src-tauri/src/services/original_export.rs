/**
 * Exports the edited video from the original files.
 *
 * Editing happens on the working media, a small 720p copy of all clips joined
 * together. A list of the originals is saved next to it, so that times on the
 * working media can be turned back into times in the original files.
 */

use crate::models::ExportSegment;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Fade at each cut, so that joining two sounds does not click
const CUT_FADE: f64 = 0.005;

/// One original video and its place on the working media timeline
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkingMediaSource {
    /// Path of the original video
    pub path: String,
    /// Where it starts on the working media timeline, in seconds
    pub start: f64,
    /// How long it is on the working media timeline, in seconds
    pub duration: f64,
}

fn sources_file(working_path: &str) -> PathBuf {
    Path::new(working_path).with_extension("sources.json")
}

/// Remember which originals a working media file was made from
pub fn save_sources(working_path: &str, sources: &[WorkingMediaSource]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(sources)
        .map_err(|e| format!("Failed to describe working media: {}", e))?;
    std::fs::write(sources_file(working_path), json)
        .map_err(|e| format!("Failed to save working media details: {}", e))
}

/// Forget the originals, because the working media is about to be replaced
pub fn clear_sources(working_path: &str) {
    let _ = std::fs::remove_file(sources_file(working_path));
}

/// The originals a working media file was made from, if known
pub fn load_sources(working_path: &str) -> Option<Vec<WorkingMediaSource>> {
    let json = std::fs::read_to_string(sources_file(working_path)).ok()?;
    serde_json::from_str(&json).ok()
}

/// Turn segments of the working media into segments of the original videos
pub fn to_original_segments(
    segments: &[ExportSegment],
    sources: &[WorkingMediaSource],
) -> Vec<ExportSegment> {
    let mut originals = Vec::new();
    for segment in segments {
        for source in sources {
            let start = segment.start_time.max(source.start);
            let end = segment.end_time.min(source.start + source.duration);
            if end > start {
                originals.push(ExportSegment {
                    video_path: source.path.clone(),
                    start_time: start - source.start,
                    end_time: end - source.start,
                    duration: end - start,
                });
            }
        }
    }
    originals
}

/// What has to be known about a video to export from it
#[derive(Debug, Clone, PartialEq)]
pub struct VideoInfo {
    /// Width and height as displayed, after rotation and pixel shape
    pub width: f64,
    pub height: f64,
    pub square_pixels: bool,
    /// Frame rate as a fraction
    pub fps: (u32, u32),
    /// None for a video without sound
    pub audio: Option<AudioInfo>,
}

/// Sound of an original video
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AudioInfo {
    pub rate: u32,
    pub channels: u32,
}

/// Sound of the exported video
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AudioFormat {
    pub rate: u32,
    /// Channel layout as FFmpeg names it
    pub layout: &'static str,
    pub kbps: u32,
}

/// What every player handles well
const STANDARD_AUDIO: AudioFormat = AudioFormat { rate: 48_000, layout: "stereo", kbps: 192 };

impl AudioFormat {
    /// A format that loses no channels and no sample rate of any of the videos.
    /// It stays AAC, because many players are silent with lossless sound in MP4.
    fn matching(infos: &[VideoInfo]) -> Self {
        let sounds = || infos.iter().filter_map(|info| info.audio);
        let Some(rate) = sounds().map(|sound| sound.rate).max() else {
            return STANDARD_AUDIO;
        };
        let (layout, channels) = match sounds().map(|sound| sound.channels).max() {
            Some(0 | 1) => ("mono", 1),
            Some(2) | None => ("stereo", 2),
            Some(3..=6) => ("5.1", 6),
            Some(_) => ("7.1", 8),
        };
        // AAC reaches from 8 to 96 kHz. 160 kbps per channel sounds like the source.
        AudioFormat { rate: rate.clamp(8_000, 96_000), layout, kbps: 160 * channels }
    }
}

/// Read size, frame rate and audio presence with ffprobe
pub fn probe(path: &str) -> Result<VideoInfo, String> {
    if !Path::new(path).exists() {
        return Err(format!(
            "Original video is missing: {}. Move it back and export again.",
            path
        ));
    }
    let output = super::hidden_command("ffprobe")
        .args(["-v", "error", "-print_format", "json", "-show_streams", path])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;
    let json: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to read video details: {}", e))?;
    parse_probe(&json).ok_or_else(|| format!("No video found in {}", path))
}

fn parse_probe(json: &serde_json::Value) -> Option<VideoInfo> {
    let streams = json["streams"].as_array()?;
    let of_type = |kind: &str| streams.iter().find(|s| s["codec_type"] == kind);
    let video = of_type("video")?;
    let fraction = |text: &str, separator: char| -> Option<(u32, u32)> {
        let (a, b) = text.split_once(separator)?;
        let (a, b) = (a.parse().ok()?, b.parse().ok()?);
        (a > 0 && b > 0).then_some((a, b))
    };

    let pixel = video["sample_aspect_ratio"]
        .as_str()
        .and_then(|s| fraction(s, ':'))
        .unwrap_or((1, 1));
    let mut width = video["width"].as_f64()? * pixel.0 as f64 / pixel.1 as f64;
    let mut height = video["height"].as_f64()?;
    let rotation = video["side_data_list"]
        .as_array()
        .and_then(|list| list.iter().find_map(|data| data["rotation"].as_f64()))
        .unwrap_or(0.0);
    if (rotation / 90.0).round() as i64 % 2 != 0 {
        std::mem::swap(&mut width, &mut height);
    }

    let fps = ["avg_frame_rate", "r_frame_rate"]
        .iter()
        .filter_map(|key| fraction(video[*key].as_str()?, '/'))
        .find(|&(a, b)| (1.0..=240.0).contains(&(a as f64 / b as f64)))
        .unwrap_or((30, 1));

    let audio = of_type("audio").map(|sound| AudioInfo {
        rate: sound["sample_rate"]
            .as_str()
            .and_then(|rate| rate.parse().ok())
            .unwrap_or(STANDARD_AUDIO.rate),
        channels: sound["channels"].as_u64().unwrap_or(2) as u32,
    });

    Some(VideoInfo {
        width,
        height,
        square_pixels: pixel.0 == pixel.1,
        fps,
        audio,
    })
}

/// Size of the exported video: the chosen resolution, in the shape of the video.
/// "1080p" is 1920x1080 for a wide video and 1080x1920 for an upright one.
fn output_size(info: &VideoInfo, resolution: Option<(u32, u32)>) -> (u32, u32) {
    let even = |value: f64| ((value / 2.0).round() as u32 * 2).max(2);
    let Some((a, b)) = resolution else {
        return (even(info.width), even(info.height));
    };
    let (long, short) = (a.max(b) as f64, a.min(b) as f64);
    let (box_w, box_h) = if info.height > info.width { (short, long) } else { (long, short) };
    let scale = (box_w / info.width).min(box_h / info.height);
    (even(info.width * scale), even(info.height * scale))
}

/// Everything FFmpeg needs to cut and join the originals
#[derive(Debug)]
pub struct ExportPlan {
    /// Input files in order
    pub inputs: Vec<String>,
    /// Filter graph producing [v] and [a]
    pub graph: String,
    pub fps: (u32, u32),
    pub audio: AudioFormat,
    /// Length of the result in seconds
    pub duration: f64,
}

/// Plan the export of segments of the original videos.
///
/// Cuts are placed on whole frames, and the audio is cut at exactly the same
/// times, so sound and picture stay together however many cuts there are.
///
/// With `keep_original_audio` the sound keeps the channels and sample rate of
/// the originals; otherwise it becomes standard stereo.
pub fn plan_export(
    segments: &[ExportSegment],
    resolution: Option<(u32, u32)>,
    keep_original_audio: bool,
    probe: impl Fn(&str) -> Result<VideoInfo, String>,
) -> Result<ExportPlan, String> {
    let mut inputs: Vec<String> = Vec::new();
    let mut infos: Vec<VideoInfo> = Vec::new();
    for segment in segments {
        if !inputs.contains(&segment.video_path) {
            infos.push(probe(&segment.video_path)?);
            inputs.push(segment.video_path.clone());
        }
    }
    let first = infos.first().ok_or("No segments to export")?;
    let fps = first.fps;
    let rate = fps.0 as f64 / fps.1 as f64;
    let (width, height) = output_size(first, resolution);
    let audio =
        if keep_original_audio { AudioFormat::matching(&infos) } else { STANDARD_AUDIO };
    let (audio_rate, layout) = (audio.rate, audio.layout);

    // (input, first frame, end frame)
    let mut pieces: Vec<(usize, u64, u64)> = Vec::new();
    for segment in segments {
        let input = inputs.iter().position(|path| *path == segment.video_path).unwrap_or(0);
        let from = (segment.start_time.max(0.0) * rate).round() as u64;
        let to = (segment.end_time.max(0.0) * rate).round() as u64;
        if to <= from {
            continue;
        }
        match pieces.last_mut() {
            // Rounding can make neighbours touch: continue without a cut.
            Some(last) if last.0 == input && from == last.2 => last.2 = to,
            _ => pieces.push((input, from, to)),
        }
    }
    if pieces.is_empty() {
        return Err("No segments to export".to_string());
    }

    let mut graph = String::new();
    for (input, info) in infos.iter().enumerate() {
        let used: Vec<usize> = (0..pieces.len()).filter(|&p| pieces[p].0 == input).collect();
        if used.is_empty() {
            // FFmpeg ignores inputs that the graph does not mention.
            continue;
        }
        let labels =
            |kind: &str| used.iter().map(|p| format!("[{}{}]", kind, p)).collect::<String>();

        let square = if info.square_pixels { "" } else { "scale=trunc(iw*sar/2)*2:ih,setsar=1," };
        graph += &format!(
            "[{input}:v:0]fps={}/{}:start_time=0,{square}\
             scale={width}:{height}:force_original_aspect_ratio=decrease:flags=bicubic,\
             pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,split={}{};\n",
            fps.0,
            fps.1,
            used.len(),
            labels("vs"),
        );
        if info.audio.is_some() {
            graph += &format!(
                "[{input}:a:0]aresample={audio_rate}:async=1:first_pts=0,\
                 aformat=sample_fmts=fltp:channel_layouts={layout},asplit={}{};\n",
                used.len(),
                labels("as"),
            );
        }
        for &p in &used {
            let (_, from, to) = pieces[p];
            let (start, end) = (from as f64 / rate, to as f64 / rate);
            let length = end - start;
            graph += &format!(
                "[vs{p}]trim=start_frame={from}:end_frame={to},setpts=PTS-STARTPTS[v{p}];\n"
            );
            if info.audio.is_some() {
                graph += &format!(
                    "[as{p}]atrim=start={start:.6}:end={end:.6},asetpts=PTS-STARTPTS,\
                     afade=t=in:st=0:d={CUT_FADE},\
                     afade=t=out:st={:.6}:d={CUT_FADE}[a{p}];\n",
                    (length - CUT_FADE).max(0.0),
                );
            } else {
                graph += &format!(
                    "anullsrc=r={audio_rate}:cl={layout},atrim=duration={length:.6}[a{p}];\n"
                );
            }
        }
    }
    for p in 0..pieces.len() {
        graph += &format!("[v{p}][a{p}]");
    }
    graph += &format!("concat=n={}:v=1:a=1[v][a]", pieces.len());

    let frames: u64 = pieces.iter().map(|(_, from, to)| to - from).sum();
    Ok(ExportPlan { inputs, graph, fps, audio, duration: frames as f64 / rate })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn segment(path: &str, start: f64, end: f64) -> ExportSegment {
        ExportSegment {
            video_path: path.into(),
            start_time: start,
            end_time: end,
            duration: end - start,
        }
    }

    fn wide() -> VideoInfo {
        VideoInfo {
            width: 1920.0,
            height: 1080.0,
            square_pixels: true,
            fps: (30, 1),
            audio: Some(AudioInfo { rate: 48_000, channels: 2 }),
        }
    }

    #[test]
    fn segments_are_mapped_onto_each_original() {
        let sources = [
            WorkingMediaSource { path: "a.mp4".into(), start: 0.0, duration: 10.0 },
            WorkingMediaSource { path: "b.mp4".into(), start: 10.0, duration: 5.0 },
        ];
        let mapped = to_original_segments(
            &[segment("w", 1.0, 4.0), segment("w", 8.0, 12.0), segment("w", 13.0, 20.0)],
            &sources,
        );
        let summary: Vec<_> =
            mapped.iter().map(|s| (s.video_path.as_str(), s.start_time, s.end_time)).collect();
        assert_eq!(
            summary,
            [("a.mp4", 1.0, 4.0), ("a.mp4", 8.0, 10.0), ("b.mp4", 0.0, 2.0), ("b.mp4", 3.0, 5.0)]
        );
    }

    #[test]
    fn sources_survive_saving() {
        let dir = tempfile::tempdir().unwrap();
        let working = dir.path().join("timeline_proxy.mp4");
        let working = working.to_str().unwrap();
        assert!(load_sources(working).is_none());
        let sources =
            vec![WorkingMediaSource { path: "C:\\My videos\\é.mp4".into(), start: 0.0, duration: 3.5 }];
        save_sources(working, &sources).unwrap();
        assert_eq!(load_sources(working), Some(sources));
        clear_sources(working);
        assert!(load_sources(working).is_none());
    }

    #[test]
    fn output_keeps_the_shape_of_the_video() {
        let size = |w: f64, h: f64, r| output_size(&VideoInfo { width: w, height: h, ..wide() }, r);
        assert_eq!(size(3840.0, 2160.0, Some((1920, 1080))), (1920, 1080));
        assert_eq!(size(1080.0, 1920.0, Some((1920, 1080))), (1080, 1920));
        assert_eq!(size(1440.0, 1080.0, Some((3840, 2160))), (2880, 2160));
        assert_eq!(size(1279.0, 719.0, None), (1280, 720));
    }

    #[test]
    fn probe_handles_rotation_pixel_shape_and_missing_audio() {
        let phone = json!({"streams": [
            {"codec_type": "audio", "sample_rate": "44100", "channels": 1},
            {"codec_type": "video", "width": 1920, "height": 1080, "avg_frame_rate": "30000/1001",
             "side_data_list": [{"rotation": -90}]}]});
        let info = parse_probe(&phone).unwrap();
        assert_eq!((info.width, info.height), (1080.0, 1920.0));
        assert_eq!(info.fps, (30000, 1001));
        assert_eq!(info.audio, Some(AudioInfo { rate: 44_100, channels: 1 }));

        let dv = json!({"streams": [{"codec_type": "video", "width": 720, "height": 576,
            "avg_frame_rate": "0/0", "r_frame_rate": "25/1", "sample_aspect_ratio": "16:15"}]});
        let info = parse_probe(&dv).unwrap();
        assert_eq!((info.width, info.square_pixels), (768.0, false));
        assert_eq!((info.fps, info.audio), ((25, 1), None));

        assert!(parse_probe(&json!({"streams": [{"codec_type": "audio"}]})).is_none());
    }

    #[test]
    fn cuts_fall_on_whole_frames_for_sound_and_picture() {
        let segments = [segment("a", 0.0, 1.01), segment("a", 2.02, 3.0)];
        let plan = plan_export(&segments, Some((1920, 1080)), false, |_| Ok(wide())).unwrap();
        assert!(plan.graph.contains("trim=start_frame=0:end_frame=30,"), "{}", plan.graph);
        assert!(plan.graph.contains("trim=start_frame=61:end_frame=90,"), "{}", plan.graph);
        assert!(plan.graph.contains("atrim=start=2.033333:end=3.000000,"), "{}", plan.graph);
        assert!((plan.duration - 59.0 / 30.0).abs() < 1e-9);
    }

    #[test]
    fn touching_segments_are_joined_and_empty_ones_dropped() {
        let segments = [segment("a", 0.0, 1.0), segment("a", 1.001, 2.0), segment("a", 3.0, 3.001)];
        let plan = plan_export(&segments, None, false, |_| Ok(wide())).unwrap();
        assert!(plan.graph.contains("concat=n=1:"), "{}", plan.graph);
        assert!((plan.duration - 2.0).abs() < 1e-9);
        assert!(plan_export(&[segment("a", 1.0, 1.0)], None, false, |_| Ok(wide())).is_err());
        assert!(plan_export(&[], None, false, |_| Ok(wide())).is_err());
    }

    #[test]
    fn silent_clips_get_a_silent_track() {
        let segments = [segment("a", 0.0, 1.0), segment("b", 0.0, 1.0)];
        let plan = plan_export(&segments, None, false, |path| {
            Ok(VideoInfo { audio: wide().audio.filter(|_| path == "a"), ..wide() })
        })
        .unwrap();
        assert_eq!(plan.inputs, ["a", "b"]);
        assert!(plan.graph.contains("[0:a:0]") && !plan.graph.contains("[1:a:0]"), "{}", plan.graph);
        assert!(plan.graph.contains("anullsrc"), "{}", plan.graph);
    }

    #[test]
    fn sound_becomes_standard_stereo_or_keeps_the_original_format() {
        let segments = [segment("a", 0.0, 1.0), segment("b", 0.0, 1.0), segment("mute", 0.0, 1.0)];
        let sound = |path: &str| match path {
            "a" => Some(AudioInfo { rate: 44_100, channels: 1 }),
            "b" => Some(AudioInfo { rate: 32_000, channels: 6 }),
            _ => None,
        };
        let plan = |segments: &[ExportSegment], keep| {
            plan_export(segments, None, keep, |path| {
                Ok(VideoInfo { audio: sound(path), ..wide() })
            })
            .unwrap()
        };

        assert_eq!(plan(&segments, false).audio, STANDARD_AUDIO);

        let mono = plan(&segments[..1], true);
        assert_eq!(mono.audio, AudioFormat { rate: 44_100, layout: "mono", kbps: 160 });
        assert!(mono.graph.contains("aresample=44100:") && mono.graph.contains("=mono,"));

        // Nothing is lost from either clip, and the silent one fits in
        let mixed = plan(&segments, true);
        assert_eq!(mixed.audio, AudioFormat { rate: 44_100, layout: "5.1", kbps: 960 });
        assert!(mixed.graph.contains("anullsrc=r=44100:cl=5.1,"), "{}", mixed.graph);

        assert_eq!(plan(&segments[2..], true).audio, STANDARD_AUDIO);
    }

    #[test]
    fn missing_original_is_reported() {
        let error = probe("/nonexistent/holiday.mp4").unwrap_err();
        assert!(error.starts_with("Original video is missing"), "{}", error);
    }
}
