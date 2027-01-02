# korochat

Opens WhatsApp Web in a window of its own, with a secret agent's tools over it, behind a lock that your phone's fingerprint or a PIN opens. It also reads old exported chats. For Linux; the interface is in Spanish.

## In the window

The page is WhatsApp's own, drawn by QtWebEngine; korochat's layer lives in a world that the page cannot see. Until the layer is there, and whenever it is locked, nothing of WhatsApp is drawn. Camera, microphone, location and the rest are also decided by the window, not only by the layer. `korochat-chats` is the other window: the lock's settings, and old chats.

- **Lock** after 15 s to 5 min without use, on opening the page, or with Alt+Shift+L. It tells you about failed tries.
- **Three levels**, *Base*, *En misión* and *Zona hostil*: names, photos, messages, permissions and calls close together, or one by one.
- **Classified chats** are struck out in the list and ask for your identity each time.
- **Cover**: Alt+Shift+T turns the tab into a dull spreadsheet.
- **Duress PIN**: opens as usual, without the classified chats and without a sign that any are missing.
- **Sealed envelopes**: text encrypted before WhatsApp sees it (AES-256-GCM, key from a shared phrase with PBKDF2). The other person needs korochat and the phrase. An opened envelope burns after 30 seconds.
- **Names and photos** can be blurred, struck out or taken away, for all chats or one by one. A chat can have an **alias**, also in its notifications.
- **Archived chats** can leave the list: the shield or Alt+Shift+A opens them.
- **Looks**: WhatsApp, Estación, Expediente and Editor de código, each light and dark, following the desktop, with a choice of accent. A skin is one small JSON file in `overlay/src/skins`.
- **Editor de código** dresses WhatsApp as a code editor with digital rain behind it, and consoles whose output is invented. The window's title changes too.
- **Help** (F1, the shield or the tray) lists everything korochat does, with a search.
- **A guide** where each option can be tried.

## In Plasma

- Closing the window leaves korochat in the tray; Ctrl+Q quits. It can start with the session.
- Notifications carry the chat's name, text and photo, or only say that there is something: as you choose, and never the text while it is locked.
- **Tones**: six of its own (`packaging/tones.py` makes them) or your own sound. Silent in Do Not Disturb. Their volume is that of Plasma's notification sounds.
- **Special chats** have their own tone, and make the icon shine in the tray until you open the chat. KoroUITalgias' Dock shows the shine and the number; other taskbars show the number and mark the icon as urgent.
- **A widget** for the desktop or a panel lists who wrote, by the same privacy rules.

Special chats, aliases and classified chats are kept as salted fingerprints of the name: after a contact is renamed, set them again. What someone writes in a group counts as the group's.

`korochat-chats` opens an exported chat (`.zip`, `.txt`) or a folder, also a [KoroMove](https://github.com/jose00735/koromove) copy. Backups are only read, never changed. The phone app is in `android/` (Android 11 or later).

## Install (Arch Linux)

    ./make-arch-package.sh --install

Servo draws the window, through the shared library [koroservo](https://github.com/jose00735/koroservo); it is built first if it is missing.

Open korochat and scan WhatsApp's code with your phone: it becomes one of your linked devices. Put a PIN from the shield.

The same layer also works in Firefox: `korochat-chats` installs it, with Violentmonkey.

The phone connects to TCP port 47321 of the computer. With a firewall, allow it from the local network.

## What the lock is worth

- The phone signs a number made up for that one time, with a key that stays in its security hardware. What travels over the Wi-Fi opens nothing a second time.
- It guards the screen. **Exported chats on the disk are not encrypted**, and someone who can use your account's files can read them.
- **WhatsApp's session is kept in `~/.local/share/korochat/web`, not encrypted**: someone who can read your account's files could copy it. Its own list of linked devices can close it from the phone.
- In Firefox it is a curtain in the browser: whoever can open the browser's tools or turn off extensions can take it away.
- It cannot stop screenshots, and it hides nothing on the phone: under duress, the chats are still there.
- The envelopes' encryption uses the browser's own functions, but nobody independent has reviewed how korochat uses them.
- WhatsApp changes its page often. When it does, blurring or colours may stop working until the overlay is updated.

Not connected with WhatsApp or Meta. The "Estación" skin's badge is invented.

GPL-3.0-or-later

## Memory

Chromium is not small. The window runs one page process, limits its scripts to 768 MiB and its cache on the disk to 80 MiB, and loads the page again if everything together passes 900 MiB while nobody has used it for five minutes, there is no sound and nothing is downloading, at most once every three hours.

## Tests

    python3 tests/agent.py target/debug/korochat-agent
    python3 overlay/tests/firefox.py "$PWD/target/debug/korochat-agent" /tmp/pictures
    python3 overlay/tests/live.py "$PWD/target/debug/korochat-agent" /tmp/pictures violentmonkey.xpi   # Violentmonkey and the real login page

    cmake -S web -B /tmp/web -DTESTING_DOOR=ON && cmake --build /tmp/web    # only this build takes orders from outside
    python3 web/tests/plasma.py /tmp/web/korochat-web target/debug/korochat-agent /tmp/pictures           # notices, tones, tray, with a pretend desktop
    web/tests/session.sh /tmp/web/korochat-web target/debug/korochat-agent /tmp/pictures                  # in a Plasma of its own, unseen
    python3 web/tests/window.py /tmp/web/korochat-web target/debug/korochat-agent /tmp/pictures           # --live: the real login page
