//! Who may open korochat: paired phones, and a spare PIN.
//!
//! A phone holds a private key that its hardware only uses after a fingerprint or face check. To open, it signs a
//! number that this computer has just made up, so that what travels over the Wi-Fi is of no use a second time.
use crate::{folder, write};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use hmac::{Hmac, Mac};
use p256::ecdsa::{Signature, VerifyingKey, signature::Verifier};
use p256::pkcs8::DecodePublicKey;
use serde::{Deserialize, Serialize};
use std::io;

pub const PHONE_PORT: u16 = 47321;
pub const LOCAL_PORT: u16 = 47322;

#[derive(Clone, Deserialize, Serialize)]
pub struct Phone {
    pub id: String,
    pub name: String,
    /// The public half of its key, as Android gives it (SPKI), in base64.
    pub key: String,
    /// Both sides know it since the pairing: they recognise each other by it. It does not open anything.
    pub secret: String,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Keys {
    /// This computer.
    pub pc: String,
    /// For korochat's own window: it may also pair phones.
    pub window: String,
    /// For the overlay in the browser: it may only ask.
    pub overlay: String,
    #[serde(default)]
    pub phones: Vec<Phone>,
    #[serde(default)]
    pub pin: Option<String>,
    /// The PIN to give when forced to: it opens, without what is classified.
    #[serde(default)]
    pub duress: Option<String>,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pin { Real, Duress }

pub fn random(n: usize) -> String {
    let mut b = vec![0; n];
    getrandom::fill(&mut b).expect("the system's random numbers");
    B64.encode(b)
}
pub fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |x, (a, b)| x | (a ^ b)) == 0
}

impl Keys {
    fn file() -> std::path::PathBuf {
        folder().join("lock.json")
    }
    /// Made the first time. A file that cannot be read is an error, not a new start: that would open the lock.
    pub fn load() -> io::Result<Keys> {
        match std::fs::read(Self::file()) {
            Ok(b) => serde_json::from_slice(&b).map_err(io::Error::other),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                let k = Keys { pc: random(9), window: random(24), overlay: random(24), phones: vec![], pin: None, duress: None };
                k.save()?;
                Ok(k)
            }
            Err(e) => Err(e),
        }
    }
    pub fn save(&self) -> io::Result<()> {
        write(&Self::file(), &serde_json::to_vec_pretty(self)?)
    }
    /// Is there any way to open it again?
    pub fn is_set(&self) -> bool {
        !self.phones.is_empty() || self.pin.is_some()
    }
    /// `duress`: the other one. They may not be the same.
    pub fn set_pin(&mut self, pin: &str, duress: bool) -> Result<(), String> {
        if pin.chars().count() < 6 { return Err("short".into()) }
        if self.which(pin).is_some_and(|w| (w == Pin::Duress) != duress) { return Err("same".into()) }
        let mut salt = [0; 16];
        getrandom::fill(&mut salt).map_err(|e| e.to_string())?;
        let salt = SaltString::encode_b64(&salt).map_err(|e| e.to_string())?;
        let hash = Some(argon2::Argon2::default().hash_password(pin.as_bytes(), &salt).map_err(|e| e.to_string())?.to_string());
        if duress { self.duress = hash } else { self.pin = hash }
        Ok(())
    }
    /// Both are always looked at, so that the time it takes does not tell which one it was.
    pub fn which(&self, pin: &str) -> Option<Pin> {
        let is = |h: &Option<String>| h.as_deref().and_then(|p| PasswordHash::new(p).ok()).is_some_and(|h| argon2::Argon2::default().verify_password(pin.as_bytes(), &h).is_ok());
        let (real, duress) = (is(&self.pin), is(&self.duress));
        if real { Some(Pin::Real) } else if duress { Some(Pin::Duress) } else { None }
    }
}

/// Proof of knowing `secret`, bound to what is said.
pub fn mac(secret: &str, parts: &[&str]) -> String {
    let mut m = <Hmac<sha2::Sha256> as Mac>::new_from_slice(secret.as_bytes()).expect("any length");
    m.update(parts.join("\n").as_bytes());
    B64.encode(m.finalize().into_bytes())
}
/// What a phone signs to open: this computer, this once, this phone, and what will open.
pub fn message(pc: &str, nonce: &str, phone: &str, who: &str) -> String {
    ["korochat-open-1", pc, nonce, phone, who].join("\n")
}
pub fn is_key(key: &str) -> bool {
    B64.decode(key).ok().and_then(|k| VerifyingKey::from_public_key_der(&k).ok()).is_some()
}
pub fn signed(phone: &Phone, message: &str, signature: &str) -> bool {
    let check = || {
        let key = VerifyingKey::from_public_key_der(&B64.decode(&phone.key).ok()?).ok()?;
        key.verify(message.as_bytes(), &Signature::from_der(&B64.decode(signature).ok()?).ok()?).ok()
    };
    check().is_some()
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::{SigningKey, signature::Signer};
    use p256::pkcs8::EncodePublicKey;

    #[test]
    fn only_the_paired_phone_opens_and_only_what_it_signed() {
        let key = SigningKey::from_slice(&[7; 32]).unwrap();
        let der = key.verifying_key().to_public_key_der().unwrap();
        let p = Phone { id: "p".into(), name: "x".into(), key: B64.encode(der.as_bytes()), secret: "s".into() };
        let m = message("pc", "n1", "p", "korochat");
        let sign = |k: &SigningKey| { let s: Signature = k.sign(m.as_bytes()); B64.encode(s.to_der()) };
        let s = sign(&key);
        assert!(is_key(&p.key) && !is_key("AAAA"));
        assert!(signed(&p, &m, &s));
        assert!(!signed(&p, &message("pc", "n2", "p", "korochat"), &s));
        assert!(!signed(&p, &message("pc", "n1", "p", "WhatsApp Web"), &s));
        assert!(!signed(&p, &m, &sign(&SigningKey::from_slice(&[8; 32]).unwrap())));
        assert!(!signed(&p, &m, ""));
    }
    #[test]
    fn pin() {
        let mut k = Keys { pc: "".into(), window: "".into(), overlay: "".into(), phones: vec![], pin: None, duress: None };
        assert!(!k.is_set() && k.which("").is_none());
        assert!(k.set_pin("12345", false).is_err());
        k.set_pin("ñandú 9", false).unwrap();
        assert_eq!((k.is_set(), k.which("ñandú 9"), k.which("nandu 9"), k.which("")), (true, Some(Pin::Real), None, None));
        assert!(k.set_pin("ñandú 9", true).is_err());
        k.set_pin("otro 77", true).unwrap();
        assert_eq!((k.which("otro 77"), k.which("ñandú 9")), (Some(Pin::Duress), Some(Pin::Real)));
        assert!(k.set_pin("otro 77", false).is_err());
    }
}
