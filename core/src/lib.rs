//! What korochat's programs share: reading WhatsApp's exports, and the lock.
pub mod export;

pub mod library;
pub mod lock;
pub mod source;

use std::path::{Path, PathBuf};

/// ~/.local/share/korochat, only for this user.
pub fn folder() -> PathBuf {
    let base = std::env::var_os("XDG_DATA_HOME").filter(|d| !d.is_empty()).map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".local/share"));
    base.join("korochat")
}

/// Whole or not at all, and not readable by other users.
pub fn write(path: &Path, data: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
    if let Some(d) = path.parent().filter(|d| !d.exists()) {
        std::fs::DirBuilder::new().recursive(true).mode(0o700).create(d)?;
    }
    let new = path.with_extension(format!("new{}", std::process::id()));
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&new)?;
    f.write_all(data).and_then(|_| f.sync_all()).inspect_err(|_| drop(std::fs::remove_file(&new)))?;
    std::fs::rename(new, path)
}
