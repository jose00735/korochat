// korochat's own window for WhatsApp Web. The page is WhatsApp's; over it goes the overlay, in a world of its own, joined to
// korochat's agent, which holds the lock. What WhatsApp may ask of the computer is decided here too, not only in the page.
#include <QApplication>
#include <QCloseEvent>
#include <QContextMenuEvent>
#include <QDBusConnection>
#include <QDBusInterface>
#include <QDBusMessage>
#include <QDesktopServices>
#include <QDir>
#include <QFile>
#include <QFileInfo>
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
  Q_INVOKABLE void ask(int id, const QString &what, const QString &q) {
    if (what == "settings") return emit answered(id, text(settings));
    if (what == "save") {
      settings = QJsonDocument::fromJson(q.toUtf8()).object();
      QSaveFile f(file()); const bool ok = f.open(QIODevice::WriteOnly) && f.setPermissions(QFile::ReadOwner | QFile::WriteOwner) && f.write(QJsonDocument(settings).toJson()) > 0 && f.commit();
      return emit answered(id, ok ? "{}" : R"({"error":"disk"})");
    }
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
  bool covered = false;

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
    connect(again, &QPushButton::clicked, this, &Window::load); retry.setSingleShot(true); connect(&retry, &QTimer::timeout, this, &Window::load);
    connect(page, &QWebEnginePage::titleChanged, this, [this](const QString &t) { if (!covered) setWindowTitle(own(page->url()) && !t.isEmpty() && t.contains("WhatsApp") ? t : "WhatsApp"); });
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
    key(QKeySequence("F5"), [this] { load(); }); key(QKeySequence("Ctrl+Q"), [this] { QWidget::close(); });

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
  void load() { retry.stop(); dress(); used = QDateTime::currentSecsSinceEpoch(); page->load(home()); }

public slots:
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
    else if (what == "cover") { covered = v == "1"; setWindowTitle(covered ? "Presupuesto 2027" : "WhatsApp"); setWindowIcon(QIcon::fromTheme(covered ? "x-office-spreadsheet" : "korochat")); }
    else if (what == "setup") QProcess::startDetached(QFileInfo::exists("/usr/bin/korochat-chats") ? "/usr/bin/korochat-chats" : "korochat-chats", {"--lock"});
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
  void notify(std::unique_ptr<QWebEngineNotification> n) {
    const bool quiet = door->locked || covered || door->closed("notify");
    QDBusMessage m = QDBusMessage::createMethodCall("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify");
    m << "korochat" << last << "korochat" << (quiet ? "korochat" : n->title()) << (quiet ? QString("Mensaje nuevo") : n->message().toHtmlEscaped()) << QStringList{"default", "Abrir"} << QVariantMap{{"desktop-entry", "korochat"}} << 6000;
#ifdef TESTING_DOOR
    std::cout << "NOTICE " << m.arguments()[3].toString().toStdString() << " / " << m.arguments()[4].toString().toStdString() << std::endl;
#endif
    shown = std::move(n); shown->show();
    QDBusConnection::sessionBus().callWithCallback(m, this, SLOT(numbered(uint)));
  }
  uint last = 0; std::unique_ptr<QWebEngineNotification> shown;
  void download(QWebEngineDownloadRequest *d) {
    if (door->locked) return d->cancel();
    const QString dir = QStandardPaths::writableLocation(QStandardPaths::DownloadLocation); QDir().mkpath(dir); d->setDownloadDirectory(dir); // Qt gives it a name that is free
    moving++; connect(d, &QWebEngineDownloadRequest::isFinishedChanged, this, [this] { moving--; }); d->accept();
  }
private slots:
  void numbered(uint id) { last = id; }
public slots:
  void pressed(uint id, const QString &) { if (id != last || !last) return; show_again(token); token.clear(); if (shown && !door->locked) shown->click(); }
  void tokened(uint id, const QString &t) { if (id == last) token = t; }
private:
  QString token;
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
  a.setApplicationName("korochat"); a.setApplicationDisplayName(""); a.setDesktopFileName("korochat"); a.setWindowIcon(QIcon::fromTheme("korochat")); a.setQuitOnLastWindowClosed(true);
  if (a.arguments().contains("--version")) { printf("korochat %s\n", KOROCHAT_VERSION); return 0; }
  auto bus = QDBusConnection::sessionBus();
  if (bus.isConnected() && !bus.registerService(SERVICE)) {
    QDBusInterface(SERVICE, "/", SERVICE, bus).call("show_again", qEnvironmentVariable("XDG_ACTIVATION_TOKEN"));
    return 0;
  }
  Window w;
  bus.registerObject("/", &w, QDBusConnection::ExportScriptableSlots);
  bus.connect("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "ActionInvoked", &w, SLOT(pressed(uint, QString)));
  bus.connect("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "ActivationToken", &w, SLOT(tokened(uint, QString)));
  w.show();
#ifdef TESTING_DOOR
  orders(&w);
#endif
  return a.exec();
}
#include "main.moc"
