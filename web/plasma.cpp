#include <functional>
#include "plasma.h"
#include <KStatusNotifierItem>
#include <QApplication>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusPendingReply>
#include <QDBusReply>
#include <QDBusVariant>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QLinearGradient>
#include <QMenu>
#include <QPainter>
#include <QPainterPath>
#include <QProcess>
#include <QRegularExpression>
#include <QSaveFile>
#include <QStandardPaths>
#include <QStyle>
#include <canberra.h>
#ifdef TESTING_DOOR
#include <iostream>
#endif

static const int FRAMES = 24, SIDE = 64;
static QString ownFolder() { return QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation) + "/korochat/tones"; }
static QString startFile() { return QStandardPaths::writableLocation(QStandardPaths::GenericConfigLocation) + "/autostart/korochat.desktop"; }

/* The icon with a band of light on its way across (0 to 1), or only lit, without the band (less than 0). */
static QIcon lit(const QPixmap &icon, double where) {
  QPixmap p = icon; QPainter g(&p); g.setRenderHint(QPainter::Antialiasing);
  g.setCompositionMode(QPainter::CompositionMode_SourceAtop); g.fillRect(p.rect(), QColor(255, 214, 110, 46));
  if (where >= 0) {
    const double x = (where * 2 - .5) * SIDE; QLinearGradient l(x - 16, 0, x + 16, 14);
    for (auto [s, a] : {std::pair(0., 0), {.35, 90}, {.5, 235}, {.65, 90}, {1., 0}}) l.setColorAt(s, QColor(255, 250, 225, a));
    g.fillRect(p.rect(), l);
  }
  // A spark in the corner, which grows while the light goes by
  const double r = SIDE * (.17 + .09 * (where < 0 ? 0 : std::sin(where * M_PI))), cx = SIDE * .8, cy = SIDE * .2; QPainterPath s(QPointF(cx, cy - r));
  for (auto [x, y] : {std::pair(1, 0), {0, 1}, {-1, 0}, {0, -1}}) s.quadTo(cx, cy, cx + x * r, cy + y * r);
  g.setCompositionMode(QPainter::CompositionMode_SourceOver); g.setPen(QPen(QColor(120, 70, 0, 160), 1)); g.setBrush(QColor(255, 226, 130)); g.drawPath(s);
  return QIcon(p);
}

Plasma::Plasma(QObject *parent) : QObject(parent), item(new KStatusNotifierItem("korochat", this)) {
  item->setCategory(KStatusNotifierItem::Communications); item->setStandardActionsEnabled(false);
  auto *m = new QMenu; // the words say nothing of WhatsApp: the cover may be on
  m->addAction(QIcon::fromTheme("window"), "Abrir", this, &Plasma::clicked); m->addAction(QIcon::fromTheme("object-locked"), "Bloquear", this, &Plasma::lock);
  m->addAction(QIcon::fromTheme("help-contents"), "Ayuda", this, &Plasma::help);
  m->addSeparator(); m->addAction(QIcon::fromTheme("application-exit"), "Salir", this, &Plasma::quit); item->setContextMenu(m);
  connect(item, &KStatusNotifierItem::activateRequested, this, &Plasma::clicked);
  connect(&step, &QTimer::timeout, this, &Plasma::frame);
  refresh(true);
}
Plasma::~Plasma() { unread = 0; shining = false; refresh(); if (speaker) ca_context_destroy(speaker); }
bool Plasma::hasTray() {
  QDBusMessage m = QDBusMessage::createMethodCall("org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher", "org.freedesktop.DBus.Properties", "Get"); m << "org.kde.StatusNotifierWatcher" << "IsStatusNotifierHostRegistered"; m.setAutoStartService(false);
  const QDBusReply<QDBusVariant> r = QDBusConnection::sessionBus().call(m, QDBus::Block, 1000); return r.isValid() && r.value().variant().toBool();
}

void Plasma::refresh(bool force) {
  const bool bright = shining && !covered; const int n = numbered && !covered ? unread : 0;
  const QString now = QString("%1 %2 %3").arg(bright).arg(n).arg(covered); if (now == said && !force) return;
  said = now;
  item->setTitle(covered ? "Presupuesto 2027" : "korochat");
  item->setToolTip(covered ? "x-office-spreadsheet" : "korochat", covered ? "Presupuesto 2027" : "korochat", n ? QString("%1 sin leer").arg(n) : bright ? "Te escribió alguien especial" : QString());
  if (bright && !step.isActive()) {
    if (sweep.isEmpty()) {
      const QPixmap p = QIcon::fromTheme("korochat", qApp->windowIcon()).pixmap(QSize(SIDE, SIDE), 1.0).scaled(SIDE, SIDE, Qt::KeepAspectRatio, Qt::SmoothTransformation);
      glow = lit(p, -1); for (int i = 0; i < FRAMES; i++) sweep << lit(p, i / double(FRAMES - 1));
    }
    at = rounds = 0; item->setStatus(KStatusNotifierItem::NeedsAttention); frame(); // this status also brings it out of the hidden ones
  } else if (!bright) {
    step.stop(); item->setAttentionIconByPixmap(QIcon()); item->setIconByPixmap(QIcon());
    item->setIconByName(covered ? "x-office-spreadsheet" : "korochat"); item->setStatus(KStatusNotifierItem::Active);
  }
  // The number on the icon of the taskbar: every panel that knows Unity's launcher messages. KoroUITalgias' Dock asks the window instead (state() in main.cpp).
  QDBusMessage s = QDBusMessage::createSignal("/io/github/jose00735/korochat", "com.canonical.Unity.LauncherEntry", "Update");
  s << "application://korochat.desktop" << QVariantMap{{"count", qlonglong(n)}, {"count-visible", n > 0}, {"urgent", bright}};
  QDBusConnection::sessionBus().send(s);
#ifdef TESTING_DOOR
  std::cout << "PLASMA count=" << n << " shine=" << bright << std::endl;
#endif
}

/* A sweep of a second, and a rest. After a minute it only passes now and then: the icon stays lit anyway. */
void Plasma::frame() {
  const bool still = qApp->style()->styleHint(QStyle::SH_Widget_Animation_Duration) == 0, rest = still || at >= FRAMES;
  const QIcon &i = rest ? glow : sweep[at]; item->setIconByPixmap(i); item->setAttentionIconByPixmap(i);
  if (still) return step.stop();
  if (rest) { at = 0; step.start(++rounds < 17 ? 2600 : 30000); } else { at++; step.start(40); }
}

QString Plasma::file(const QString &tone) {
  static const QRegularExpression plain("^[\\w][\\w -]*$", QRegularExpression::UseUnicodePropertiesOption); const bool own = tone.startsWith("own:"); const QString n = own ? tone.mid(4) : tone;
  if (!plain.match(n).hasMatch()) return {};
  for (const QString &f : own ? QStringList{ownFolder() + "/" + n + ".oga", ownFolder() + "/" + n + ".wav"} : QStringList{qApp->applicationDirPath() + "/tones/" + n + ".wav", "/usr/share/korochat/tones/" + n + ".wav"}) if (QFileInfo::exists(f)) return f;
  return {};
}
QStringList Plasma::own() {
  QStringList l; for (const QFileInfo &f : QDir(ownFolder()).entryInfoList({"*.oga", "*.wav"}, QDir::Files, QDir::Name)) l << "own:" + f.completeBaseName();
  l.removeDuplicates(); return l;
}
void Plasma::play(const QString &tone, bool asked) {
  const QString f = file(tone); if (f.isEmpty()) return;
  if (asked) return sound(f);
  QDBusMessage m = QDBusMessage::createMethodCall("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.DBus.Properties", "Get"); m << "org.freedesktop.Notifications" << "Inhibited";
  auto *w = new QDBusPendingCallWatcher(QDBusConnection::sessionBus().asyncCall(m, 1000), this);
  connect(w, &QDBusPendingCallWatcher::finished, this, [this, w, f] { w->deleteLater(); const QDBusPendingReply<QDBusVariant> r = *w; if (r.isError() || !r.value().variant().toBool()) sound(f); });
}
void Plasma::sound(const QString &f) {
  if (!speaker) { if (ca_context_create(&speaker) != CA_SUCCESS) { speaker = nullptr; return; } ca_context_change_props(speaker, CA_PROP_APPLICATION_NAME, "korochat", CA_PROP_APPLICATION_ID, "korochat", CA_PROP_APPLICATION_ICON_NAME, "korochat", nullptr); }
  ca_context_cancel(speaker, 1); // the newest one, not several at once
  // As an event: its volume is the one of Plasma's notification sounds.
  [[maybe_unused]] const int r = ca_context_play(speaker, 1, CA_PROP_MEDIA_FILENAME, f.toUtf8().constData(), CA_PROP_MEDIA_ROLE, "event", CA_PROP_EVENT_DESCRIPTION, "Mensaje nuevo", CA_PROP_CANBERRA_CACHE_CONTROL, "never", nullptr);
#ifdef TESTING_DOOR
  std::cout << "TONE " << QFileInfo(f).completeBaseName().toStdString() << " " << r << std::endl;
#endif
}
void Plasma::add(const QString &from, std::function<void(const QString &)> done) {
  QString n = QFileInfo(from).completeBaseName(); n.replace(QRegularExpression("[^\\w -]", QRegularExpression::UseUnicodePropertiesOption), ""); n = n.left(40).trimmed(); while (n.startsWith('-')) n.remove(0, 1);
  if (n.isEmpty()) n = "tono";
  QDir().mkpath(ownFolder()); const QString to = ownFolder() + "/" + n, end = QFileInfo(from).suffix().toLower();
  auto *p = new QProcess(this); auto finish = [this, p, done, from, to, n, end](bool ok) {
    p->deleteLater();
    if (!ok) { QFile::remove(to + ".oga"); if (QStringList{"ogg", "oga", "wav"}.contains(end) && QFileInfo(from).size() < (5 << 20)) { const QString t = to + (end == "wav" ? ".wav" : ".oga"); QFile::remove(t); ok = QFile::copy(from, t); } }
    done(ok ? "own:" + n : QString());
  };
  connect(p, &QProcess::finished, this, [finish](int code, QProcess::ExitStatus s) { finish(s == QProcess::NormalExit && !code); });
  connect(p, &QProcess::errorOccurred, this, [finish](QProcess::ProcessError e) { if (e == QProcess::FailedToStart) finish(false); });
  p->start("ffmpeg", {"-nostdin", "-v", "error", "-y", "-i", "file:" + from, "-t", "12", "-vn", "-map_metadata", "-1", "-ac", "2", "-ar", "48000", "-c:a", "libvorbis", "-f", "ogg", to + ".oga"});
}

bool Plasma::autostart() { QFile f(startFile()); return f.open(QIODevice::ReadOnly) && !f.readAll().contains("Hidden=true"); }
void Plasma::autostart(bool on) {
  if (!on) { QFile::remove(startFile()); return; }
  QDir().mkpath(QFileInfo(startFile()).path()); QSaveFile f(startFile());
  if (f.open(QIODevice::WriteOnly)) { f.write("[Desktop Entry]\nType=Application\nName=korochat\nExec=korochat --tray\nIcon=korochat\nX-KDE-autostart-phase=2\n"); f.commit(); }
}
