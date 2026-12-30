//! The chats that were opened. Only where they are is kept, and how to show them: the backup itself stays where it is.
use crate::export::{Chat, Kind, Order, fold, parse};
use crate::source::Source;
use crate::{folder, write};
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct Entry {
    pub id: u64,
    /// The folder, zip or txt.
    pub path: PathBuf,
    /// The chat's own file inside.
    pub name: String,
    pub title: String,
    /// Who of `Chat::names` is the owner.
    pub me: Option<String>,
    #[serde(default)]
    pub order: Order,
    pub count: usize,
    pub first: i64,
    pub last: i64,
    pub preview: String,
}
#[derive(Default, Deserialize, Serialize)]
pub struct Library {
    pub entries: Vec<Entry>,
    next: u64,
}
pub struct Opened {
    pub chat: Chat,
    /// Each message without capitals and accents.
    folded: Vec<String>,
    pub source: Arc<Source>,
    dir: String,
}

fn text(source: &Source, name: &str) -> io::Result<String> {
    Ok(String::from_utf8_lossy(&source.read(name)?).into_owned())
}
fn title(path: &Path, name: &str) -> String {
    let stem = |s: &str| s.rsplit('/').next().unwrap_or(s).trim_end_matches(".txt").trim_end_matches(".zip").to_string();
    let t = stem(name);
    // The iPhone calls every chat "_chat.txt": then the zip has the name.
    let t = if t == "_chat" { stem(&path.to_string_lossy()) } else { t };
    for p in ["WhatsApp Chat with ", "WhatsApp Chat - ", "Chat de WhatsApp con ", "Conversa do WhatsApp com "] {
        if let Some(r) = t.strip_prefix(p) { return r.trim().to_string() }
    }
    t
}

impl Library {
    fn file() -> PathBuf {
        folder().join("library.json")
    }
    pub fn load() -> io::Result<Library> {
        match std::fs::read(Self::file()) {
            Ok(b) => serde_json::from_slice(&b).map_err(io::Error::other),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Library::default()),
            Err(e) => Err(e),
        }
    }
    pub fn save(&self) -> io::Result<()> {
        write(&Self::file(), &serde_json::to_vec_pretty(self)?)
    }
    /// How many chats of `path` are in the library now. The same one again only brings itself up to date.
    pub fn add(&mut self, path: &Path) -> io::Result<usize> {
        let path = path.canonicalize()?;
        let source = Source::open(&path)?;
        let mut n = 0;
        for name in source.chats() {
            let Some(chat) = text(&source, &name).ok().and_then(|t| parse(&t, Order::Auto)) else { continue };
            let (Some(first), Some(last)) = (chat.messages.first(), chat.messages.last()) else { continue };
            let shown = chat.messages.iter().rev().find(|m| m.from.is_some()).unwrap_or(last);
            let old = self.entries.iter().position(|e| e.path == path && e.name == name);
            let mut e = old.map(|i| self.entries.remove(i)).unwrap_or_else(|| {
                self.next += 1;
                let me = chat.koromove.then(|| "Me".to_string()).filter(|m| chat.names.contains(m));
                Entry { id: self.next, path: path.clone(), title: title(&path, &name), name: name.clone(), me, ..Entry::default() }
            });
            (e.count, e.first, e.last) = (chat.messages.len(), first.time, last.time);
            e.preview = shown.text.chars().take(120).collect();
            self.entries.push(e);
            n += 1;
        }
        self.entries.sort_by_key(|e| std::cmp::Reverse(e.last));
        Ok(n)
    }
    pub fn get(&self, id: u64) -> Option<&Entry> {
        self.entries.iter().find(|e| e.id == id)
    }
    pub fn get_mut(&mut self, id: u64) -> Option<&mut Entry> {
        self.entries.iter_mut().find(|e| e.id == id)
    }
}

impl Entry {
    pub fn open(&self) -> io::Result<Opened> {
        let source = Arc::new(Source::open(&self.path)?);
        let chat = parse(&text(&source, &self.name)?, self.order).ok_or_else(|| io::Error::other("no messages"))?;
        let dir = self.name.rfind('/').map_or(String::new(), |i| self.name[..=i].into());
        Ok(Opened { folded: chat.messages.iter().map(|m| fold(&m.text)).collect(), chat, source, dir })
    }
}
#[derive(Default)]
pub struct Filter {
    pub words: String,
    pub from: Option<usize>,
    /// "media", "audio", "doc", "link", or anything else for all.
    pub kind: String,
}
impl Opened {
    /// The attachment of a message, by its name in the backup, if it is there.
    pub fn file(&self, i: usize) -> Option<String> {
        let f = self.chat.messages.get(i)?.file.as_ref()?;
        Some(format!("{}{f}", self.dir)).filter(|f| self.source.has(f))
    }
    /// Which messages have all the words.
    pub fn find(&self, f: &Filter) -> Vec<usize> {
        let words = fold(&f.words);
        let words: Vec<&str> = words.split_whitespace().collect();
        self.chat.messages.iter().zip(&self.folded).enumerate().filter(|(_, (m, t))| {
            f.from.is_none_or(|w| m.from == Some(w)) && words.iter().all(|w| t.contains(w)) && match &*f.kind {
                "media" => matches!(m.kind, Kind::Image | Kind::Video),
                "audio" => m.kind == Kind::Audio,
                "doc" => m.kind == Kind::Doc,
                "link" => t.contains("http://") || t.contains("https://") || t.contains("www."),
                _ => true,
            }
        }).map(|(i, _)| i).collect()
    }
    /// The first message of a day or after it.
    pub fn at(&self, time: i64) -> usize {
        self.chat.messages.iter().position(|m| m.time >= time).unwrap_or(self.chat.messages.len().saturating_sub(1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    const CHAT: &str = "24/12/2025, 21:05 - Ana: Feliz Navidad, ñandú!\n24/12/2025, 21:06 - Luis: IMG-1.jpg (archivo adjunto)\n25/12/2025, 08:00 - Ana: mira https://example.org\n25/12/2025, 08:01 - Luis: IMG-2.jpg (archivo adjunto)\n";

    fn check(path: &Path) {
        let mut l = Library::default();
        assert_eq!((l.add(path).unwrap(), l.add(path).unwrap(), l.entries.len()), (1, 1, 1));
        let e = &l.entries[0];
        assert_eq!((&*e.title, e.count), ("Ana", 4));
        let o = e.open().unwrap();
        let find = |w: &str, k: &str, from| o.find(&Filter { words: w.into(), kind: k.into(), from });
        assert_eq!(find("NANDU navidad", "", None), [0]);
        assert_eq!(find("", "media", None), [1, 3]);
        assert_eq!(find("", "link", Some(0)), [2]);
        assert_eq!(find("", "link", Some(1)), [0; 0]);
        assert_eq!((o.file(1).is_some(), o.file(3), o.file(0)), (true, None, None));
        assert_eq!(o.source.read(&o.file(1).unwrap()).unwrap(), b"photo");
        assert_eq!((o.at(e.first + 36000), o.at(i64::MAX)), (2, 3));
    }
    #[test]
    fn a_folder_and_a_zip() {
        let d = std::env::temp_dir().join(format!("korochat-test-{}", std::process::id()));
        let inside = d.join("folder");
        std::fs::create_dir_all(&inside).unwrap();
        std::fs::write(inside.join("Chat de WhatsApp con Ana.txt"), CHAT).unwrap();
        std::fs::write(inside.join("IMG-1.jpg"), "photo").unwrap();
        check(&inside);
        let file = d.join("WhatsApp Chat - Ana.zip");
        let mut z = zip::ZipWriter::new(std::fs::File::create(&file).unwrap());
        for (n, b) in [("_chat.txt", CHAT), ("IMG-1.jpg", "photo")] {
            z.start_file(n, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b.as_bytes()).unwrap();
        }
        z.finish().unwrap();
        check(&file);
        std::fs::remove_dir_all(d).unwrap();
    }
}
