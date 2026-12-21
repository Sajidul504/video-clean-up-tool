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

/// Edges of a hesitation sound.
///
/// Whisper's end time for an "um" falls inside its sound: near its end with the Small
/// model, near its start with Large. The end of the word before can be early. So the
/// sound at the end time is the "um", not the longest one since the word before.
/// `next_end` is the end of the next word.
///
/// The edges leave some room around the sound, so that nothing of it stays audible.
fn hesitation_sound(
    loudness: &Loudness,
    runs: &[(usize, usize)],
    word: &RoughWord,
    next_end: Option<f64>,
) -> Option<(f64, f64)> {
    /// The end time can miss the sound by this much
    const MAX_DISTANCE: usize = 15;
    /// Room before and after the sound where there is a pause
    const ROOM: (usize, usize) = (8, 12);
    /// Room where another word follows without a pause
    const JOINED_ROOM: usize = 2;
    /// A shorter sound is only the beginning of an "um"
    const MIN_LENGTH: usize = 16;
    let (earliest, end) = (step(word.earliest), step(word.end));
    let next_end = next_end.map(step);
    let distance = |run: &(usize, usize)| run.0.saturating_sub(end).max(end.saturating_sub(run.1));

    let mut index = (0..runs.len()).min_by_key(|&i| distance(&runs[i]))?;
    if distance(&runs[index]) > MAX_DISTANCE {
        return None;
    }

    // A late end time already reaches into the next word. Then a sound that stands on
    // its own between the two words is the hesitation.
    let (from, to) = runs[index];
    let is_next_word = next_end.is_none_or(|next| (from..=to).contains(&next));
    if index > 0 && is_next_word && end < from + 12 {
        let before = runs[index - 1];
        if before.0 > earliest + 15 && (10..=180).contains(&(before.1 - before.0)) {
            index -= 1;
        }
    }
    let run = runs[index];

    // Take in the fade-in and fade-out, but at most half of the pause next to it.
    let pause_before = if index == 0 { run.0 } else { run.0 - runs[index - 1].1 };
    let pause_after = runs.get(index + 1).map_or(loudness.db.len(), |next| next.0) - run.1;
    let mut begin = run.0;
    let mut start = begin - (pause_before / 2).min(ROOM.0);
    let mut stop = run.1 + (pause_after / 2).min(ROOM.1);

    // Without a pause to the word before or after, split at the quietest moment.
    if run.0 + 6 < earliest {
        let from = earliest - 6;
        begin = quietest(loudness, from, (earliest + 10).min(end.saturating_sub(8)).max(from + 1));
        start = begin.saturating_sub(JOINED_ROOM);
    }
    let joined = next_end.filter(|&next| next <= run.1);
    if (joined.is_some() && run.1 > end + 12) || run.1 > end + 60 {
        let from = end.saturating_sub(5).max(begin + 10);
        let to = joined.map_or(0, |next| next.saturating_sub(20)).max(end + 6).max(from + 6);
        stop = quietest(loudness, from, to);
        if stop < begin + MIN_LENGTH {
            let from = begin + MIN_LENGTH;
            stop = quietest(loudness, from, to.max(from + 18));
        }
        stop += JOINED_ROOM;
    }
    Some((seconds(start), seconds(stop)))
}

/// Snap words to the sound. Hesitations with no sound behind them are dropped.
pub fn place_words(rough: Vec<RoughWord>, loudness: &Loudness) -> Vec<PlacedWord> {
    let runs = loudness.loud_runs(3, 4);
    let mut placed: Vec<PlacedWord> = Vec::with_capacity(rough.len());

    let mut rough = rough.into_iter().peekable();
    while let Some(word) = rough.next() {
        let hesitation = is_hesitation(&word.text);
        let sound = if hesitation {
            hesitation_sound(loudness, &runs, &word, rough.peek().map(|next| next.end))
        } else {
            None
        };
        let (mut start, mut end) = sound.unwrap_or_else(|| {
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
            if sound.is_some() && previous.end > start {
                // The precise edge of the hesitation wins.
                previous.end = start.max(previous.start);
            }
            start = start.max(previous.end);
        }
        end = end.max(start + 0.02);

        if hesitation && sound.is_none() {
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
        assert!((placed[1].start - 1.22).abs() < 0.011, "{:?}", placed);
        assert!((placed[1].end - 1.77).abs() < 0.011, "{:?}", placed);
        assert!(placed[2].start >= placed[1].end);
    }

    #[test]
    fn filler_is_not_mistaken_for_the_word_before() {
        // "a woman who was requesting um assistance": the last syllable of "requesting"
        // stands on its own, and the um runs into the next word.
        let mut audio = sound(5.0, &[(1.0, 1.4), (1.6, 1.8), (2.0, 2.75)]);
        audio.db[216] = -35.0;
        let placed = place_words(
            vec![word("requesting", 0.0, 1.65), word("um,", 1.65, 2.17), word("assistance", 2.17, 2.55)],
            &audio,
        );
        assert!((placed[1].start - 1.92).abs() < 0.011, "{:?}", placed);
        assert!((placed[1].end - 2.18).abs() < 0.011, "{:?}", placed);
    }

    #[test]
    fn filler_joined_to_the_word_before_starts_after_it() {
        // "right? But um, because": no pause between "But" and "um"
        let mut audio = sound(5.0, &[(1.0, 1.65), (1.75, 2.2)]);
        audio.db[124] = -35.0;
        let placed = place_words(
            vec![word("But", 0.5, 1.2), word("um,", 1.2, 1.55), word("because", 1.55, 1.83)],
            &audio,
        );
        assert!((placed[1].start - 1.22).abs() < 0.011, "{:?}", placed);
        assert!((placed[1].end - 1.69).abs() < 0.03, "{:?}", placed);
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
        assert!((placed[1].start - 1.0).abs() < 0.011, "{:?}", placed);
        assert!((placed[1].end - 1.5).abs() < 0.011, "{:?}", placed);
    }

    #[test]
    fn a_filler_is_not_cut_off_after_its_beginning() {
        // "Um, there was": Whisper's end time is right after the start of the um
        let mut audio = sound(3.0, &[(1.0, 2.5)]);
        audio.db[112] = -30.0;
        audio.db[132] = -35.0;
        let placed = place_words(
            vec![word("Um,", 0.8, 1.0), word("there", 1.0, 1.34), word("was", 1.34, 1.46)],
            &audio,
        );
        assert!((placed[0].end - 1.34).abs() < 0.011, "{:?}", placed);
    }

    #[test]
    fn a_short_filler_between_pauses_is_kept() {
        let audio = sound(5.0, &[(0.0, 1.0), (2.0, 2.06), (3.0, 4.0)]);
        let placed = place_words(vec![word("end.", 0.0, 1.0), word("Um,", 1.0, 2.04), word("So", 2.04, 3.4)], &audio);
        assert_eq!(placed.len(), 3);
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
