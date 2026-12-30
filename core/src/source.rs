//! Where chats come from: a folder, a zip, or one .txt. They are only read, never changed.
use std::collections::HashMap;
use std::fs::File;
use std::io::{self, BufReader, Read};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub enum Source {
    /// The files inside, and where they are.
    Folder(HashMap<String, PathBuf>),
    Zip(Mutex<zip::ZipArchive<BufReader<File>>>, HashMap<String, usize>),
}
/// Larger than any photo or voice note. Videos are copied out in pieces instead.
const MOST: u64 = 256 << 20;

impl Source {
    pub fn open(path: &Path) -> io::Result<Source> {
        let kind = std::fs::metadata(path)?;
        if kind.is_dir() {
            let mut files = HashMap::new();
            walk(path, "", &mut files, 0)?;
            return Ok(Source::Folder(files));
        }
        if path.extension().is_some_and(|e| e.eq_ignore_ascii_case("txt")) {
            // What was exported with it lies next to it.
            let mut files = HashMap::new();
            for e in std::fs::read_dir(path.parent().unwrap_or(Path::new(".")))?.flatten() {
                let txt = e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("txt"));
                if e.file_type()?.is_file() && (!txt || e.path() == path) {
                    files.insert(e.file_name().to_string_lossy().into_owned(), e.path());
                }
            }
            return Ok(Source::Folder(files));
        }
        let mut z = zip::ZipArchive::new(BufReader::new(File::open(path)?)).map_err(io::Error::other)?;
        let mut names = HashMap::new();
        for i in 0..z.len() {
            let f = z.by_index_raw(i).map_err(io::Error::other)?;
            if f.is_file() {
                names.insert(f.name().to_string(), i);
            }
        }
        Ok(Source::Zip(Mutex::new(z), names))
    }
    pub fn has(&self, name: &str) -> bool {
        match self { Source::Folder(f) => f.contains_key(name), Source::Zip(_, f) => f.contains_key(name) }
    }
    /// Every file that may be a chat. In a full backup of a phone, only WhatsApp's part.
    pub fn chats(&self) -> Vec<String> {
        let names: Vec<&String> = match self { Source::Folder(f) => f.keys().collect(), Source::Zip(_, f) => f.keys().collect() };
        let mut all: Vec<String> = names.into_iter().filter(|n| {
            n.to_lowercase().ends_with(".txt") && !n.split('/').rev().skip(1).any(|d| ["Media", "Attachments", "__MACOSX"].contains(&d))
        }).cloned().collect();
        if all.iter().any(|n| in_whatsapp(n)) {
            all.retain(|n| in_whatsapp(n));
        }
        all.sort();
        all
    }
    pub fn read(&self, name: &str) -> io::Result<Vec<u8>> {
        let mut out = vec![];
        self.copy(name, &mut io::Write::by_ref(&mut out), MOST)?;
        Ok(out)
    }
    pub fn copy(&self, name: &str, to: &mut dyn io::Write, most: u64) -> io::Result<u64> {
        let none = || io::Error::new(io::ErrorKind::NotFound, "not in the backup");
        let n = match self {
            Source::Folder(f) => io::copy(&mut File::open(f.get(name).ok_or_else(none)?)?.take(most + 1), to)?,
            Source::Zip(z, f) => {
                let mut z = z.lock().unwrap_or_else(|e| e.into_inner());
                let e = z.by_index(*f.get(name).ok_or_else(none)?).map_err(io::Error::other)?;
                io::copy(&mut e.take(most + 1), to)?
            }
        };
        if n > most { Err(io::Error::other("the file is too large")) } else { Ok(n) }
    }
}
fn in_whatsapp(n: &str) -> bool {
    n.starts_with("WhatsApp/") || n.contains("/WhatsApp/")
}
fn walk(dir: &Path, prefix: &str, out: &mut HashMap<String, PathBuf>, depth: usize) -> io::Result<()> {
    for e in std::fs::read_dir(dir)? {
        let e = e?;
        let name = format!("{prefix}{}", e.file_name().to_string_lossy());
        let kind = e.file_type()?; // links are left alone: they may lead out of the folder
        if kind.is_dir() && depth < 12 {
            walk(&e.path(), &format!("{name}/"), out, depth + 1)?;
        } else if kind.is_file() {
            out.insert(name, e.path());
        }
    }
    Ok(())
}
