/**
 * Whether the computer runs on its battery.
 *
 * The app only uses this to warn before a slow model drains the battery. It never
 * changes a setting by itself.
 */

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PowerSource {
    Battery,
    /// Plugged in, or a computer without a battery
    Mains,
    Unknown,
}

impl PowerSource {
    pub fn name(self) -> &'static str {
        match self {
            PowerSource::Battery => "battery",
            PowerSource::Mains => "mains",
            PowerSource::Unknown => "unknown",
        }
    }
}

#[cfg(windows)]
pub fn power_source() -> PowerSource {
    /// SYSTEM_POWER_STATUS
    #[repr(C)]
    #[derive(Default)]
    struct SystemPowerStatus {
        ac_line_status: u8,
        battery_flag: u8,
        battery_life_percent: u8,
        system_status_flag: u8,
        battery_life_time: u32,
        battery_full_life_time: u32,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemPowerStatus(status: *mut SystemPowerStatus) -> i32;
    }

    let mut status = SystemPowerStatus::default();
    // SAFETY: the structure has the layout Windows expects and lives for the call.
    if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
        return PowerSource::Unknown;
    }
    match status.ac_line_status {
        0 => PowerSource::Battery,
        1 => PowerSource::Mains,
        _ => PowerSource::Unknown,
    }
}

#[cfg(target_os = "macos")]
pub fn power_source() -> PowerSource {
    match super::hidden_command("pmset").args(["-g", "batt"]).output() {
        Ok(output) => from_pmset(&String::from_utf8_lossy(&output.stdout)),
        Err(_) => PowerSource::Unknown,
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn power_source() -> PowerSource {
    PowerSource::Unknown
}

/// Reads the first line of `pmset -g batt`: "Now drawing from 'Battery Power'"
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn from_pmset(output: &str) -> PowerSource {
    if output.contains("'Battery Power'") {
        PowerSource::Battery
    } else if output.contains("'AC Power'") {
        PowerSource::Mains
    } else {
        PowerSource::Unknown
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_power_source_from_pmset() {
        assert_eq!(from_pmset("Now drawing from 'Battery Power'\n -InternalBattery-0"), PowerSource::Battery);
        assert_eq!(from_pmset("Now drawing from 'AC Power'\n"), PowerSource::Mains);
        assert_eq!(from_pmset(""), PowerSource::Unknown);
    }

    #[test]
    fn asking_does_not_fail() {
        let _ = power_source();
    }
}
