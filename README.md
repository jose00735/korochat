# korochat

Puts a secret agent's tools over WhatsApp Web, behind a lock that your phone's fingerprint or a PIN opens. It also reads old exported chats. For Linux; the interface is in Spanish.

## Over WhatsApp Web

- **Lock** after 15 s to 5 min without use, on opening the page, or with Alt+Shift+L. It tells you about failed tries.
- **Three levels**, *Base*, *En misión* and *Zona hostil*: names, photos, messages, permissions and calls close together, or one by one.
- **Classified chats** are struck out in the list and ask for your identity each time.
- **Cover**: Alt+Shift+T turns the tab into a dull spreadsheet.
- **Duress PIN**: opens as usual, without the classified chats and without a sign that any are missing.
- **Sealed envelopes**: text encrypted before WhatsApp sees it (AES-256-GCM, key from a shared phrase with PBKDF2). The other person needs korochat and the phrase. An opened envelope burns after 30 seconds.
- **Looks**: WhatsApp, Estación and Expediente, each light and dark, following the desktop, with a choice of accent. A skin is one small JSON file in `overlay/src/skins`.
- **A guide** where each option can be tried.

The window opens an exported chat (`.zip`, `.txt`) or a folder, also a [KoroMove](https://github.com/jose00735/koromove) copy. Backups are only read, never changed. The phone app is in `android/` (Android 11 or later).

## Install (Arch Linux)

    ./make-arch-package.sh --install

Servo draws the window, through the shared library [koroservo](https://github.com/jose00735/koroservo); it is built first if it is missing.

Overlay: install Violentmonkey in Firefox, then follow the four steps in korochat's window. They open `http://127.0.0.1:47322/korochat.user.js` to install it and copy the key that you paste in the overlay's shield.

The phone connects to TCP port 47321 of the computer. With a firewall, allow it from the local network.

## What the lock is worth

- The phone signs a number made up for that one time, with a key that stays in its security hardware. What travels over the Wi-Fi opens nothing a second time.
- It guards the screen. **Exported chats on the disk are not encrypted**, and someone who can use your account's files can read them.
- On WhatsApp Web it is a curtain in the browser: whoever can open the browser's tools or turn off extensions can take it away.
- It cannot stop screenshots, and it hides nothing on the phone: under duress, the chats are still there.
- The envelopes' encryption uses the browser's own functions, but nobody independent has reviewed how korochat uses them.
- WhatsApp changes its page often. When it does, blurring or colours may stop working until the overlay is updated.

Not connected with WhatsApp or Meta. The "Estación" skin's badge is invented.

GPL-3.0-or-later

## Tests

    python3 tests/agent.py target/debug/korochat-agent
    python3 overlay/tests/firefox.py "$PWD/target/debug/korochat-agent" /tmp/pictures
    python3 overlay/tests/live.py "$PWD/target/debug/korochat-agent" /tmp/pictures violentmonkey.xpi   # Violentmonkey and the real login page
