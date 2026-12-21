# Patched speech library

`whisper-rs-sys/` is whisper-rs-sys 0.15.0 (whisper.cpp 1.8.3) from crates.io, with the one
change in `low-queue-priority.patch`. `Cargo.toml` uses it in place of the published crate.

The change lets the Vulkan backend ask the graphics driver for a low priority
(`VK_KHR_global_priority` or `VK_EXT_global_priority`) when `GGML_VK_QUEUE_PRIORITY=low` is set.
The app sets it at start-up (`services/gpu.rs`), so while Whisper runs on the graphics card the
screen, videos and other programs go first. Drivers without the extension, or that refuse the
priority, get the normal one, as before.

To move to a newer whisper-rs-sys: copy the new crate from `~/.cargo/registry/src/*/` over
`whisper-rs-sys/`, apply the patch (`patch -p1 -d whisper-rs-sys < low-queue-priority.patch`)
and change the version in `Cargo.toml` if needed.
