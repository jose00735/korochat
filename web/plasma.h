// korochat in Plasma: the symbol in the tray, the number and the shine on the icons, the tones.
#pragma once
#include <QIcon>
#include <QObject>
#include <QStringList>
#include <QTimer>
class KStatusNotifierItem;
struct ca_context;

class Plasma : public QObject {
  Q_OBJECT
public:
  explicit Plasma(QObject *parent);
  ~Plasma() override;
  static bool hasTray();
  void count(int n) { unread = n; refresh(); }
  void badge(bool on) { numbered = on; refresh(); }
  void shine(bool on) { shining = on; refresh(); }
  void cover(bool on) { covered = on; refresh(); }
  /* Plays one of korochat's tones, or "own:file", unless Plasma is in Do Not Disturb. asked: to hear how it is, always. */
  void play(const QString &tone, bool asked = false);
  static QStringList own();
  /* Keeps a copy of a sound that the user chose. What happened: its name as a tone, or empty. */
  void add(const QString &file, std::function<void(const QString &)> done);
  static bool autostart();
  static void autostart(bool on);
signals:
  void clicked();
  void lock();
  void help();
  void quit();
private:
  void refresh(bool force = false);
  void frame();
  void sound(const QString &file);
  static QString file(const QString &tone);
  KStatusNotifierItem *item;
  ca_context *speaker = nullptr;
  QTimer step;
  QList<QIcon> sweep;
  QIcon glow;
  int unread = 0, at = 0, rounds = 0;
  bool numbered = false, shining = false, covered = false;
  QString said;
};
