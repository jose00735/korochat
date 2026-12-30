//! Answers the interface. While it is locked, nothing of any chat is given out: the blur is only what is seen.
use crate::{Event, HOME, agent, media};
use http::{HeaderMap, HeaderValue, StatusCode, header::CONTENT_TYPE};
use korochat_core::export::Order;
use korochat_core::library::{Entry, Filter, Library, Opened};
use serde_json::{Value, json};
use servo::{WebResourceLoad, WebResourceResponse};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use winit::event_loop::EventLoopProxy;

pub struct Reply { status: StatusCode, kind: &'static str, body: Vec<u8> }
fn send(load: WebResourceLoad, reply: Reply) {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static(reply.kind));
    let url = load.request().url.clone().into_url();
    let mut i = load.intercept(WebResourceResponse::new(url).headers(headers).status_code(reply.status));
    i.send_body_data(reply.body);
    i.finish();
}

struct Inner {
    /// Opened with the duress PIN: there are no chats, and the lock cannot be changed.
    cover: AtomicBool,
    proxy: Mutex<EventLoopProxy<Event>>,
    open: AtomicBool,
    /// Grows with each lock: an answer begun before it is not given after it.
    times: AtomicU64,
    library: Mutex<Library>,
    /// The last chats that were read, the newest at the end.
    chats: Mutex<Vec<(u64, Arc<Opened>)>>,
}
pub struct Api {
    proxy: EventLoopProxy<Event>,
    inner: Arc<Inner>,
    waiting: RefCell<HashMap<u64, (WebResourceLoad, Option<u64>)>>,
    next: Cell<u64>,
}
fn hold<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Api {
    pub fn new(proxy: EventLoopProxy<Event>) -> Api {
        let library = Library::load().unwrap_or_else(|e| {
            eprintln!("korochat: library.json: {e}");
            std::process::exit(1)
        });
        let inner = Arc::new(Inner { cover: AtomicBool::new(false), proxy: Mutex::new(proxy.clone()), open: AtomicBool::new(false), times: AtomicU64::new(0), library: Mutex::new(library), chats: Mutex::default() });
        // "Lock now" from a phone.
        let p = proxy.clone();
        std::thread::spawn(move || {
            let mut seen = None;
            loop {
                match agent::call("watch", &json!({ "locked": seen.unwrap_or(0) })) {
                    Ok(v) => {
                        let now = v["locked"].as_u64();
                        if seen.is_some() && now != seen && p.send_event(Event::Lock).is_err() { return }
                        seen = now;
                    }
                    Err(_) => std::thread::sleep(Duration::from_secs(3)),
                }
            }
        });
        Api { proxy, inner, waiting: RefCell::default(), next: Cell::default() }
    }
    pub fn is_open(&self) -> bool {
        self.inner.open.load(Ordering::SeqCst)
    }
    pub fn playing(&self) -> bool {
        media::playing()
    }
    /// False: it was closed already, or there would be no way to open it.
    pub fn lock(&self) -> bool {
        if !self.inner.open.load(Ordering::SeqCst) { return false }
        // Asked to the file, not to the agent: this may not wait.
        if korochat_core::lock::Keys::load().is_ok_and(|k| !k.is_set()) { return false }
        self.inner.open.store(false, Ordering::SeqCst);
        self.inner.times.fetch_add(1, Ordering::SeqCst);
        hold(&self.inner.chats).clear();
        media::clear();
        true
    }
    pub fn handle(&self, load: WebResourceLoad) {
        let url = load.request().url.clone().into_url();
        if matches!(url.scheme(), "data" | "blob") { return }
        if !url.as_str().starts_with(HOME) {
            return send(load, Reply { status: StatusCode::FORBIDDEN, kind: "text/plain", body: vec![] }); // never the network
        }
        let path = url.path().trim_start_matches('/').to_string();
        let own: Option<(&'static str, &'static [u8])> = match &*path {
            "" => Some(("text/html; charset=utf-8", include_bytes!("../ui/index.html"))),
            "style.css" => Some(("text/css; charset=utf-8", include_bytes!("../ui/style.css"))),
            "app.js" => Some(("text/javascript; charset=utf-8", include_bytes!("../ui/app.js"))),
            "guide.js" => Some(("text/javascript; charset=utf-8", include_bytes!("../../overlay/src/guide.js"))),
            _ => None,
        };
        if let Some((kind, body)) = own { return send(load, Reply { status: StatusCode::OK, kind, body: body.into() }) }
        let q: HashMap<String, String> = url.query_pairs().into_owned().collect();
        let id = self.next.replace(self.next.get() + 1);
        let private = !path.starts_with("lock/");
        let times = self.inner.times.load(Ordering::SeqCst);
        self.waiting.borrow_mut().insert(id, (load, private.then_some(times)));
        let (proxy, inner) = (self.proxy.clone(), self.inner.clone());
        std::thread::spawn(move || {
            let done = match path.strip_prefix("lock/") {
                Some(p) => door(&inner, p, &q).map(text),
                None if inner.open.load(Ordering::SeqCst) => answer(&inner, &path, &q),
                None => Err("locked".into()),
            };
            let _ = proxy.send_event(Event::Reply(id, done.unwrap_or_else(refuse)));
        });
    }
    pub fn finish(&self, id: u64, reply: Reply) {
        let Some((load, times)) = self.waiting.borrow_mut().remove(&id) else { return };
        let late = times.is_some_and(|t| t != self.inner.times.load(Ordering::SeqCst));
        send(load, if late { refuse("locked".into()) } else { reply });
    }
}
fn text(v: Value) -> Reply {
    Reply { status: StatusCode::OK, kind: "application/json; charset=utf-8", body: v.to_string().into_bytes() }
}
fn refuse(e: String) -> Reply {
    let status = if e == "locked" { StatusCode::LOCKED } else { StatusCode::INTERNAL_SERVER_ERROR };
    Reply { status, kind: "text/plain; charset=utf-8", body: e.into_bytes() }
}
type Query = HashMap<String, String>;
fn get<'a>(q: &'a Query, k: &str) -> &'a str {
    q.get(k).map_or("", |s| s)
}
fn number(q: &Query, k: &str) -> Option<usize> {
    get(q, k).parse().ok()
}

fn door(inner: &Inner, what: &str, q: &Query) -> Result<Value, String> {
    let open = inner.open.load(Ordering::SeqCst);
    let opened = |mut v: Value, good: bool| { if good { inner.cover.store(v["cover"] == true, Ordering::SeqCst); if let Some(o) = v.as_object_mut() { o.remove("cover"); } inner.open.store(true, Ordering::SeqCst) } Ok(v) };
    let one = |k: &str| json!({ k: get(q, k) });
    match what {
        "status" => {
            let mut v = agent::call("status", &json!({}))?;
            // Before a phone or a PIN is set there is nothing to ask for.
            if v["set"] == false { inner.open.store(true, Ordering::SeqCst) }
            let open = inner.open.load(Ordering::SeqCst);
            let cover = inner.cover.load(Ordering::SeqCst);
            if !open || cover { v["names"] = json!([]); v["duress"] = false.into() }
            v["overlay"] = Value::Null;
            v["open"] = open.into();
            Ok(v)
        }
        "ask" => agent::call("ask", &json!({})),
        "cancel" => agent::call("cancel", &one("id")),
        "wait" => { let v = agent::call("wait", &one("id"))?; let good = v["state"] == "open"; opened(v, good) }
        "pin" => { let v = agent::call("pin", &json!({ "id": get(q, "id"), "pin": get(q, "pin") }))?; let good = v["open"] == true; opened(v, good) }
        // Changing who may open it: only from inside.
        _ if !open => Err("locked".into()),
        _ if inner.cover.load(Ordering::SeqCst) => Err("later".into()),
        "pair" => {
            let link = agent::call("pair", &json!({}))?["link"].as_str().unwrap_or("").to_string();
            let code = qrcode::QrCode::new(&link).map_err(|e| e.to_string())?;
            let svg = code.render::<qrcode::render::svg::Color>().min_dimensions(260, 260).build();
            Ok(json!({ "link": link, "svg": svg }))
        }
        "pairing" => agent::call("pairing", &json!({})),
        "unpair" => agent::call("unpair", &one("id")),
        "set-pin" | "set-duress" => agent::call(what, &one("pin")),
        "overlay" => Ok(json!({ "key": agent::call("status", &json!({}))?["overlay"] })),
        _ => Err("unknown".into()),
    }
}

fn entry(e: &Entry) -> Value {
    json!({ "id": e.id, "title": e.title, "count": e.count, "first": e.first, "last": e.last, "preview": e.preview, "me": e.me, "order": e.order })
}
fn chat(inner: &Inner, id: u64) -> Result<Arc<Opened>, String> {
    if let Some((_, c)) = hold(&inner.chats).iter().find(|c| c.0 == id) { return Ok(c.clone()) }
    let times = inner.times.load(Ordering::SeqCst);
    let e = hold(&inner.library).get(id).cloned().ok_or("missing")?;
    let o = Arc::new(e.open().map_err(|_| "missing")?);
    let mut all = hold(&inner.chats);
    if times == inner.times.load(Ordering::SeqCst) {
        all.push((id, o.clone()));
        if all.len() > 4 { all.remove(0); }
    }
    Ok(o)
}
/// The desktop's own window to choose a file or folder.
fn pick(folder: bool) -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let tries: [(&str, Vec<&str>); 2] = if folder {
        [("kdialog", vec!["--getexistingdirectory", &home]), ("zenity", vec!["--file-selection", "--directory"])]
    } else {
        [("kdialog", vec!["--getopenfilename", &home, "*.zip *.txt"]), ("zenity", vec!["--file-selection"])]
    };
    let out = tries.iter().find_map(|(p, a)| Command::new(p).args(a).output().ok())?;
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string()).filter(|s| out.status.success() && !s.is_empty())
}

fn answer(inner: &Inner, what: &str, q: &Query) -> Result<Reply, String> {
    let id = get(q, "id").parse().unwrap_or(0);
    let io = |e: std::io::Error| e.to_string();
    let attached = || -> Result<(Arc<Opened>, String), String> {
        let c = chat(inner, id)?;
        let f = c.file(number(q, "i").ok_or("missing")?).ok_or("missing")?;
        Ok((c, f))
    };
    if inner.cover.load(Ordering::SeqCst) { return if what == "chats" { Ok(text(json!([]))) } else if what == "lock-now" { let _ = hold(&inner.proxy).send_event(Event::Lock); Ok(text(json!({}))) } else { Err("later".into()) } }
    Ok(text(match what {
        // Only these two addresses, never one that comes from a chat.
        "web" => {
            let to = if get(q, "to") == "install" { format!("http://127.0.0.1:{}/korochat.user.js", agent::port()) } else { "https://web.whatsapp.com/".into() };
            let mut c = Command::new("xdg-open").arg(to).spawn().map_err(io)?;
            std::thread::spawn(move || c.wait());
            json!({})
        }
        "copy" => {
            use std::io::Write;
            let mut c = Command::new("wl-copy").stdin(std::process::Stdio::piped()).spawn().map_err(|_| "wl-copy")?;
            c.stdin.take().ok_or("wl-copy")?.write_all(get(q, "text").as_bytes()).map_err(io)?;
            json!({})
        }
        "lock-now" => { let _ = inner.proxy.lock().map(|p| p.send_event(Event::Lock)); json!({}) }
        "chats" => hold(&inner.library).entries.iter().map(entry).collect(),
        "pick" | "add" => {
            let Some(path) = (if what == "add" { Some(get(q, "path").into()) } else { pick(get(q, "folder") == "1") }) else { return Ok(text(json!({ "added": null }))) };
            let mut l = hold(&inner.library);
            let n = l.add(path.as_ref()).map_err(io)?;
            l.save().map_err(io)?;
            drop(l);
            hold(&inner.chats).clear();
            json!({ "added": n })
        }
        "chat" => {
            let c = chat(inner, id)?;
            let mut v = entry(hold(&inner.library).get(id).ok_or("missing")?);
            v["names"] = json!(c.chat.names);
            v["counts"] = json!(c.chat.counts);
            v
        }
        "messages" => {
            let c = chat(inner, id)?;
            let from = number(q, "from").unwrap_or(0);
            let n = number(q, "n").unwrap_or(100).min(300);
            c.chat.messages.iter().enumerate().skip(from).take(n).map(|(i, m)| {
                json!({ "i": i, "t": m.time, "from": m.from, "x": m.text, "k": m.kind, "f": m.file.as_ref().map(|f| f.rsplit('/').next()), "here": c.file(i).is_some(), "w": m.missing, "e": m.edited })
            }).collect()
        }
        "find" => {
            let c = chat(inner, id)?;
            let all = c.find(&Filter { words: get(q, "q").into(), from: number(q, "from"), kind: get(q, "kind").into() });
            let list: Vec<Value> = all.iter().rev().take(400).map(|&i| {
                let m = &c.chat.messages[i];
                json!({ "i": i, "t": m.time, "from": m.from, "x": m.text.chars().take(300).collect::<String>(), "k": m.kind, "f": m.file, "here": c.file(i).is_some() })
            }).collect();
            json!({ "count": all.len(), "list": list })
        }
        "at" => json!({ "i": chat(inner, id)?.at(get(q, "t").parse().unwrap_or(0)) }),
        "picture" => {
            let (c, f) = attached()?;
            let (kind, body) = media::picture(&c, &f, if get(q, "big") == "1" { 2400 } else { 560 })?;
            return Ok(Reply { status: StatusCode::OK, kind, body });
        }
        "play" => { let (c, f) = attached()?; media::play(&c, &f)?; json!({}) }
        "stop" => { media::stop(); json!({}) }
        "playing" => json!({ "on": media::playing() }),
        "open" => { let (c, f) = attached()?; media::open(&c, &f)?; json!({}) }
        "save" => { let (c, f) = attached()?; json!({ "to": media::save(&c, &f)? }) }
        "change" => {
            let mut l = hold(&inner.library);
            let e = l.get_mut(id).ok_or("missing")?;
            if let Some(t) = q.get("title").map(|t| t.trim()).filter(|t| !t.is_empty()) { e.title = t.chars().take(120).collect() }
            if let Some(m) = q.get("me") { e.me = Some(m.clone()) /* "": not in the list */ }
            if let Some(o) = q.get("order") {
                e.order = match &**o { "dmy" => Order::Dmy, "mdy" => Order::Mdy, _ => Order::Auto };
                hold(&inner.chats).retain(|c| c.0 != id);
            }
            l.save().map_err(io)?;
            json!({})
        }
        // Only korochat's note of it. The backup is not touched.
        "forget" => {
            let mut l = hold(&inner.library);
            l.entries.retain(|e| e.id != id);
            l.save().map_err(io)?;
            json!({})
        }
        _ => return Err("unknown".into()),
    }))
}
