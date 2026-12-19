/**
 * Places transcribed words precisely on the audio.
 *
 * Whisper says what was spoken and roughly when. Cutting a word out of a video
 * needs its edges to within a few hundredths of a second, so the rough times are
 * snapped to where the sound actually starts and stops.
 */

use super::audio_processor::Loudness;

/// Longest piece of audio given to Whisper at once. It works on 30 second windows.
const MAX_CHUNK: f64 = 28.0;
/// Do not split earlier than this, so that chunks keep enough context.
const MIN_CHUNK: f64 = 15.0;
/// Audio kept around the speech in a chunk
const CHUNK_MARGIN: f64 = 0.2;

/// A word as reported by Whisper
#[derive(Debug, Clone)]
pub struct RoughWord {
    pub text: String,
    /// Where the previous word ended, or the start of the chunk
    pub earliest: f64,
    /// Approximate end of the word
    pub end: f64,
    pub probability: f64,
}

/// A word with precise times
#[derive(Debug, Clone)]
pub struct PlacedWord {
    pub text: String,
    pub start: f64,
    pub end: f64,
    pub probability: f64,
}

/// Whether a word is a hesitation sound ("um", "uh") rather than a real word
pub fn is_hesitation(word: &str) -> bool {
    let word: String = word.chars().filter(|c| c.is_alphabetic()).collect::<String>().to_lowercase();
    matches!(
        word.as_str(),
        "um" | "umm" | "ummm" | "uhm" | "uh" | "uhh" | "uhhh" | "er" | "erm" | "hm" | "hmm" | "mm" | "mmm"
    )
}

fn step(seconds: f64) -> usize {
    (seconds.max(0.0) / Loudness::STEP).round() as usize
}

fn seconds(step: usize) -> f64 {
    step as f64 * Loudness::STEP
}

/// Split a recording into pieces that fit one Whisper window, cutting in pauses
/// and leaving out long silences.
pub fn plan_chunks(loudness: &Loudness) -> Vec<(f64, f64)> {
    let runs = loudness.loud_runs(3, 5);
    let (Some(first), Some(last)) = (runs.first(), runs.last()) else {
        return Vec::new();
    };
    let total = seconds(loudness.db.len());
    let end = (seconds(last.1) + CHUNK_MARGIN).min(total);
    let mut start = (seconds(first.0) - CHUNK_MARGIN).max(0.0);
    let mut chunks = Vec::new();

    while end - start > MAX_CHUNK {
        let (from, to) = (step(start + MIN_CHUNK), step(start + MAX_CHUNK));
        // The longest pause in the window, or else its quietest moment.
        let pause = runs
            .windows(2)
            .map(|pair| (pair[0].1.max(from), pair[1].0.min(to)))
            .filter(|(a, b)| b > a)
            .max_by_key(|(a, b)| b - a);
        let split = match pause {
            Some((a, b)) => (a + b) / 2,
            None => quietest(loudness, from, to),
        };
        chunks.push((start, seconds(split)));

        // Continue at the next sound.
        let next = runs.iter().find(|run| run.1 > split).map_or(split, |run| run.0);
        start = seconds(split).max(seconds(next) - CHUNK_MARGIN);
    }
    if end > start {
        chunks.push((start, end));
    }
    chunks
}

/// The quietest step in a range
fn quietest(loudness: &Loudness, from: usize, to: usize) -> usize {
    (from..to.min(loudness.db.len()))
        .min_by(|&a, &b| loudness.db[a].total_cmp(&loudness.db[b]))
        .unwrap_or(from)
}

/// The quiet run whose start is closest to `around`, searching `before`/`after` it
fn pause_near(loudness: &Loudness, around: f64, before: f64, after: f64) -> Option<(usize, usize)> {
    const MIN_PAUSE: usize = 4;
    let len = loudness.db.len();
    let (from, to) = (step(around - before), step(around + after).min(len));
    let mut i = from;
    let mut best: Option<(usize, usize)> = None;
    while i < to {
        if loudness.is_loud(i) {
            i += 1;
            continue;
        }
        let run_end = (i..len).find(|&j| loudness.is_loud(j)).unwrap_or(len);
        let closer = best.is_none_or(|b| i.abs_diff(step(around)) < b.0.abs_diff(step(around)));
        if run_end - i >= MIN_PAUSE && closer {
            best = Some((i, run_end));
        }
        i = run_end;
    }
    best
}

/// Edges of a hesitation sound that stands on its own between two pauses
fn isolated_sound(
    loudness: &Loudness,
    runs: &[(usize, usize)],
    word: &RoughWord,
) -> Option<(f64, f64)> {
    let (from, to) = (step(word.earliest - 0.06), step(word.end + 0.15));
    let (index, run) = runs
        .iter()
        .enumerate()
        .map(|(i, &run)| (i, run, run.1.min(to).saturating_sub(run.0.max(from))))
        .filter(|(_, run, inside)| {
            let len = run.1 - run.0;
            (10..=180).contains(&len) && *inside * 4 >= len * 3
        })
        .max_by_key(|(_, _, inside)| *inside)
        .map(|(i, run, _)| (i, run))?;

    // Take in the fade-in and fade-out, but at most half of the pause next to it.
    let before = if index == 0 { run.0 } else { run.0 - runs[index - 1].1 };
    let after = runs.get(index + 1).map_or(loudness.db.len(), |next| next.0) - run.1;
    Some((seconds(run.0 - (before / 2).min(2)), seconds(run.1 + (after / 2).min(6))))
}

/// Snap words to the sound. Hesitations with no sound behind them are dropped.
pub fn place_words(rough: Vec<RoughWord>, loudness: &Loudness) -> Vec<PlacedWord> {
    let runs = loudness.loud_runs(3, 4);
    let mut placed: Vec<PlacedWord> = Vec::with_capacity(rough.len());

    for word in rough {
        let hesitation = is_hesitation(&word.text);
        let alone = if hesitation { isolated_sound(loudness, &runs, &word) } else { None };
        let (mut start, mut end) = alone.unwrap_or_else(|| {
            // After a pause the word starts with the next sound. In running speech
            // the quietest moment near the rough time is the best boundary.
            let start = match pause_near(loudness, word.earliest, 0.06, 0.12) {
                Some((_, sound)) if seconds(sound) < word.end => seconds(sound),
                _ => seconds(quietest(loudness, step(word.earliest - 0.06), step(word.earliest + 0.06))),
            };
            let end = match pause_near(loudness, word.end, 0.12, 0.10) {
                Some((silent, _)) if seconds(silent) > start => seconds(silent),
                _ => seconds(quietest(loudness, step(word.end - 0.05), step(word.end + 0.06))),
            };
            (start, end)
        });

        if let Some(previous) = placed.last_mut() {
            if hesitation && alone.is_some() && previous.end > start {
                // The precise edge of the hesitation wins.
                previous.end = start.max(previous.start);
            }
            start = start.max(previous.end);
        }
        end = end.max(start + 0.02);

        if hesitation {
            let (from, to) = (step(start), step(end));
            let sounding = (from..to).filter(|&i| loudness.is_loud(i)).count();
            if sounding * 2 < to - from {
                continue;
            }
        }
        placed.push(PlacedWord { text: word.text, start, end, probability: word.probability });
    }
    placed
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Loudness with sound (-20 dB) in the given ranges and silence (-70 dB) elsewhere
    fn sound(secs: f64, ranges: &[(f64, f64)]) -> Loudness {
        let db: Vec<f32> = (0..step(secs))
            .map(|i| if ranges.iter().any(|&(a, b)| i >= step(a) && i < step(b)) { -20.0 } else { -70.0 })
            .collect();
        Loudness { threshold_db: vec![-40.0; db.len()], db }
    }

    fn word(text: &str, earliest: f64, end: f64) -> RoughWord {
        RoughWord { text: text.into(), earliest, end, probability: 0.9 }
    }

    #[test]
    fn hesitations_are_recognised() {
        for text in ["um", "Um,", "uh...", "Hmm.", "erm"] {
            assert!(is_hesitation(text), "{}", text);
        }
        for text in ["umbrella", "her", "I'm", "a", "hum", "oh"] {
            assert!(!is_hesitation(text), "{}", text);
        }
    }

    #[test]
    fn isolated_filler_gets_its_own_edges() {
        let audio = sound(5.0, &[(0.0, 1.0), (1.3, 1.7), (1.85, 3.0)]);
        // Whisper's times are late and reach into the next word.
        let placed = place_words(
            vec![word("bread,", 0.0, 1.05), word("uh,", 1.05, 1.95), word("you", 1.95, 2.2)],
            &audio,
        );
        assert!((placed[1].start - 1.28).abs() < 0.03, "{:?}", placed);
        assert!((placed[1].end - 1.76).abs() < 0.03, "{:?}", placed);
        assert!(placed[2].start >= placed[1].end);
    }

    #[test]
    fn filler_inside_running_speech_is_cut_at_the_quietest_moments() {
        let mut audio = sound(3.0, &[(0.0, 3.0)]);
        audio.db[102] = -35.0;
        audio.db[148] = -35.0;
        let placed = place_words(
            vec![word("and", 0.5, 1.0), word("um", 1.0, 1.5), word("then", 1.5, 1.9)],
            &audio,
        );
        assert!((placed[1].start - 1.02).abs() < 0.011, "{:?}", placed);
        assert!((placed[1].end - 1.48).abs() < 0.011, "{:?}", placed);
    }

    #[test]
    fn filler_without_sound_is_dropped() {
        let audio = sound(5.0, &[(0.0, 1.0), (4.0, 5.0)]);
        let placed = place_words(vec![word("end.", 0.0, 1.0), word("Um,", 1.0, 2.5)], &audio);
        assert_eq!(placed.len(), 1);
    }

    #[test]
    fn words_never_overlap_or_run_backwards() {
        let audio = sound(4.0, &[(0.0, 1.5), (1.8, 4.0)]);
        let rough = vec![
            word("a", 0.0, 0.0), word("b", 0.0, 0.5), word("um", 0.5, 0.5),
            word("c", 0.5, 1.6), word("d", 1.6, 1.6), word("e", 1.6, 3.9),
        ];
        let placed = place_words(rough, &audio);
        for pair in placed.windows(2) {
            assert!(pair[0].end <= pair[1].start + 1e-9, "{:?}", placed);
        }
        assert!(placed.iter().all(|w| w.end > w.start), "{:?}", placed);
    }

    #[test]
    fn chunks_fit_whisper_and_split_in_pauses() {
        let audio = sound(100.0, &[(1.0, 20.0), (22.0, 45.0), (90.0, 99.0)]);
        let chunks = plan_chunks(&audio);
        assert!(chunks.iter().all(|c| c.1 - c.0 <= MAX_CHUNK + 0.01), "{:?}", chunks);
        assert!((chunks[0].0 - 0.8).abs() < 0.02);
        assert!(chunks[0].1 > 20.0 && chunks[0].1 < 22.0, "{:?}", chunks);
        for speech in [(1.0, 20.0), (22.0, 45.0), (90.0, 99.0)] {
            assert!(chunks.iter().any(|c| c.0 <= speech.0 && c.1 >= speech.1), "{:?}", chunks);
        }
        assert!(plan_chunks(&sound(10.0, &[])).is_empty());

        // No pause at all still has to be split.
        let nonstop = plan_chunks(&sound(70.0, &[(0.0, 70.0)]));
        assert!(nonstop.len() >= 3 && nonstop.iter().all(|c| c.1 - c.0 <= MAX_CHUNK + 0.01));
    }
}
