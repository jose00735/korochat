//! korochat's lock, in the background: the window and the overlay in the browser ask to be opened, and a paired phone
//! on the Wi-Fi (or the spare PIN) allows it.
//!
//! Two doors: PHONE_PORT for phones, on the local network; LOCAL_PORT only for programs of this computer that know a key.
mod local;
mod phone;

use korochat_core::lock::{Keys, random};
use std::collections::BTreeMap;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

pub struct Ask {
    pub who: String,
    pub open: bool,
    /// Opened with the duress PIN.
    pub cover: bool,
    /// When whoever asked was last heard of.
    pub seen: Instant,
}
/// A phone may be added while this is there.
pub struct Pairing {
    pub secret: String,
    pub until: Instant,
    /// The name of the phone that came.
    pub done: Option<String>,
}
pub struct Lock {
    pub keys: Keys,
    pub asks: BTreeMap<String, Ask>,
    pub pairing: Option<Pairing>,
    /// Grows each time a phone says "lock now".
    pub locked: u64,
    pub wrong: u32,
    pub wait_until: Instant,
    pub phones_here: usize,
}
pub struct Shared {
    lock: Mutex<Lock>,
    news: Condvar,
}
pub type State = Arc<Shared>;

impl Shared {
    pub fn get(&self) -> MutexGuard<'_, Lock> {
        self.lock.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub fn tell(&self) {
        self.news.notify_all();
    }
    pub fn wait<'a>(&self, l: MutexGuard<'a, Lock>, most: Duration) -> MutexGuard<'a, Lock> {
        self.news.wait_timeout(l, most).unwrap_or_else(|e| e.into_inner()).0
    }
}
impl Lock {
    pub fn ask(&mut self, who: &str) -> String {
        self.asks.retain(|_, a| a.seen.elapsed() < Duration::from_secs(40));
        let id = random(12);
        self.asks.insert(id.clone(), Ask { who: who.into(), open: false, cover: false, seen: Instant::now() });
        id
    }
    /// What is waiting to be opened, by name, and the asks behind it.
    pub fn waiting(&self) -> (String, Vec<String>) {
        let w: Vec<_> = self.asks.iter().filter(|(_, a)| !a.open && a.seen.elapsed() < Duration::from_secs(40)).collect();
        let mut names: Vec<&str> = w.iter().map(|(_, a)| &*a.who).collect();
        names.sort();
        names.dedup();
        (names.join(", "), w.iter().map(|(id, _)| id.to_string()).collect())
    }
}

/// This computer's name, for people.
pub fn name() -> String {
    std::fs::read_to_string("/etc/hostname").ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| "PC".into())
}

fn main() {
    if std::env::args().any(|a| a == "--version") {
        return println!("korochat-agent {}", env!("CARGO_PKG_VERSION"));
    }
    let keys = Keys::load().unwrap_or_else(|e| {
        eprintln!("korochat-agent: {}: {e}", korochat_core::folder().join("lock.json").display());
        std::process::exit(1)
    });
    let lock = Lock { keys, asks: BTreeMap::new(), pairing: None, locked: 0, wrong: 0, wait_until: Instant::now(), phones_here: 0 };
    let state: State = Arc::new(Shared { lock: Mutex::new(lock), news: Condvar::new() });
    // The local door also says whether another one is running: then there is nothing to do.
    let local = match local::open() {
        Ok(l) => l,
        Err(e) => {
            eprintln!("korochat-agent: another one is running? {e}");
            std::process::exit(3)
        }
    };
    let s = state.clone();
    std::thread::spawn(move || phone::serve(s));
    local::serve(local, state);
}
