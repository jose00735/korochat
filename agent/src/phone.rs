//! The door for phones: lines of JSON over TCP. Nothing secret is sent, and nothing that would work twice.
use crate::{State, name};
use korochat_core::lock::{PHONE_PORT, Phone, is_key, mac, message, random, same, signed};
use serde_json::{Value, json};
use std::io::{self, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

static OPEN: AtomicUsize = AtomicUsize::new(0);

pub fn port() -> u16 {
    std::env::var("KOROCHAT_PHONE_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(PHONE_PORT)
}
/// This computer's addresses in the house.
pub fn addresses() -> Vec<String> {
    let mut out = vec![];
    // SAFETY: walks the list that getifaddrs made, and frees it once.
    unsafe {
        let mut list = std::ptr::null_mut();
        if libc::getifaddrs(&mut list) != 0 { return out }
        let mut at = list;
        while !at.is_null() {
            let i = &*at;
            if !i.ifa_addr.is_null() && (*i.ifa_addr).sa_family as i32 == libc::AF_INET && i.ifa_flags & libc::IFF_UP as u32 != 0 {
                let ip = Ipv4Addr::from(u32::from_be((*i.ifa_addr.cast::<libc::sockaddr_in>()).sin_addr.s_addr));
                let device = std::ffi::CStr::from_ptr(i.ifa_name).to_string_lossy();
                let made_up = ["docker", "br-", "virbr", "veth", "tun", "wg", "tailscale"].iter().any(|p| device.starts_with(p));
                if ip.is_private() && !made_up { out.push(ip.to_string()) }
            }
            at = i.ifa_next;
        }
        libc::freeifaddrs(list);
    }
    out
}
fn at_home(a: &SocketAddr) -> bool {
    match a.ip().to_canonical() {
        IpAddr::V4(a) => a.is_private() || a.is_loopback() || a.is_link_local(),
        IpAddr::V6(a) => a.is_loopback() || a.is_unique_local() || a.is_unicast_link_local(),
    }
}

pub fn serve(state: State) {
    let door = loop {
        match TcpListener::bind((Ipv4Addr::UNSPECIFIED, port())) {
            Ok(d) => break d,
            Err(e) => eprintln!("korochat-agent: the door for phones: {e}"),
        }
        std::thread::sleep(Duration::from_secs(10));
    };
    for c in door.incoming().flatten() {
        // Only the local network, and not too many at once.
        if !c.peer_addr().is_ok_and(|a| at_home(&a)) || OPEN.load(Ordering::Relaxed) >= 16 { continue }
        OPEN.fetch_add(1, Ordering::Relaxed);
        let s = state.clone();
        std::thread::spawn(move || {
            let mut line = Line { c, have: vec![] };
            let _ = talk(&s, &mut line);
            OPEN.fetch_sub(1, Ordering::Relaxed);
        });
    }
}

struct Line { c: TcpStream, have: Vec<u8> }
impl Line {
    fn say(&mut self, v: Value) -> io::Result<()> {
        self.c.write_all(format!("{v}\n").as_bytes())
    }
    /// None: nothing yet. Lines are short; whoever sends more is not a phone of ours.
    fn hear(&mut self, most: Duration) -> io::Result<Option<Value>> {
        let bad = |w: &str| io::Error::new(io::ErrorKind::InvalidData, w.to_string());
        let until = Instant::now() + most;
        loop {
            if let Some(i) = self.have.iter().position(|b| *b == b'\n') {
                let l: Vec<u8> = self.have.drain(..=i).collect();
                return serde_json::from_slice(&l).map(Some).map_err(|_| bad("not JSON"));
            }
            if self.have.len() > 4096 { return Err(bad("too long")) }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() { return Ok(None) }
            self.c.set_read_timeout(Some(left.max(Duration::from_millis(1))))?;
            let mut b = [0; 1024];
            match self.c.read(&mut b) {
                Ok(0) => return Err(io::ErrorKind::UnexpectedEof.into()),
                Ok(n) => self.have.extend_from_slice(&b[..n]),
                Err(e) if matches!(e.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) => return Ok(None),
                Err(e) => return Err(e),
            }
        }
    }
}

fn talk(state: &State, line: &mut Line) -> io::Result<()> {
    line.c.set_nodelay(true)?;
    line.c.set_write_timeout(Some(Duration::from_secs(5)))?;
    let (pc, hello) = (state.get().keys.pc.clone(), random(18));
    line.say(json!({ "korochat": 1, "pc": pc, "name": name(), "nonce": hello }))?;
    let Some(first) = line.hear(Duration::from_secs(10))? else { return Ok(()) };
    let text = |v: &Value, k: &str| v[k].as_str().unwrap_or("").to_string();
    let (id, proof) = (text(&first, "phone"), text(&first, "mac"));
    let phone = if first["key"].is_string() { pair(state, &hello, &first) } else {
        state.get().keys.phones.iter().find(|p| p.id == id && same(&proof, &mac(&p.secret, &["hello", &hello, &id]))).cloned()
    };
    let Some(phone) = phone else {
        std::thread::sleep(Duration::from_millis(500));
        return line.say(json!({ "ok": false }));
    };
    // The phone checks this: only the computer it was paired with can say it.
    line.say(json!({ "ok": true, "mac": mac(&phone.secret, &["pc", &hello, &phone.id]) }))?;
    state.get().phones_here += 1;
    state.tell();
    let r = stay(state, line, &pc, &phone);
    state.get().phones_here -= 1;
    r
}

fn pair(state: &State, hello: &str, v: &Value) -> Option<Phone> {
    let text = |k: &str| v[k].as_str().unwrap_or("").to_string();
    let (id, key, name) = (text("phone"), text("key"), text("name"));
    let mut l = state.get();
    let p = l.pairing.as_ref().filter(|p| p.done.is_none() && p.until > Instant::now())?;
    if !same(&text("mac"), &mac(&p.secret, &["pair", hello, &id, &key, &name])) || !is_key(&key) || !(8..=64).contains(&id.len()) { return None }
    let name: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    let phone = Phone { id, name: name.clone(), key, secret: p.secret.clone() };
    let before = l.keys.clone();
    l.keys.phones.retain(|p| p.id != phone.id);
    l.keys.phones.push(phone.clone());
    if let Err(e) = l.keys.save() {
        eprintln!("korochat-agent: {e}");
        l.keys = before;
        return None;
    }
    if let Some(p) = &mut l.pairing { p.done = Some(name) }
    Some(phone)
}

/// As long as the app is open on the phone: it hears at once when something wants to be opened.
fn stay(state: &State, line: &mut Line, pc: &str, phone: &Phone) -> io::Result<()> {
    // What the phone was last asked: the number, the names, which asks, and since when.
    let mut asked: Option<(String, String, Vec<String>, Instant)> = None;
    let mut told_idle = false;
    let mut alive = Instant::now();
    loop {
        let (who, ids) = {
            let l = state.get();
            if !l.keys.phones.iter().any(|p| p.id == phone.id && p.key == phone.key) { return line.say(json!({ "ok": false })) }
            l.waiting()
        };
        let stale = asked.as_ref().is_some_and(|a| a.2 != ids || a.3.elapsed() > Duration::from_secs(120));
        if ids.is_empty() {
            asked = None;
            if !told_idle { line.say(json!({ "idle": true }))?; told_idle = true; alive = Instant::now() }
        } else if asked.is_none() || stale {
            let nonce = random(24);
            line.say(json!({ "ask": nonce, "who": who, "mac": mac(&phone.secret, &["ask", &nonce, &who]) }))?;
            (asked, told_idle, alive) = (Some((nonce, who, ids, Instant::now())), false, Instant::now());
        } else if alive.elapsed() > Duration::from_secs(20) {
            line.say(json!({ "here": true }))?; // notices a phone that left
            alive = Instant::now();
        }
        let Some(v) = line.hear(Duration::from_millis(250))? else { continue };
        if let Some(s) = v["open"].as_str() {
            // Each number is good for one try.
            let Some((nonce, who, ids, since)) = asked.take() else { continue };
            let good = since.elapsed() < Duration::from_secs(120) && signed(phone, &message(pc, &nonce, &phone.id, &who), s);
            if good {
                let mut l = state.get();
                for id in &ids { if let Some(a) = l.asks.get_mut(id) { a.open = true } }
                (l.wrong, l.wait_until) = (0, Instant::now());
                drop(l);
                state.tell();
            }
            line.say(json!({ "opened": good }))?;
        } else if let Some(m) = v["lock"].as_str() && same(m, &mac(&phone.secret, &["lock", pc])) {
            state.get().locked += 1;
            state.tell();
            line.say(json!({ "locked": true }))?;
        }
    }
}
