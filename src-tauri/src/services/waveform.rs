/**
 * Waveform generator service using FFmpeg CLI
 *
 * Generates audio waveform data for timeline visualization.
 */

use std::io::Read;
use std::path::Path;
use std::process::Stdio;
use tauri::Emitter;

/// Rate the audio is read at. Plenty for drawing, and quick to go through.
const SAMPLE_RATE: usize = 16_000;

/// Waveform data for visualization
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct WaveformData {
    /// Loudest point of each step, 0-255. The loudest of the whole video is 255.
    pub peaks: Vec<u8>,
    pub samples_per_second: usize,
}

/// Generate audio waveform data from a video file
///
/// The first peak is at the start of the video, also when its audio starts later.
pub fn generate_waveform(video_path: &str, samples_per_second: usize) -> Result<WaveformData, String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Video file not found: {}", video_path));
    }
    let samples_per_second = samples_per_second.clamp(1, 1000);

    let mut ffmpeg = super::hidden_command("ffmpeg")
        .args(["-v", "error", "-i", video_path, "-vn", "-ac", "1"])
        .args(["-af", &format!("aresample={}:async=1:first_pts=0", SAMPLE_RATE)])
        .args(["-f", "s16le", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Failed to run ffmpeg: {}", e))?;
    let audio = ffmpeg.stdout.take().ok_or("Failed to read audio")?;
    let peaks = read_peaks(audio, samples_per_second);
    let _ = ffmpeg.wait();
    let peaks = peaks.map_err(|e| format!("Failed to read audio: {}", e))?;

    if peaks.is_empty() {
        return Err("No audio samples extracted".to_string());
    }
    Ok(WaveformData { peaks: normalize(&peaks), samples_per_second })
}

/// The loudest sample of every step in 16 bit mono audio
fn read_peaks(mut audio: impl Read, samples_per_second: usize) -> std::io::Result<Vec<u16>> {
    let mut peaks: Vec<u16> = Vec::new();
    let mut buffer = vec![0u8; 1 << 16];
    let mut filled = 0;
    let mut index = 0usize;
    loop {
        let read = audio.read(&mut buffer[filled..])?;
        if read == 0 {
            return Ok(peaks);
        }
        filled += read;
        for sample in buffer[..filled].chunks_exact(2) {
            let level = i16::from_le_bytes([sample[0], sample[1]]).unsigned_abs();
            // Counted from the start, so that steps never drift away from the video.
            let step = index * samples_per_second / SAMPLE_RATE;
            match peaks.get_mut(step) {
                Some(peak) => *peak = level.max(*peak),
                None => peaks.push(level),
            }
            index += 1;
        }
        // Half a sample can be left over.
        if filled % 2 == 1 {
            buffer[0] = buffer[filled - 1];
        }
        filled %= 2;
    }
}

fn normalize(peaks: &[u16]) -> Vec<u8> {
    let loudest = peaks.iter().copied().max().unwrap_or(0).max(1) as u32;
    peaks.iter().map(|&peak| (peak as u32 * 255 / loudest) as u8).collect()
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
    fn peaks_stay_in_step_with_the_audio() {
        // One loud sample at 1.5 s, and an odd number of bytes per read
        struct Pieces(Vec<u8>, usize);
        impl Read for Pieces {
            fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
                let n = 777.min(buffer.len()).min(self.0.len() - self.1);
                buffer[..n].copy_from_slice(&self.0[self.1..self.1 + n]);
                self.1 += n;
                Ok(n)
            }
        }
        let mut samples = vec![100i16; SAMPLE_RATE * 3];
        samples[SAMPLE_RATE * 3 / 2] = i16::MIN;
        let bytes = samples.iter().flat_map(|s| s.to_le_bytes()).collect();

        let peaks = read_peaks(Pieces(bytes, 0), 150).unwrap();
        assert_eq!(peaks.len(), 450);
        assert_eq!(peaks[225], 32768);
        assert!(peaks.iter().enumerate().all(|(i, &p)| i == 225 || p == 100));
        assert_eq!(normalize(&peaks)[225], 255);
        assert_eq!(normalize(&[0, 0]), vec![0, 0]);
    }
}
