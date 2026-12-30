//! The door for programs of this computer. Web pages cannot use it: they do not know a key, and are not allowed to read
//! the answers.
use crate::{Pairing, State, name, phone};
use korochat_core::lock::{LOCAL_PORT, Pin, random, same};
use serde_json::{Value, json};
use std::io::Read;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};
use tiny_http::{Header, Method, Request, Response, Server};

static BUSY: AtomicUsize = AtomicUsize::new(0);

pub fn port() -> u16 {
    std::env::var("KOROCHAT_LOCAL_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(LOCAL_PORT)
}
pub fn open() -> Result<Server, Box<dyn std::error::Error + Send + Sync>> {
    Server::http(("127.0.0.1", port()))
}
pub fn serve(server: Server, state: State) {
    for r in server.incoming_requests() {
        if BUSY.load(Ordering::Relaxed) >= 48 { continue }
        BUSY.fetch_add(1, Ordering::Relaxed);
        let s = state.clone();
        std::thread::spawn(move || {
            one(&s, r);
            BUSY.fetch_sub(1, Ordering::Relaxed);
        });
    }
}
fn one(state: &State, mut r: Request) {
    let header = |r: &Request, n: &'static str| r.headers().iter().find(|h| h.field.equiv(n)).map(|h| h.value.to_string()).unwrap_or_default();
    let (host, key) = (header(&r, "Host"), header(&r, "X-Korochat"));
    let mut body = String::new();
    let _ = r.as_reader().take(4096).read_to_string(&mut body);
    // The name in the address: a page that points its own name here is not served.
    let here = host == format!("127.0.0.1:{}", port()) || host == format!("localhost:{}", port());
    let (window, overlay) = { let l = state.get(); (same(&key, &l.keys.window), same(&key, &l.keys.overlay)) };
    // The overlay itself holds nothing secret: this is where the browser installs it from.
    if here && *r.method() == Method::Get && r.url() == "/korochat.user.js" {
        let file = std::env::var("KOROCHAT_OVERLAY").unwrap_or_else(|_| "/usr/share/korochat/korochat.user.js".into());
        let kind = Header::from_bytes("Content-Type", "text/javascript; charset=utf-8").expect("constant");
        let _ = match std::fs::read(file) { Ok(b) => r.respond(Response::from_data(b).with_header(kind)), Err(_) => r.respond(Response::from_string("missing").with_status_code(404)) };
        return;
    }
    let (status, v) = if !here || !(window || overlay) { (403, json!({ "error": "key" })) }
        else if *r.method() != Method::Post { (405, json!({ "error": "method" })) }
        else {
            let q: Value = serde_json::from_str(&body).unwrap_or_default();
            answer(state, r.url().trim_start_matches('/'), &q, window)
        };
    let kind = Header::from_bytes("Content-Type", "application/json").expect("constant");
    let _ = r.respond(Response::from_string(v.to_string()).with_status_code(status).with_header(kind));
}

fn answer(state: &State, what: &str, q: &Value, window: bool) -> (u16, Value) {
    let text = |k: &str| q[k].as_str().unwrap_or("").to_string();
    let wrong = |e: &str| (400, json!({ "error": e }));
    match what {
        "status" => {
            let l = state.get();
            let mut v = json!({ "set": l.keys.is_set(), "pin": l.keys.pin.is_some(), "phones": l.keys.phones.len(), "locked": l.locked, "here": l.phones_here });
            if window {
                v["names"] = l.keys.phones.iter().map(|p| json!({ "id": p.id, "name": p.name })).collect();
                v["duress"] = l.keys.duress.is_some().into();
                v["overlay"] = l.keys.overlay.clone().into();
                v["addresses"] = phone::addresses().into();
            }
            (200, v)
        }
        "ask" => {
            let who: String = if window { "korochat".into() } else { "WhatsApp Web".into() };
            let id = state.get().ask(&who);
            state.tell();
            (200, json!({ "id": id }))
        }
        // Answers when it is opened, or after a while: then ask again.
        "wait" => {
            let (id, until) = (text("id"), Instant::now() + Duration::from_secs(20));
            let mut l = state.get();
            loop {
                let Some(a) = l.asks.get_mut(&id) else { return (200, json!({ "state": "gone" })) };
                a.seen = Instant::now();
                if a.open {
                    let cover = a.cover;
                    l.asks.remove(&id);
                    return (200, if cover { json!({ "state": "open", "cover": true }) } else { json!({ "state": "open" }) });
                }
                let left = until.saturating_duration_since(Instant::now());
                if left.is_zero() { return (200, json!({ "state": "waiting", "here": l.phones_here })) }
                l = state.wait(l, left);
            }
        }
        "cancel" => { state.get().asks.remove(&text("id")); state.tell(); (200, json!({})) }
        // Answers when a phone said "lock now".
        "watch" => {
            let (since, until) = (q["locked"].as_u64().unwrap_or(0), Instant::now() + Duration::from_secs(20));
            let mut l = state.get();
            while l.locked == since && Instant::now() < until { l = state.wait(l, until.saturating_duration_since(Instant::now())) }
            (200, json!({ "locked": l.locked }))
        }
        "pin" => {
            let (id, pin) = (text("id"), text("pin"));
            let keys = {
                let mut l = state.get();
                let left = l.wait_until.saturating_duration_since(Instant::now());
                if !left.is_zero() { return (200, json!({ "open": false, "wait": left.as_secs() + 1 })) }
                // Counted before looking, so that many at once do not get more tries.
                l.wrong += 1;
                let pause = if l.wrong < 5 { 0 } else { 30 << (l.wrong - 5).min(7) };
                l.wait_until = Instant::now() + Duration::from_secs(pause);
                l.keys.clone()
            };
            let good = keys.which(&pin);
            let mut l = state.get();
            if let Some(w) = good {
                let cover = w == Pin::Duress;
                (l.wrong, l.wait_until) = (0, Instant::now());
                if let Some(a) = l.asks.get_mut(&id) { (a.open, a.cover) = (true, cover) }
                drop(l);
                state.tell();
                return (200, if cover { json!({ "open": true, "cover": true }) } else { json!({ "open": true }) });
            }
            (200, json!({ "open": false, "wait": l.wait_until.saturating_duration_since(Instant::now()).as_secs() }))
        }
        _ if !window => (403, json!({ "error": "key" })),
        "pair" => {
            let secret = random(24);
            let mut l = state.get();
            let link = format!("korochat://pair?v=1&h={}&p={}&i={}&n={}&s={secret}", phone::addresses().join(","), phone::port(), l.keys.pc, name());
            l.pairing = Some(Pairing { secret, until: Instant::now() + Duration::from_secs(180), done: None });
            (200, json!({ "link": link }))
        }
        "pairing" => {
            let l = state.get();
            (200, match &l.pairing { Some(p) => json!({ "done": p.done, "left": p.until.saturating_duration_since(Instant::now()).as_secs() }), None => json!({ "left": 0 }) })
        }
        "unpair" | "set-pin" | "set-duress" => {
            let mut l = state.get();
            let mut keys = l.keys.clone();
            if what == "unpair" { let id = text("id"); keys.phones.retain(|p| p.id != id) }
            else if text("pin").is_empty() { if what == "set-duress" { keys.duress = None } else { (keys.pin, keys.duress) = (None, None) } }
            else if let Err(e) = keys.set_pin(&text("pin"), what == "set-duress") { return wrong(&e) }
            if let Err(e) = keys.save() { return wrong(&e.to_string()) }
            l.keys = keys;
            (200, json!({ "set": l.keys.is_set() }))
        }
        _ => (404, json!({ "error": "unknown" })),
    }
}
