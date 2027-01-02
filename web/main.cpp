// korochat's own window for WhatsApp Web. The page is WhatsApp's; over it goes the overlay, in a world of its own, joined to
// korochat's agent, which holds the lock. What WhatsApp may ask of the computer is decided here too, not only in the page.
#include <QApplication>
#include <QCloseEvent>
#include <QCryptographicHash>
#include <QContextMenuEvent>
#include <QDBusConnection>
#include <QDBusInterface>
#include <QDateTime>
#include <QDBusArgument>
#include <QDBusMessage>
#include <QDBusMetaType>
#include <QDBusPendingCallWatcher>
#include <QDBusPendingReply>
#include <QDesktopServices>
#include <QDir>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QMenu>
#include <QNetworkAccessManager>
#include <QNetworkProxy>
#include <QNetworkReply>
#include <QProcess>
#include <QPushButton>
#include <QRandomGenerator>
#include <QSaveFile>
#include <QSettings>
#include <QShortcut>
#include <QStandardPaths>
#include <QTcpSocket>
#include <QTimer>
#include <QVBoxLayout>
#include <QWebChannel>
#include <QWebEngineDownloadRequest>
#include <QWebEngineFullScreenRequest>
#include <QWebEngineLoadingInfo>
#include <QWebEngineNewWindowRequest>
#include <QWebEngineNotification>
#include <QWebEnginePage>
#include <QWebEnginePermission>
#include <QWebEngineProfile>
#include <QWebEngineScript>
#include <QWebEngineScriptCollection>
#include <QWebEngineSettings>
#include <QWebEngineView>
#include <QWindow>
#include <functional>
#include <csignal>
#include <unistd.h>
#include "plasma.h"
#ifdef TESTING_DOOR
#include <QSocketNotifier>
#include <iostream>
#endif

static const char *SERVICE = "io.github.jose00735.korochat";
// Beyond this, and unused for a while, the page is loaded again: WhatsApp Web keeps growing with the days.
// Not again soon: an account with many chats may need that much.
static qint64 MUCH = 900, UNUSED = 5 * 60, APART = 3 * 3600;

static QString folder() { return QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation) + "/korochat"; }
static QUrl home() {
#ifdef TESTING_DOOR
  if (qEnvironmentVariableIsSet("KOROCHAT_PAGE")) return QUrl(qEnvironmentVariable("KOROCHAT_PAGE"));
#endif
  return QUrl("https://web.whatsapp.com/");
}
static bool own(const QUrl &u) { return u.scheme() == home().scheme() && u.host() == home().host() && u.port() == home().port(); }
static quint16 port() { const int p = qEnvironmentVariableIntValue("KOROCHAT_LOCAL_PORT"); return p > 0 && p < 65536 ? p : 47322; }

/* The memory of this program and its children, in MiB, each shared page counted once. */
static qint64 memory() {
  QHash<qint64, QList<qint64>> children;
  for (const QString &d : QDir("/proc").entryList(QDir::Dirs)) {
    bool number; const qint64 p = d.toLongLong(&number); if (!number) continue;
    QFile f("/proc/" + d + "/stat"); if (!f.open(QIODevice::ReadOnly)) continue;
    const QByteArray s = f.readAll(); children[s.mid(s.lastIndexOf(')') + 2).split(' ').value(1).toLongLong()] << p;
  }
  qint64 all = 0; QList<qint64> next{getpid()};
  while (!next.isEmpty()) {
    const qint64 p = next.takeFirst(); next += children.value(p);
    QFile f(QString("/proc/%1/smaps_rollup").arg(p)); if (!f.open(QIODevice::ReadOnly)) continue;
    for (const QByteArray &l : f.readAll().split('\n')) if (l.startsWith("Pss:")) all += l.mid(4).simplified().split(' ').value(0).toLongLong();
  }
  return all / 1024;
}

/* A picture as the notifications of the desktop want it. */
struct Picture { int w = 0, h = 0, line = 0; bool alpha = true; int bits = 8, channels = 4; QByteArray data; };
Q_DECLARE_METATYPE(Picture)
static QDBusArgument &operator<<(QDBusArgument &a, const Picture &p) { a.beginStructure(); a << p.w << p.h << p.line << p.alpha << p.bits << p.channels << p.data; a.endStructure(); return a; }
static const QDBusArgument &operator>>(const QDBusArgument &a, Picture &p) { a.beginStructure(); a >> p.w >> p.h >> p.line >> p.alpha >> p.bits >> p.channels >> p.data; a.endStructure(); return a; }

/* What the overlay may ask. Only its own world has this. */
class Door : public QObject {
  Q_OBJECT
public:
  QJsonObject settings;
  bool locked = true;
  explicit Door(QObject *p) : QObject(p) {
    net.setProxy(QNetworkProxy::NoProxy);
    QFile f(file()); if (f.open(QIODevice::ReadOnly)) settings = QJsonDocument::fromJson(f.readAll()).object();
  }
  /* Whether the owner closed this. What is not known is closed. */
  bool closed(const char *what) const { return settings.value(what).toBool(true); }
  bool on(const char *what, bool usual) const { return settings.value(what).toBool(usual); }
  /* A chat's fingerprint, as the overlay makes it: names are not kept. */
  QString mark(const QString &name) const { return QCryptographicHash::hash((settings.value("salt").toString() + "\n" + name).toUtf8(), QCryptographicHash::Sha256).first(12).toHex(); }
  Q_INVOKABLE void ask(int id, const QString &what, const QString &q) {
    if (what == "settings") return emit answered(id, text(settings));
    if (what == "save") {
      settings = QJsonDocument::fromJson(q.toUtf8()).object();
      QSaveFile f(file()); const bool ok = f.open(QIODevice::WriteOnly) && f.setPermissions(QFile::ReadOwner | QFile::WriteOwner) && f.write(QJsonDocument(settings).toJson()) > 0 && f.commit();
      emit told("saved", {});
      return emit answered(id, ok ? "{}" : R"({"error":"disk"})");
    }
    if (what == "plasma" || what == "tone-add") return emit wanted(id, what);
    static const QStringList known{"status", "ask", "wait", "cancel", "watch", "pin"};
    if (!known.contains(what)) return emit answered(id, R"({"error":"unknown"})");
    send(id, what, q, 40);
  }
  Q_INVOKABLE void tell(const QString &what, const QString &v) {
    if (what == "locked") locked = v == "1";
    emit told(what, v);
  }
signals:
  void answered(int id, const QString &answer);
  void told(const QString &what, const QString &value);
  void asked(const QString &what); // from the tray, for the overlay
  void wanted(int id, const QString &what);
private:
  QNetworkAccessManager net;
  bool started = false;
  static QString file() { return folder() + "/web.json"; }
  static QString text(const QJsonObject &o) { return QJsonDocument(o).toJson(QJsonDocument::Compact); }
  void send(int id, const QString &what, const QString &q, int tries) {
    if (!started) { started = true; start(); }
    QFile f(folder() + "/lock.json"); QString key = "none";
    if (f.open(QIODevice::ReadOnly)) key = QJsonDocument::fromJson(f.readAll()).object().value("overlay").toString("none");
    QNetworkRequest r(QUrl(QString("http://127.0.0.1:%1/%2").arg(port()).arg(what)));
    r.setRawHeader("X-Korochat", key.toLatin1()); r.setHeader(QNetworkRequest::ContentTypeHeader, "application/json"); r.setTransferTimeout(40000);
    QNetworkReply *a = net.post(r, q.toUtf8());
    connect(a, &QNetworkReply::finished, this, [=, this] {
      a->deleteLater(); const QByteArray b = a->readAll();
      // It may be just starting.
      if (a->error() == QNetworkReply::ConnectionRefusedError && tries > 0) { QTimer::singleShot(100, this, [=, this] { send(id, what, q, tries - 1); }); if (tries == 20) started = false; return; }
      emit answered(id, QJsonDocument::fromJson(b).isObject() ? QString::fromUtf8(b) : QString(R"({"error":"none"})"));
    });
  }
  /* The agent of this version: one left from before an upgrade is closed first (its file is gone). */
  static void start() {
    QString p = QCoreApplication::applicationDirPath() + "/korochat-agent"; if (!QFileInfo::exists(p)) p = "/usr/lib/korochat/korochat-agent";
    for (const QString &d : QDir("/proc").entryList(QDir::Dirs)) {
      bool number; const int pid = d.toInt(&number); if (!number) continue;
      const QByteArray old = (p + " (deleted)").toUtf8(); char to[4096]; const QByteArray link = "/proc/" + d.toLatin1() + "/exe";
      auto is = [&] { const ssize_t n = readlink(link.constData(), to, sizeof to); return n == old.size() && !memcmp(to, old.constData(), n); };
      if (is()) { kill(pid, SIGTERM); for (int i = 0; i < 50 && is(); i++) usleep(20000); }
    }
    QTcpSocket s; s.setProxy(QNetworkProxy::NoProxy); s.connectToHost("127.0.0.1", port());
    if (!s.waitForConnected(500)) QProcess::startDetached(p, {});
  }
};

class Page : public QWebEnginePage {
public:
  using QWebEnginePage::QWebEnginePage;
protected:
  /* This window shows WhatsApp and nothing else. Other addresses go to the browser. */
  bool acceptNavigationRequest(const QUrl &u, NavigationType t, bool main) override {
    if (!main || own(u)) return true;
    if (t == NavigationTypeLinkClicked) outside(u);
    return false;
  }
#ifndef TESTING_DOOR
  void javaScriptConsoleMessage(JavaScriptConsoleMessageLevel, const QString &, int, const QString &) override {}
#endif
public:
  static void outside(const QUrl &u) { if (u.scheme() == "https" || u.scheme() == "http" || u.scheme() == "mailto") QDesktopServices::openUrl(u); }
};

class View : public QWebEngineView {
public:
  using QWebEngineView::QWebEngineView;
protected:
  /* Not the browser's whole menu: without the page's source or its inspector. */
  void contextMenuEvent(QContextMenuEvent *e) override {
    QMenu m(this); const QList<QWebEnginePage::WebAction> some{QWebEnginePage::Undo, QWebEnginePage::Redo, QWebEnginePage::Cut, QWebEnginePage::Copy, QWebEnginePage::Paste, QWebEnginePage::PasteAndMatchStyle, QWebEnginePage::SelectAll, QWebEnginePage::CopyImageToClipboard, QWebEnginePage::DownloadImageToDisk};
    std::unique_ptr<QMenu> all(createStandardContextMenu());
    for (auto a : some) if (QAction *x = pageAction(a); all->actions().contains(x) && x->isEnabled()) m.addAction(x);
    if (!m.isEmpty()) m.exec(e->globalPos());
  }
};

class Window : public QWidget {
  Q_OBJECT
  Q_CLASSINFO("D-Bus Interface", "io.github.jose00735.korochat")
  Q_PROPERTY(QString State READ state SCRIPTABLE true) // for the widget
public:
  Door *door = new Door(this);
  View *view = new View(this);
  Page *page;
  QWebEngineProfile *profile;
  QWidget *curtain = new QWidget(this);
  QLabel *word = new QLabel(curtain);
  QPushButton *again = new QPushButton("Reintentar", curtain);
  QTimer retry, care;
  qint64 used = QDateTime::currentSecsSinceEpoch();
  qint64 lightened = 0;
  bool covered = false, decoy = false, leaving = false;
  Plasma *plasma = new Plasma(this);

  Window() {
    setWindowTitle("WhatsApp"); setMinimumSize(520, 420);
    QDir().mkpath(folder()); QFile::setPermissions(folder(), QFile::ReadOwner | QFile::WriteOwner | QFile::ExeOwner);
    profile = new QWebEngineProfile("korochat", this);
    profile->setPersistentStoragePath(folder() + "/web"); profile->setCachePath(QStandardPaths::writableLocation(QStandardPaths::GenericCacheLocation) + "/korochat/web");
    profile->setHttpCacheMaximumSize(80 << 20);
    profile->setPersistentPermissionsPolicy(QWebEngineProfile::PersistentPermissionsPolicy::AskEveryTime); // so that closing something later also counts
    // It is Chromium. With Qt's name added, WhatsApp takes it for an unknown browser.
    profile->setHttpUserAgent(profile->httpUserAgent().remove(QRegularExpression("QtWebEngine/\\S+ ")));
    profile->setNotificationPresenter([this](std::unique_ptr<QWebEngineNotification> n) { notify(std::move(n)); });
    page = new Page(profile, this);
    auto *s = page->settings();
    s->setAttribute(QWebEngineSettings::FullScreenSupportEnabled, true);
    s->setAttribute(QWebEngineSettings::JavascriptCanAccessClipboard, true);
    s->setAttribute(QWebEngineSettings::WebRTCPublicInterfacesOnly, true);
    s->setAttribute(QWebEngineSettings::PluginsEnabled, false);
    s->setAttribute(QWebEngineSettings::PdfViewerEnabled, false);
    s->setAttribute(QWebEngineSettings::DnsPrefetchEnabled, false);
    s->setAttribute(QWebEngineSettings::ScrollAnimatorEnabled, true);
    s->setAttribute(QWebEngineSettings::PlaybackRequiresUserGesture, false);

    auto *channel = new QWebChannel(this); channel->registerObject("korochat", door);
    page->setWebChannel(channel, QWebEngineScript::ApplicationWorld);
    dress();
    view->setPage(page);

    auto *box = new QVBoxLayout(curtain); box->addStretch(); box->addWidget(word, 0, Qt::AlignCenter); box->addWidget(again, 0, Qt::AlignCenter); box->addStretch();
    curtain->setAutoFillBackground(true); hold("Abriendo WhatsApp…");

    // Shown only when the overlay says that it is there: if it ever fails, the chats stay behind this.
    connect(page, &QWebEnginePage::loadingChanged, this, [this](const QWebEngineLoadingInfo &i) {
      if (i.status() == QWebEngineLoadingInfo::LoadStartedStatus) hold("Abriendo WhatsApp…");
      // Refused or given up: the page from before is still there, with its overlay or without it.
      else if (i.status() == QWebEngineLoadingInfo::LoadStoppedStatus || (i.status() == QWebEngineLoadingInfo::LoadFailedStatus && !own(i.url())))
        page->runJavaScript("globalThis.korochatReady === true", QWebEngineScript::ApplicationWorld, [this](const QVariant &v) { if (v.toBool()) { curtain->hide(); dress(); } else failed(); });
      else if (i.status() == QWebEngineLoadingInfo::LoadFailedStatus) failed();
      // It came without its layer: once more, and if it happens again it stays covered, with the button.
      else QTimer::singleShot(2000, this, [this] {
        if (curtain->isHidden()) { healed = false; return; }
        page->runJavaScript("globalThis.korochatReady === true", QWebEngineScript::ApplicationWorld, [this](const QVariant &v) { if (v.toBool() || curtain->isHidden() || page->isLoading()) return; if (healed) return failed(); healed = true; load(); });
      });
    });
    connect(page, &QWebEnginePage::renderProcessTerminated, this, [this](auto how, int) { if (how == QWebEnginePage::NormalTerminationStatus) return; hold("WhatsApp se cerró solo. Lo abro de nuevo…"); retry.start(1500); });
    connect(door, &Door::told, this, &Window::told);
    connect(door, &Door::wanted, this, &Window::wanted);
    connect(plasma, &Plasma::clicked, this, [this] { if (isVisible() && !isMinimized() && isActiveWindow()) QWidget::close(); else show_again({}); });
    connect(plasma, &Plasma::lock, this, [this] { emit door->asked("lock"); });
    connect(plasma, &Plasma::help, this, [this] { show_again({}); emit door->asked("help"); });
    connect(plasma, &Plasma::quit, this, &Window::leave);
    calm.setSingleShot(true); calm.setInterval(30000); connect(&calm, &QTimer::timeout, this, [this] { shining.clear(); recent.clear(); plasma->shine(false); tellState(); });
    plasma->badge(door->on("badge", false));
    connect(again, &QPushButton::clicked, this, &Window::load); retry.setSingleShot(true); connect(&retry, &QTimer::timeout, this, &Window::load);
    connect(page, &QWebEnginePage::titleChanged, this, [this](const QString &t) { Q_UNUSED(t); face(); });
    connect(page, &QWebEnginePage::newWindowRequested, this, [](QWebEngineNewWindowRequest &r) { if (r.isUserInitiated()) Page::outside(r.requestedUrl()); });
    connect(page, &QWebEnginePage::permissionRequested, this, &Window::permission);
    connect(page, &QWebEnginePage::fullScreenRequested, this, [this](QWebEngineFullScreenRequest r) { r.accept(); r.toggleOn() ? showFullScreen() : showNormal(); });
    connect(page, &QWebEnginePage::windowCloseRequested, this, &QWidget::close);
    connect(profile, &QWebEngineProfile::downloadRequested, this, &Window::download);

    QSettings k(folder() + "/window.ini", QSettings::IniFormat);
    if (!restoreGeometry(k.value("place").toByteArray())) resize(1180, 780);
    view->setZoomFactor(k.value("zoom", 1.0).toDouble());
    auto key = [this](const QKeySequence &q, std::function<void()> f) { connect(new QShortcut(q, this), &QShortcut::activated, this, f); };
    auto zoom = [this](double z) { view->setZoomFactor(std::clamp(z, .5, 2.5)); };
    key(QKeySequence("Ctrl++"), [=, this] { zoom(view->zoomFactor() + .1); }); key(QKeySequence("Ctrl+="), [=, this] { zoom(view->zoomFactor() + .1); });
    key(QKeySequence("Ctrl+-"), [=, this] { zoom(view->zoomFactor() - .1); }); key(QKeySequence("Ctrl+0"), [=] { zoom(1); });
    key(QKeySequence("F5"), [this] { load(); }); key(QKeySequence("Ctrl+Q"), [this] { leave(); });

    connect(&care, &QTimer::timeout, this, &Window::lighten); care.start(60000);
    load();
  }
  ~Window() override { delete view; delete page; } // before their profile
  /* Neither a call nor what is being looked at is ever interrupted. */
  bool busy() const { return isActiveWindow() || page->recentlyAudible() || QDateTime::currentSecsSinceEpoch() - used < UNUSED || moving > 0; }
  void lighten() {
    if (isActiveWindow()) used = QDateTime::currentSecsSinceEpoch();
    const qint64 now = QDateTime::currentSecsSinceEpoch();
    if (!busy() && curtain->isHidden() && now - lightened > APART && memory() > MUCH) { lightened = now; load(); }
  }
  void leave() { leaving = true; if (!QWidget::close() || !isVisible()) qApp->quit(); }
  void load() { retry.stop(); dress(); used = QDateTime::currentSecsSinceEpoch(); page->load(home()); }

  /* What the widget may show now, by the same rules as the notices. */
  QString state() const {
    QJsonArray l; const bool quiet = door->closed("notify") || (door->locked && !door->on("who", false));
    if (!covered) for (const Wrote &r : recent) {
      const bool no = quiet || r.secret;
      l << QJsonObject{{"key", r.mark}, {"name", no ? "Mensaje nuevo" : r.name}, {"text", no || door->locked ? "" : r.text}, {"when", r.when.toString("HH:mm")}, {"star", r.star && !no}};
    }
    return QJsonDocument(QJsonObject{{"unread", covered || decoy || !door->on("badge", false) ? 0 : unread}, {"locked", door->locked}, {"covered", covered}, {"shine", !shining.isEmpty() && !covered}, {"recent", l}}).toJson(QJsonDocument::Compact);
  }
public slots:
  Q_SCRIPTABLE void lock_now() { emit door->asked("lock"); }
  Q_SCRIPTABLE void cover_now() { emit door->asked("cover"); }
  Q_SCRIPTABLE void open_chat(const QString &key) {
    show_again({}); auto s = shown.value(key); if (!s) s = shown.value(QString()); // a quiet one: the last that wrote
    if (s) { if (door->locked) waiting = s->n; else s->n->click(); }
  }
  /* Called by a second start of the program: there is only one window. */
  Q_SCRIPTABLE void show_again(const QString &token) {
    if (!token.isEmpty()) qputenv("XDG_ACTIVATION_TOKEN", token.toUtf8());
    if (isMinimized()) showNormal(); else show();
    raise(); activateWindow();
  }

protected:
  void resizeEvent(QResizeEvent *) override { view->setGeometry(rect()); curtain->setGeometry(rect()); }
  void closeEvent(QCloseEvent *e) override {
    QSettings k(folder() + "/window.ini", QSettings::IniFormat); k.setValue("place", saveGeometry()); k.setValue("zoom", view->zoomFactor());
    // Closed, it stays in the tray, or there would be no notices. Without a tray nobody could bring it back.
    if (!leaving && !qApp->isSavingSession() && door->on("tray", true) && Plasma::hasTray()) {
      e->ignore(); hide();
      if (!k.value("told").toBool()) { k.setValue("told", true); send("korochat sigue abierto", "Está en la bandeja, para avisarte. Con Ctrl+Q se cierra del todo.", 0, {}); }
      return;
    }
    e->accept(); qApp->quit();
  }

private:
  /* The scripts of the page and of the layer. QtWebEngine forgets them after an address is refused: they are put again then. */
  void dress() {
    const QString pass = QString::number(QRandomGenerator::system()->generate64(), 36) + QString::number(QRandomGenerator::system()->generate64(), 36);
    page->scripts().clear();
    script("page", read(":/korochat/page.js").replace("KOROCHAT-PASS", pass), QWebEngineScript::MainWorld, true);
    script("layer", read(":/qtwebchannel/qwebchannel.js") + "\n" + read(":/korochat/layer.js").replace("KOROCHAT-PASS", pass), QWebEngineScript::ApplicationWorld, false);
  }
  bool healed = false;
  int moving = 0; // downloads
  static QString read(const QString &f) { QFile x(f); return x.open(QIODevice::ReadOnly) ? QString::fromUtf8(x.readAll()) : QString(); }
  void script(const QString &name, const QString &code, quint32 world, bool frames) {
    if (code.trimmed().isEmpty()) qFatal("korochat: %s is missing", qPrintable(name));
    QWebEngineScript s; s.setName(name); s.setSourceCode(code); s.setWorldId(world); s.setInjectionPoint(QWebEngineScript::DocumentCreation); s.setRunsOnSubFrames(frames);
    page->scripts().insert(s);
  }
  void hold(const QString &why, bool button = false) { word->setText(why); again->setVisible(button); curtain->show(); curtain->raise(); }
  void failed() { hold("No hay conexión con WhatsApp.", true); retry.start(15000); }
  void told(const QString &what, const QString &v) {
    if (what == "ready") { curtain->hide(); page->runJavaScript("Notification.requestPermission()", QWebEngineScript::MainWorld); }
    else if (what == "locked") { if (v != "1" && waiting) { if (!decoy) waiting->click(); waiting.reset(); } }
    // With the duress PIN nothing may tell that there is something else.
    else if (what == "decoy") { decoy = v == "1"; if (decoy) { waiting.reset(); shining.clear(); recent.clear(); plasma->shine(false); clearNotices(); } badge(); }
    else if (what == "count") { const int n = v.toInt(); unread = n; badge(); if (n) calm.stop(); else if ((!shining.isEmpty() || !recent.isEmpty()) && !calm.isActive()) calm.start(); }
    else if (what == "here") { recent.removeIf([&](const Wrote &r) { return r.mark == v; }); if (shining.remove(v) && shining.isEmpty()) plasma->shine(false); }
    else if (what == "saved") { badge(); if (!door->on("shine", true)) { shining.clear(); plasma->shine(false); } }
    else if (what == "play") plasma->play(v, true);
    else if (what == "autostart") Plasma::autostart(v == "1");
    else if (what == "cover") { covered = v == "1"; if (covered) clearNotices(); plasma->cover(covered); face(); }
    else if (what == "mask") { mask = v; face(); }
    else if (what == "setup") QProcess::startDetached(QFileInfo::exists("/usr/bin/korochat-chats") ? "/usr/bin/korochat-chats" : "korochat-chats", {"--lock"});
    tellState();
  }
  bool allowed(QWebEnginePermission::PermissionType t) const {
    using P = QWebEnginePermission::PermissionType;
    switch (t) {
      case P::Notifications: return true; // what they say is decided in notify()
      case P::MediaAudioCapture: return !door->closed("mic");
      case P::MediaVideoCapture: return !door->closed("camera");
      case P::MediaAudioVideoCapture: return !door->closed("mic") && !door->closed("camera");
      case P::Geolocation: return !door->closed("location");
      case P::ClipboardReadWrite: return !door->closed("clip");
      default: return false; // the screen, and anything that Chromium invents later
    }
  }
  void permission(QWebEnginePermission p) { own(p.origin()) && allowed(p.permissionType()) ? p.grant() : p.deny(); }
  /* What the window calls itself: the cover first, then the skin that pretends, then WhatsApp. */
  QString mask;
  void face() {
    const QString t = page->title(); setWindowTitle(covered ? "Presupuesto 2027" : !mask.isEmpty() ? mask : own(page->url()) && t.contains("WhatsApp") ? t : "WhatsApp");
    setWindowIcon(QIcon::fromTheme(covered ? "x-office-spreadsheet" : !mask.isEmpty() ? "text-x-script" : "korochat"));
  }
  void badge() { plasma->badge(door->on("badge", false) && !decoy); plasma->count(unread); }
  void wanted(int id, const QString &what) {
    auto say = [this, id](const QString &made) { emit door->answered(id, QJsonDocument(QJsonObject{{"own", QJsonArray::fromStringList(Plasma::own())}, {"autostart", Plasma::autostart()}, {"made", made}}).toJson(QJsonDocument::Compact)); };
    if (what == "plasma") return say({});
    auto *d = new QFileDialog(this, "Elige un sonido corto", QStandardPaths::writableLocation(QStandardPaths::MusicLocation), "Sonidos (*.oga *.ogg *.wav *.mp3 *.m4a *.flac *.opus);;Todo (*)");
    d->setFileMode(QFileDialog::ExistingFile); d->setAttribute(Qt::WA_DeleteOnClose);
    connect(d, &QFileDialog::finished, this, [=, this](int ok) { if (ok && !d->selectedFiles().isEmpty()) plasma->add(d->selectedFiles().first(), [say](const QString &made) { say(made.isEmpty() ? "no" : made); }); else say({}); });
    d->open();
  }

  /* ---------- notices ---------- */
  struct Wrote { QString mark, name, text; QDateTime when; bool star = false, secret = false; };
  QList<Wrote> recent; // for the widget, the newest first; forgotten when read, and when korochat closes
  QString lastState;
  void tellState() {
    const QString s = state(); if (s == lastState) return;
    lastState = s; QDBusMessage m = QDBusMessage::createSignal("/", "org.freedesktop.DBus.Properties", "PropertiesChanged"); m << QString(SERVICE) << QVariantMap{{"State", s}} << QStringList(); QDBusConnection::sessionBus().send(m);
  }
  struct Shown { std::shared_ptr<QWebEngineNotification> n; uint id = 0; QString token; qint64 when = 0; };
  QHash<QString, std::shared_ptr<Shown>> shown; // one for each chat; those that say nothing share the one without a name
  std::shared_ptr<QWebEngineNotification> waiting; // pressed while locked: its chat opens after the lock does
  QSet<QString> shining; // special chats that wrote, by their fingerprint
  QTimer calm; // everything was read, perhaps on the phone: the shine goes, unless it is only WhatsApp starting
  int unread = 0;
  /* WhatsApp wraps some names in marks of writing direction. */
  static QString bare(QString s) { static const QRegularExpression marks("[\\x{200E}\\x{200F}\\x{202A}-\\x{202E}\\x{2066}-\\x{2069}]"); return s.remove(marks).trimmed(); }
  void notify(std::unique_ptr<QWebEngineNotification> got) {
    std::shared_ptr<QWebEngineNotification> n = std::move(got);
    const QString name = bare(n->title()), mark = door->mark(name); const QJsonArray sealed = door->settings.value("sealed").toArray();
    const bool secret = sealed.contains(mark) || sealed.contains(door->mark(n->title().trimmed()));
    if (secret && decoy) return; // that chat does not exist now
    const QJsonObject chat = door->settings.value("chats").toObject().value(mark).toObject(); const bool special = chat.value("star").toBool();
    const QString alias = chat.value("alias").toString(), as = !alias.isEmpty() ? alias : chat.value("noname").toBool() || door->on("noname", false) ? QString("korochat") : name;
    if (!covered && door->on("tones", true)) plasma->play(special ? chat.value("tone").toString("estrella") : door->settings.value("tone").toString("gota"));
    if (special && door->on("shine", true)) { shining << mark; calm.stop(); plasma->shine(true); }
    const bool quiet = covered || secret || door->closed("notify") || (door->locked && !door->on("who", false));
    recent.removeIf([&](const Wrote &r) { return r.mark == mark; }); recent.prepend({mark, as, n->message(), QDateTime::currentDateTime(), special, secret}); if (recent.size() > 8) recent.removeLast();
    tellState();
    const QString key = quiet ? QString() : mark; auto &s = shown[key]; const uint before = s ? s->id : 0;
    s = std::make_shared<Shown>(); s->n = n; s->id = before; s->when = QDateTime::currentMSecsSinceEpoch(); n->show();
    connect(n.get(), &QWebEngineNotification::closed, this, [this, key, raw = n.get()] { if (const auto i = shown.find(key); i != shown.end() && i.value()->n.get() == raw) { put_away(i.value()->id); shown.erase(i); } }, Qt::QueuedConnection);
    send(quiet ? "korochat" : as, quiet || door->locked ? QString("Mensaje nuevo") : n->message(), before, quiet || door->closed("photos") || door->on("nophoto", false) || chat.value("nophoto").toBool() || !mask.isEmpty() ? QImage() : n->icon(), special ? 12000 : 6000, s);
    while (shown.size() > 12) { auto old = shown.begin(); for (auto i = shown.begin(); i != shown.end(); ++i) if (i.value()->when < old.value()->when) old = i; shown.erase(old); }
  }
  static QDBusMessage call(const char *what) { return QDBusMessage::createMethodCall("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", what); }
  void send(const QString &title, const QString &text, uint instead, const QImage &face, int ms = 8000, std::shared_ptr<Shown> s = {}) {
    QVariantMap hints{{"desktop-entry", "korochat"}, {"category", "im.received"}, {"suppress-sound", true}};
    if (!face.isNull()) { const QImage i = face.scaled(96, 96, Qt::KeepAspectRatio, Qt::SmoothTransformation).convertToFormat(QImage::Format_RGBA8888); hints["image-data"] = QVariant::fromValue(Picture{i.width(), i.height(), int(i.bytesPerLine()), true, 8, 4, QByteArray(reinterpret_cast<const char *>(i.constBits()), i.sizeInBytes())}); }
    QDBusMessage m = call("Notify"); m << "korochat" << instead << "korochat" << title << text.toHtmlEscaped() << QStringList{"default", "Abrir"} << hints << ms;
#ifdef TESTING_DOOR
    std::cout << "NOTICE " << title.toStdString() << " / " << text.toStdString() << (face.isNull() ? "" : " / face") << std::endl;
#endif
    auto *w = new QDBusPendingCallWatcher(QDBusConnection::sessionBus().asyncCall(m), this);
    connect(w, &QDBusPendingCallWatcher::finished, this, [w, s] { w->deleteLater(); const QDBusPendingReply<uint> r = *w; if (s && !r.isError()) s->id = r.value(); });
  }
  /* A notice from before may still be on the screen, with its name. */
  void clearNotices() { for (const auto &s : std::as_const(shown)) put_away(s->id); shown.clear(); }
  static void put_away(uint id) { if (!id) return; QDBusMessage m = call("CloseNotification"); m << id; QDBusConnection::sessionBus().send(m); }
  std::shared_ptr<Shown> find(uint id) const { for (const auto &s : shown) if (id && s->id == id) return s; return {}; }
  void download(QWebEngineDownloadRequest *d) {
    if (door->locked) return d->cancel();
    const QString dir = QStandardPaths::writableLocation(QStandardPaths::DownloadLocation); QDir().mkpath(dir); d->setDownloadDirectory(dir); // Qt gives it a name that is free
    moving++; connect(d, &QWebEngineDownloadRequest::isFinishedChanged, this, [this] { moving--; }); d->accept();
  }
public slots:
  void pressed(uint id, const QString &) { const auto s = find(id); if (!s) return; show_again(s->token); s->token.clear(); if (door->locked) waiting = s->n; else s->n->click(); }
  void tokened(uint id, const QString &t) { if (const auto s = find(id)) s->token = t; }
};

#ifdef TESTING_DOOR
/* {"w":"page"|"layer","js":"…"}, {"grab":"file"}, {"memory":1}, {"idle":1}: an answer in a line for each. */
static void orders(Window *w) {
  auto *n = new QSocketNotifier(0, QSocketNotifier::Read, w);
  QObject::connect(n, &QSocketNotifier::activated, w, [w] {
    std::string l; if (!std::getline(std::cin, l)) return qApp->quit();
    const QJsonObject o = QJsonDocument::fromJson(QByteArray::fromStdString(l)).object();
    auto say = [](const QVariant &v) { std::cout << "= " << QJsonDocument(QJsonObject{{"v", QJsonValue::fromVariant(v)}}).toJson(QJsonDocument::Compact).toStdString() << std::endl; };
    if (o.contains("js")) w->page->runJavaScript(o["js"].toString(), o["w"] == "layer" ? QWebEngineScript::ApplicationWorld : QWebEngineScript::MainWorld, say);
    else if (o.contains("grab")) { w->grab().save(o["grab"].toString()); say(true); }
    else if (o.contains("memory")) say(memory());
    else if (o.contains("care")) { MUCH = o["care"].toInt(); UNUSED = 0; w->setAttribute(Qt::WA_ShowWithoutActivating); w->hide(); w->show(); w->lighten(); say(w->busy()); }
    else if (o.contains("load")) { w->load(); say(true); }
    else if (o.contains("curtain")) say(!w->curtain->isHidden());
    else if (o.contains("title")) say(w->windowTitle());
    else if (o.contains("close")) { w->close(); say(w->isVisible()); }
    else if (o.contains("press")) { w->pressed(o["press"].toInt(), "default"); say(w->isVisible()); }
    else if (o.contains("tone-add")) w->plasma->add(o["tone-add"].toString(), [say](const QString &made) { say(made); });
    else say(QVariant());
  });
}
#endif

int main(int argc, char **argv) {
#ifndef TESTING_DOOR
  // No way in for other programs through Chromium's own tools.
  for (const char *n : {"QTWEBENGINE_REMOTE_DEBUGGING", "QTWEBENGINE_DISABLE_SANDBOX"}) qunsetenv(n);
  const QByteArray more;
#else
  const QByteArray more = qgetenv("KOROCHAT_FLAGS");
#endif
  // Less memory: one process for the page, a ceiling for its scripts, and none of the services of a browser that are not used here.
  qputenv("QTWEBENGINE_CHROMIUM_FLAGS", "--renderer-process-limit=1 --disable-site-isolation-trials --js-flags=--max-old-space-size=768 --disable-extensions --disable-component-update --disable-background-networking --disable-features=BackForwardCache,Translate,MediaRouter,OptimizationHints,Prerender2,SpareRendererForSitePerProcess " + more);
  QApplication a(argc, argv);
  a.setApplicationName("korochat"); a.setApplicationDisplayName(""); a.setDesktopFileName("korochat"); a.setWindowIcon(QIcon::fromTheme("korochat")); a.setQuitOnLastWindowClosed(false);
  if (a.arguments().contains("--version")) { printf("korochat %s\n", KOROCHAT_VERSION); return 0; }
  auto bus = QDBusConnection::sessionBus();
  if (bus.isConnected() && !bus.registerService(SERVICE)) {
    QDBusInterface(SERVICE, "/", SERVICE, bus).call("show_again", qEnvironmentVariable("XDG_ACTIVATION_TOKEN"));
    return 0;
  }
  qDBusRegisterMetaType<Picture>();
  Window w;
  bus.registerObject("/", &w, QDBusConnection::ExportScriptableSlots | QDBusConnection::ExportScriptableProperties);
  bus.connect("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "ActionInvoked", &w, SLOT(pressed(uint, QString)));
  bus.connect("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "ActivationToken", &w, SLOT(tokened(uint, QString)));
  // At the start of the session the tray may come a little later than this.
  if (!a.arguments().contains("--tray")) w.show();
  else QTimer::singleShot(20000, &w, [&w] { if (!w.isVisible() && !Plasma::hasTray()) w.show(); });
#ifdef TESTING_DOOR
  orders(&w);
#endif
  return a.exec();
}
#include "main.moc"
