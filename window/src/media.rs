//! Photos, voice notes and files of a backup.
use korochat_core::export::extension;
use korochat_core::library::Opened;
use korochat_core::source::Source;
use std::io::Cursor;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

/// What a program of the desktop may be asked to open: a backup may bring anything, also programs.
const SAFE: &[&str] = &["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "mp4", "3gp", "mov", "mkv", "webm", "opus", "ogg", "m4a", "mp3", "aac", "amr", "wav", "pdf", "txt", "docx", "xlsx", "pptx", "odt", "ods"];
static VOICE: Mutex<Option<Child>> = Mutex::new(None);

fn cache() -> PathBuf {
    let base = std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".cache"));
    base.join("korochat")
}
/// Files taken out of a zip for another program. They go when korochat opens, locks or closes.
pub fn clear() {
    stop();
    let _ = std::fs::remove_dir_all(cache());
}
pub fn stop() {
    if let Some(mut c) = VOICE.lock().unwrap_or_else(|e| e.into_inner()).take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}
pub fn playing() -> bool {
    VOICE.lock().unwrap_or_else(|e| e.into_inner()).as_mut().is_some_and(|c| matches!(c.try_wait(), Ok(None)))
}

pub fn picture(o: &Opened, file: &str, most: u32) -> Result<(&'static str, Vec<u8>), String> {
    let data = o.source.read(file).map_err(|e| e.to_string())?;
    let mut r = image::ImageReader::new(Cursor::new(data)).with_guessed_format().map_err(|e| e.to_string())?;
    let mut limits = image::Limits::default();
    (limits.max_image_width, limits.max_image_height) = (Some(16000), Some(16000));
    r.limits(limits);
    let mut d = r.into_decoder().map_err(|e| e.to_string())?;
    // Phones turn photos with a note, not by moving the points.
    let turn = image::ImageDecoder::orientation(&mut d).unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut p = image::DynamicImage::from_decoder(d).map_err(|e| e.to_string())?;
    if p.width().max(p.height()) > most { p = p.thumbnail(most, most) }
    p.apply_orientation(turn);
    let mut out = Cursor::new(vec![]);
    if p.color().has_alpha() {
        p.write_to(&mut out, image::ImageFormat::Png).map_err(|e| e.to_string())?;
        return Ok(("image/png", out.into_inner()));
    }
    p.to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 86)).map_err(|e| e.to_string())?;
    Ok(("image/jpeg", out.into_inner()))
}

fn name(file: &str) -> String {
    let n: String = file.rsplit('/').next().unwrap_or("").chars().filter(|c| !c.is_control()).collect();
    let n = n.trim_start_matches(['.', '-']).to_string();
    if n.is_empty() { "file".into() } else { n }
}
fn copy(o: &Opened, file: &str, to: &Path) -> Result<(), String> {
    let mut f = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(to).map_err(|e| e.to_string())?;
    o.source.copy(file, &mut f, 64 << 30).map(drop).map_err(|e| { let _ = std::fs::remove_file(to); e.to_string() })
}
/// Where another program can read it: itself in a folder, or a copy out of the zip.
fn on_disk(o: &Opened, file: &str) -> Result<PathBuf, String> {
    if let Source::Folder(f) = &*o.source { return f.get(file).cloned().ok_or_else(|| "missing".into()) }
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(cache()).map_err(|e| e.to_string())?;
    let to = cache().join(name(file));
    let _ = std::fs::remove_file(&to);
    copy(o, file, &to).map(|_| to)
}
fn start(program: &str, with: &[&str], file: &Path) -> std::io::Result<Child> {
    Command::new(program).args(with).arg(file).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()
}
pub fn play(o: &Opened, file: &str) -> Result<(), String> {
    stop();
    let f = on_disk(o, file)?;
    let c = start("ffplay", &["-nodisp", "-autoexit", "-loglevel", "quiet"], &f).or_else(|_| start("mpv", &["--no-video", "--really-quiet"], &f)).map_err(|_| "no-player")?;
    *VOICE.lock().unwrap_or_else(|e| e.into_inner()) = Some(c);
    Ok(())
}
pub fn open(o: &Opened, file: &str) -> Result<(), String> {
    if !SAFE.contains(&&*extension(file)) { return Err("unsafe".into()) }
    let mut c = start("xdg-open", &[], &on_disk(o, file)?).map_err(|e| e.to_string())?;
    std::thread::spawn(move || c.wait());
    Ok(())
}
/// Into the downloads, without replacing anything.
pub fn save(o: &Opened, file: &str) -> Result<PathBuf, String> {
    let dir = Command::new("xdg-user-dir").arg("DOWNLOAD").output().ok().map(|o| PathBuf::from(String::from_utf8_lossy(&o.stdout).trim())).filter(|d| d.is_dir())
        .unwrap_or_else(|| PathBuf::from(std::env::var_os("HOME").unwrap_or_default()));
    let n = name(file);
    let (stem, ext) = n.rsplit_once('.').map_or((&*n, String::new()), |(a, b)| (a, format!(".{b}")));
    let to = (1..1000).map(|i| dir.join(if i == 1 { n.clone() } else { format!("{stem} ({i}){ext}") })).find(|p| !p.exists()).ok_or("too many")?;
    copy(o, file, &to).map(|_| to)
}
