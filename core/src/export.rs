//! Reads the text of an exported chat: Android's, the iPhone's, and KoroMove's.
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Order { #[default] Auto, Dmy, Mdy }

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind { #[default] Text, Image, Video, Audio, Sticker, Doc, Omit, Gone }

#[derive(Clone, Debug, Default)]
pub struct Message {
    /// Minutes and seconds as the phone wrote them, without a time zone: seconds since 1970 as if it were UTC.
    pub time: i64,
    /// Its place in `Chat::names`; none: a notice of WhatsApp itself.
    pub from: Option<usize>,
    pub text: String,
    pub kind: Kind,
    /// Next to the chat's own file.
    pub file: Option<String>,
    /// What is missing, in the export's words.
    pub missing: Option<String>,
    pub edited: bool,
}
#[derive(Clone, Debug, Default)]
pub struct Chat {
    pub messages: Vec<Message>,
    pub names: Vec<String>,
    pub counts: Vec<usize>,
    /// From KoroMove, where "Me" is the owner.
    pub koromove: bool,
}

fn rx(s: &str) -> Regex {
    Regex::new(s).expect("a constant expression")
}
const WHEN: &str = r"(\d{1,4})([/.\-])(\d{1,2})[/.\-](\d{1,4})\.?,?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([apAP])\.?\s*[mM]\.?)?";
static ANDROID: LazyLock<Regex> = LazyLock::new(|| rx(&format!(r"^{WHEN}\s+[-–]\s?(.*)$")));
static IPHONE: LazyLock<Regex> = LazyLock::new(|| rx(&format!(r"^\[{WHEN}\]\s?(.*)$")));
static SENDER: LazyLock<Regex> = LazyLock::new(|| rx("^([^:\\n\"“«]{1,90}):(?: |$|\\n)"));
static ATTACHED: LazyLock<Regex> = LazyLock::new(|| rx(r"(?i)^(.+\.\w{2,5}) \((?:file attached|archivo adjunto|arquivo anexado|fichier joint|file allegato|Datei angehängt|bestand bijgevoegd)\)$"));
static ATTACHED_IPHONE: LazyLock<Regex> = LazyLock::new(|| rx(r"<[^<>:]{2,24}:\s?([^<>]+\.\w{2,5})>"));
static ATTACHED_KOROMOVE: LazyLock<Regex> = LazyLock::new(|| rx(r"(?:^|\s)\[((?:Media|Attachments)/[^\]\n]+)\]\s?"));
static OMITTED: LazyLock<Regex> = LazyLock::new(|| rx(r"(?i)^<[^<>]*(?:omitted|omitid[oa]s?|ocult[oa]s?|omis|omesso|ausgeschlossen|weggelassen)[^<>]*>"));
static OMITTED_IPHONE: LazyLock<Regex> = LazyLock::new(|| rx(r"(?i)^(image|imagen|foto|video|vídeo|audio|sticker|gif|document|documento|contact card|tarjeta de contacto|video note|nota de video)(?: omitted| omitid[oa])$"));
static EDITED: LazyLock<Regex> = LazyLock::new(|| rx(r"(?i)\s*<(?:This message was edited|Se editó este mensaje|Mensagem editada)\.?>\s*$"));
static DELETED: LazyLock<Regex> = LazyLock::new(|| rx(r"(?i)^(?:This message was deleted|You deleted this message|Se eliminó este mensaje|Este mensaje fue eliminado|Eliminaste este mensaje|Mensagem apagada|Você apagou esta mensagem)\b[^\n]*$"));
static ENCRYPTED: LazyLock<Regex> = LazyLock::new(|| rx(r"(?i)^(?:Messages and calls are end-to-end encrypted|Los mensajes y las llamadas están cifrados)"));

/// Marks that only say which way the text runs, and would hide the date.
fn invisible(c: char) -> bool {
    matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
}

pub fn extension(f: &str) -> String {
    f.rsplit('/').next().and_then(|b| b.rsplit_once('.')).map(|x| x.1.to_lowercase()).unwrap_or_default()
}
pub fn kind_of(f: &str) -> Kind {
    match &*extension(f) {
        "webp" => {
            let l = f.to_lowercase();
            if l.contains("stk") || l.contains("sticker") || l.starts_with("media/") || f.contains("-WA") { Kind::Sticker } else { Kind::Image }
        }
        "was" => Kind::Omit,
        "jpg" | "jpeg" | "png" | "gif" | "heic" | "heif" => Kind::Image,
        "mp4" | "3gp" | "mov" | "mkv" | "webm" => Kind::Video,
        "opus" | "ogg" | "m4a" | "mp3" | "aac" | "amr" | "wav" => Kind::Audio,
        _ => Kind::Doc,
    }
}

/// Days since 1970 of a date (Howard Hinnant's method), or none if there is no such day.
pub fn days(y: i64, m: i64, d: i64) -> Option<i64> {
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let last = match m { 2 => 28 + leap as i64, 4 | 6 | 9 | 11 => 30, 1..=12 => 31, _ => return None };
    if !(1..=last).contains(&d) {
        return None;
    }
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let (yoe, doy) = (y - era * 400, (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1);
    Some(era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468)
}

struct Stamp { a: i64, b: i64, c: i64, long: bool, seconds: i64 }
impl Stamp {
    fn at(&self, o: Order) -> Option<i64> {
        let (y, m, d) = if self.long { (self.a, self.b, self.c) } else if o == Order::Mdy { (self.c, self.a, self.b) } else { (self.c, self.b, self.a) };
        Some(days(if y < 100 { y + 2000 } else { y }, m, d)? * 86400 + self.seconds)
    }
}
fn stamp(line: &str, rx: &Regex) -> Option<(Stamp, String)> {
    let m = rx.captures(line)?;
    let n = |i: usize| m.get(i).map_or(0, |x| x.as_str().parse::<i64>().unwrap_or(0));
    // Both separators have to be the same one.
    let (one, two) = (m.get(2)?.as_str(), line.as_bytes().get(m.get(3)?.end()).copied()? as char);
    if !one.starts_with(two) {
        return None;
    }
    let mut hour = n(5);
    if let Some(ap) = m.get(8) {
        hour = hour % 12 + if ap.as_str().eq_ignore_ascii_case("p") { 12 } else { 0 };
    }
    if hour > 23 || n(6) > 59 || n(7) > 60 {
        return None;
    }
    Some((Stamp { a: n(1), b: n(3), c: n(4), long: m[1].len() == 4, seconds: hour * 3600 + n(6) * 60 + n(7) }, m[9].to_string()))
}

/// None: there is no message of WhatsApp in it.
pub fn parse(text: &str, order: Order) -> Option<Chat> {
    let mut raw: Vec<(Stamp, String)> = vec![];
    let mut style: Option<&Regex> = None;
    let mut seconds = false;
    for line in text.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        let clean: std::borrow::Cow<str> = if line.chars().any(invisible) { line.chars().filter(|c| !invisible(*c)).collect::<String>().into() } else { line.into() };
        let found = match style {
            Some(r) => if clean.starts_with(|c: char| c == '[' || c.is_ascii_digit()) { stamp(&clean, r) } else { None },
            None => [&*ANDROID, &*IPHONE].into_iter().find_map(|r| stamp(&clean, r).inspect(|_| style = Some(r))),
        };
        match found {
            Some(f) => {
                if raw.is_empty() {
                    seconds = style.unwrap().captures(&clean).is_some_and(|m| m.get(7).is_some());
                }
                raw.push(f);
            }
            None => if let Some(last) = raw.last_mut() {
                last.1.push('\n');
                last.1.push_str(&clean);
            },
        }
    }
    let first = raw.first()?;
    let koromove = first.0.long && !seconds;
    let order = if order != Order::Auto { order } else { guess(&raw) };

    let mut chat = Chat { koromove, ..Default::default() };
    let mut last_time = 0;
    for (stamp, body) in raw {
        let time = stamp.at(order).unwrap_or(last_time);
        last_time = time;
        let mut m = Message { time, text: body.trim_end().to_string(), ..Default::default() };
        if let Some(s) = SENDER.captures(&m.text) {
            let rest = m.text[s[0].len()..].to_string();
            if !ENCRYPTED.is_match(&rest) {
                let name = s[1].trim().to_string();
                let i = chat.names.iter().position(|n| *n == name).unwrap_or_else(|| {
                    chat.names.push(name);
                    chat.counts.push(0);
                    chat.names.len() - 1
                });
                chat.counts[i] += 1;
                m.from = Some(i);
            }
            m.text = rest;
        }
        if m.from.is_some() {
            content(&mut m);
        }
        chat.messages.push(m);
    }
    Some(chat)
}
/// A number over 12 settles it; otherwise the order in which time moves forward.
fn guess(raw: &[(Stamp, String)]) -> Order {
    let (day_first, month_first) = (raw.iter().any(|r| !r.0.long && r.0.a > 12), raw.iter().any(|r| !r.0.long && r.0.b > 12));
    if day_first != month_first {
        return if day_first { Order::Dmy } else { Order::Mdy };
    }
    let back = |o| {
        let (mut n, mut last) = (0, i64::MIN);
        for r in raw {
            let t = r.0.at(o).unwrap_or(i64::MIN);
            n += (t < last) as usize;
            last = t;
        }
        n
    };
    if back(Order::Mdy) < back(Order::Dmy) { Order::Mdy } else { Order::Dmy }
}
fn content(m: &mut Message) {
    if let Some(e) = EDITED.find(&m.text) {
        m.edited = true;
        m.text.truncate(e.start());
    }
    let (first, rest) = m.text.split_once('\n').map_or((m.text.clone(), String::new()), |(a, b)| (a.into(), b.into()));
    if let Some(a) = ATTACHED_KOROMOVE.captures(&m.text) {
        let (whole, file) = (a.get(0).unwrap(), a[1].to_string());
        m.text = format!("{}\n{}", &m.text[..whole.start()], &m.text[whole.end()..]).trim().into();
        m.file = Some(file);
    } else if let Some(a) = ATTACHED.captures(&first) {
        m.file = Some(a[1].into());
        m.text = rest;
    } else if let Some(a) = ATTACHED_IPHONE.captures(&m.text) {
        let (whole, file) = (a[0].to_string(), a[1].trim().to_string());
        m.text = m.text.replacen(&whole, "", 1).trim().into();
        m.file = Some(file);
    } else if let Some(a) = OMITTED.find(&m.text) {
        m.kind = Kind::Omit;
        m.text = m.text[a.end()..].trim().into();
    } else if let Some(a) = OMITTED_IPHONE.captures(&first) {
        m.kind = Kind::Omit;
        m.missing = Some(a[1].into());
        m.text = rest;
    } else if DELETED.is_match(&m.text) {
        m.kind = Kind::Gone;
    }
    if let Some(f) = &m.file {
        m.kind = kind_of(f);
    }
}

/// Without capitals and accents, for searching.
pub fn fold(s: &str) -> String {
    if s.is_ascii() { return s.to_ascii_lowercase() }
    s.nfd().filter(|c| !is_combining_mark(*c)).flat_map(char::to_lowercase).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(y: i64, m: i64, d: i64, h: i64, min: i64) -> i64 {
        days(y, m, d).unwrap() * 86400 + h * 3600 + min * 60
    }
    #[test]
    fn android() {
        let c = parse("12/5/24, 9:05 p. m. - Los mensajes y las llamadas están cifrados de extremo a extremo.\n12/5/24, 9:06 p. m. - Ana: hola\nsegunda línea\n13/5/24, 12:00 a. m. - Luis Pérez: IMG-20240513-WA0001.jpg (archivo adjunto)\nmira\n13/5/24, 12:01 a. m. - Ana: <Multimedia omitido>\n13/5/24, 12:02 a. m. - Ana: ok <Se editó este mensaje.>\n", Order::Auto).unwrap();
        assert_eq!(c.names, ["Ana", "Luis Pérez"]);
        assert_eq!(c.counts, [3, 1]);
        assert!(c.messages[0].from.is_none() && !c.koromove);
        assert_eq!((c.messages[1].time, &*c.messages[1].text), (at(2024, 5, 12, 21, 6), "hola\nsegunda línea"));
        let p = &c.messages[2];
        assert_eq!((p.time, p.kind, p.file.as_deref(), &*p.text), (at(2024, 5, 13, 0, 0), Kind::Image, Some("IMG-20240513-WA0001.jpg"), "mira"));
        assert_eq!(c.messages[3].kind, Kind::Omit);
        assert!(c.messages[4].edited && c.messages[4].text == "ok");
    }
    #[test]
    fn iphone_with_hidden_marks_and_american_dates() {
        let c = parse("\u{200e}[1/2/23, 10:00:01 AM] Bo: \u{200e}<attached: 00000001-PHOTO.jpg>\n[1/14/23, 1:00:00 PM] Al: image omitted\n[1/15/23, 1:00:00 PM] Al: This message was deleted.", Order::Auto).unwrap();
        assert_eq!(c.messages[0].time, at(2023, 1, 2, 10, 0) + 1);
        assert_eq!(c.messages[0].file.as_deref(), Some("00000001-PHOTO.jpg"));
        assert_eq!((c.messages[1].kind, c.messages[1].missing.as_deref()), (Kind::Omit, Some("image")));
        assert_eq!(c.messages[2].kind, Kind::Gone);
    }
    #[test]
    fn koromove() {
        let c = parse("2025-03-01 08:00 - Me: [Media/a b/x.opus] \n2025-03-01 08:01 - Sofi: 1/2/3 no es fecha\n5/6 tampoco", Order::Auto).unwrap();
        assert!(c.koromove);
        assert_eq!((c.messages[0].kind, c.messages[0].file.as_deref()), (Kind::Audio, Some("Media/a b/x.opus")));
        assert_eq!(c.messages.len(), 2);
    }
    #[test]
    fn dates_that_say_nothing_follow_time() {
        let c = parse("1/2/24, 10:00 - A: x\n2/2/24, 10:00 - A: y\n1/3/24, 10:00 - A: z", Order::Auto).unwrap();
        assert_eq!(c.messages[1].time - c.messages[0].time, 86400);
        assert!(parse("just a note\nwith lines", Order::Auto).is_none());
        assert!(days(2023, 2, 29).is_none() && days(2024, 2, 29).is_some());
    }
    #[test]
    fn folding() {
        assert_eq!(fold("ÁRBOL Ñandú"), "arbol nandu");
    }
}
