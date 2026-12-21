/**
 * Chooses the graphics card for Whisper.
 *
 * Whisper gives the same kind of result on the processor, only much slower, so
 * everything here falls back to that: no card, too little memory or a build
 * without the `gpu` feature.
 */

/// A graphics card that Whisper can use
#[derive(Debug, Clone, PartialEq)]
struct Card {
    name: String,
    /// Part of the processor, so it shares the normal memory and is slower
    integrated: bool,
    free_memory: usize,
}

/// Memory Whisper needs on top of the model itself
const WORKING_MEMORY: usize = 1024 * 1024 * 1024;

/// The best card for a model of `model_size` bytes, as a position in `cards`
#[cfg_attr(not(feature = "gpu"), allow(dead_code))]
fn choose(cards: &[Card], model_size: usize) -> Option<usize> {
    cards
        .iter()
        .enumerate()
        .filter(|(_, card)| card.free_memory >= model_size + WORKING_MEMORY)
        .max_by_key(|(_, card)| (!card.integrated, card.free_memory))
        .map(|(position, _)| position)
}

/// The number of the card to use for a model of `model_size` bytes.
/// `None` means that Whisper has to run on the processor.
pub fn find_card(model_size: usize) -> Option<i32> {
    let cards = list_cards();
    let position = choose(&cards, model_size);
    match position {
        Some(position) => tracing::info!("Whisper uses the graphics card: {:?}", cards[position]),
        None => tracing::info!("Whisper uses the processor. Graphics cards: {:?}", cards),
    }
    position.map(|position| position as i32)
}

/// All cards in the order in which Whisper counts them
#[cfg(feature = "gpu")]
fn list_cards() -> Vec<Card> {
    use std::ffi::CStr;
    use whisper_rs::whisper_rs_sys::*;

    // SAFETY: the devices are static data of the library, and all pointers passed
    // to it are valid for the duration of the call.
    unsafe {
        (0..ggml_backend_dev_count())
            .filter_map(|index| {
                let device = ggml_backend_dev_get(index);
                let integrated = match ggml_backend_dev_type(device) {
                    ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_GPU => false,
                    ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_IGPU => true,
                    _ => return None,
                };
                let (mut free_memory, mut total) = (0, 0);
                ggml_backend_dev_memory(device, &mut free_memory, &mut total);
                let name = CStr::from_ptr(ggml_backend_dev_description(device));
                Some(Card { name: name.to_string_lossy().into_owned(), integrated, free_memory })
            })
            .collect()
    }
}

#[cfg(not(feature = "gpu"))]
fn list_cards() -> Vec<Card> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    const GB: usize = 1024 * 1024 * 1024;

    fn card(integrated: bool, free_gb: usize) -> Card {
        Card { name: "card".into(), integrated, free_memory: free_gb * GB }
    }

    #[test]
    fn a_separate_card_wins_from_an_integrated_one_with_more_memory() {
        assert_eq!(choose(&[card(true, 16), card(false, 6)], 3 * GB), Some(1));
        assert_eq!(choose(&[card(false, 6), card(true, 16)], 3 * GB), Some(0));
    }

    #[test]
    fn a_card_without_enough_memory_is_not_used() {
        assert_eq!(choose(&[card(true, 16), card(false, 3)], 3 * GB), Some(0));
        assert_eq!(choose(&[card(false, 3)], 3 * GB), None);
        assert_eq!(choose(&[], GB), None);
    }
}
