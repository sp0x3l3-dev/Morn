// Cache only content-addressed Minecraft sounds and images within this process.
// The client, JVM, manifests, mods, libraries and natives never use this path.
use super::*;
use std::{collections::HashMap, time::Instant};

#[derive(Eq, PartialEq)]
pub(super) struct Stamp {
    modified: SystemTime,
    created: Option<SystemTime>,
    #[cfg(unix)]
    inode_and_change: (u64, i64, i64),
}

impl Stamp {
    pub(super) fn read(meta: &fs::Metadata) -> Option<Self> {
        #[cfg(unix)]
        use std::os::unix::fs::MetadataExt;
        let modified = meta.modified().ok()?;
        // Fall back to hashing for coarse (whole second) clocks and future dates.
        if modified.duration_since(UNIX_EPOCH).ok()?.subsec_nanos() == 0
            || modified > SystemTime::now()
        {
            return None;
        }
        Some(Self {
            modified,
            created: meta.created().ok(),
            #[cfg(unix)]
            inode_and_change: (meta.ino(), meta.ctime(), meta.ctime_nsec()),
        })
    }
}

struct Receipt {
    stamp: Stamp,
    checked: Instant,
    hash: String,
    size: u64,
}

#[derive(Default)]
pub(super) struct MediaChecks(Mutex<HashMap<PathBuf, Receipt>>);
impl MediaChecks {
    pub(super) fn clear(&self) {
        self.0.lock().unwrap().clear();
    }

    pub(super) fn matches(&self, file: &FileSpec, stamp: &Stamp) -> bool {
        self.0.lock().unwrap().get(&file.path).is_some_and(|r| {
            r.hash == file.hash
                && r.size == file.size
                && r.stamp == *stamp
                && r.checked.elapsed() < Duration::from_secs(4 * 3600)
        })
    }

    pub(super) fn remember(&self, file: &FileSpec, stamp: Stamp) {
        let mut checks = self.0.lock().unwrap();
        if checks.len() >= 16384 {
            checks.clear();
        }
        checks.insert(
            file.path.clone(),
            Receipt {
                stamp,
                checked: Instant::now(),
                hash: file.hash.clone(),
                size: file.size,
            },
        );
    }
}
