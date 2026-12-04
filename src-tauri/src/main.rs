// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        // Avoid slow first-instance GTK3/GIO file picker stalls caused by GVfs
        // D-Bus volume-monitor probing and AT-SPI2 accessibility bridge timeouts,
        // while respecting any explicit overrides set by the user's environment.
        for (k, v) in [
            ("GIO_USE_VFS", "local"),
            ("GIO_USE_VOLUME_MONITOR", "unix"),
            ("NO_AT_BRIDGE", "1"),
            ("GTK_USE_PORTAL", "1"),
        ] {
            if std::env::var_os(k).is_none() {
                std::env::set_var(k, v);
            }
        }
    }

    timotheos_lib::run()
}
