//! Talks to korochat-agent, and starts it if it is not running.
use korochat_core::lock::{Keys, LOCAL_PORT};
use serde_json::Value;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Mutex, Once};
use std::time::Duration;

static STARTING: Mutex<()> = Mutex::new(());
static KEY: Mutex<Option<String>> = Mutex::new(None);

pub fn port() -> u16 {
    std::env::var("KOROCHAT_LOCAL_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(LOCAL_PORT)
}
fn program() -> PathBuf {
    let next = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join("korochat-agent")));
    next.filter(|p| p.is_file()).unwrap_or_else(|| "/usr/lib/korochat/korochat-agent".into())
}
/// After an upgrade the agent of the version before is still running, and does not know what this window asks for.
/// Its file is not there any more, which is how it is known. Closing it only locks: the new one starts locked.
fn retire_old() {
    let old = format!("{} (deleted)", program().display());
    let of = |pid: i32| std::fs::read_link(format!("/proc/{pid}/exe")).is_ok_and(|e| e.as_os_str() == old.as_str());
    let Ok(all) = std::fs::read_dir("/proc") else { return };
    for pid in all.flatten().filter_map(|d| d.file_name().to_str()?.parse::<i32>().ok()).filter(|p| of(*p)) {
        unsafe { libc::kill(pid, libc::SIGTERM); }
        for _ in 0..50 {
            if !of(pid) { break }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}
fn connect() -> Result<TcpStream, String> {
    static CHECKED: Once = Once::new();
    CHECKED.call_once(retire_old);
    let to = ("127.0.0.1", port());
    if let Ok(c) = TcpStream::connect(to) { return Ok(c) }
    let _one = STARTING.lock().unwrap_or_else(|e| e.into_inner());
    if let Ok(c) = TcpStream::connect(to) { return Ok(c) }
    let mut child = Command::new(program()).stdin(Stdio::null()).stdout(Stdio::null()).spawn().map_err(|e| format!("korochat-agent: {e}"))?;
    std::thread::spawn(move || child.wait());
    for _ in 0..50 {
        std::thread::sleep(Duration::from_millis(60));
        if let Ok(c) = TcpStream::connect(to) { return Ok(c) }
    }
    Err("korochat-agent does not answer".into())
}
/// An error here never opens anything.
pub fn call(what: &str, q: &Value) -> Result<Value, String> {
    let mut c = connect()?;
    let key = {
        let mut k = KEY.lock().unwrap_or_else(|e| e.into_inner());
        if k.is_none() { *k = Some(Keys::load().map_err(|e| e.to_string())?.window) }
        k.clone().unwrap_or_default()
    };
    let body = q.to_string();
    let e = |e: std::io::Error| e.to_string();
    c.set_read_timeout(Some(Duration::from_secs(40))).map_err(e)?;
    write!(c, "POST /{what} HTTP/1.0\r\nHost: 127.0.0.1:{}\r\nX-Korochat: {key}\r\nContent-Length: {}\r\n\r\n{body}", port(), body.len()).map_err(e)?;
    let mut all = String::new();
    c.take(1 << 20).read_to_string(&mut all).map_err(e)?;
    let (head, body) = all.split_once("\r\n\r\n").ok_or("korochat-agent: a broken answer")?;
    let v: Value = serde_json::from_str(body).map_err(|e| e.to_string())?;
    if head.split(' ').nth(1) == Some("200") { Ok(v) } else { Err(v["error"].as_str().unwrap_or("refused").into()) }
}
