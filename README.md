# korochat

Reads old WhatsApp chats on Linux, behind a lock that your phone's fingerprint opens, and puts the same lock, privacy options and skins over WhatsApp Web. The interface is in Spanish.

- **The window** opens an exported chat (`.zip`, `.txt`) or a folder, also a [KoroMove](https://github.com/jose00735/koromove) copy. Search without minding accents, by date or by kind. Backups are only read, never changed.
- **The lock** closes the window after 30 seconds without use. While it is closed, the program gives out nothing of any chat; the blur is only what you see.
- **The phone app** (`android/`, Android 11 or later) answers with a fingerprint over the Wi-Fi.
- **The overlay** (`overlay/`) for WhatsApp Web: lock, blur, closed permissions, link cleaning, three presets, and a guide where each option can be tried.

## Install (Arch Linux)

    ./make-arch-package.sh --install

Servo draws the window, through the shared library [koroservo](https://github.com/jose00735/koroservo); it is built first if it is missing.

Overlay: install Violentmonkey in Firefox and open `/usr/share/korochat/korochat.user.js`, or load `overlay/dist/extension` as a temporary extension. Then paste the key from korochat, *Bloqueo*.

The phone connects to TCP port 47321 of the computer. With a firewall, allow it from the local network.

## What the lock is worth

- The phone signs a number made up for that one time, with a key that stays in its security hardware. What travels over the Wi-Fi opens nothing a second time.
- It guards the screen. **Exported chats on the disk are not encrypted**, and someone who can use your account's files can read them.
- On WhatsApp Web it is a curtain in the browser: whoever can open the browser's tools or turn off extensions can take it away.
- WhatsApp changes its page often. When it does, blurring or colours may stop working until the overlay is updated.

Not connected with WhatsApp or Meta. The "Estación" skin's badge is invented.

GPL-3.0-or-later
