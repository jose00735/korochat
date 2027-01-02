// korochat on the desktop or in a panel: who wrote, as far as korochat's own privacy options let it be said.
// korochat decides what may be shown (state() in web/main.cpp). Nothing is kept here.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.components as PC
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasma5support as P5Support
import org.kde.plasma.plasmoid
import org.kde.plasma.workspace.dbus as DBus
import org.kde.taskmanager as TaskManager

PlasmoidItem {
    id: root
    readonly property string service: "io.github.jose00735.korochat"
    DBus.Properties { id: link; busType: DBus.BusType.Session; service: root.service; path: "/"; iface: root.service }
    DBus.DBusServiceWatcher { id: watcher; busType: DBus.BusType.Session; watchedService: root.service }
    readonly property bool running: watcher.registered
    onRunningChanged: if (running) again.restart()
    Timer { id: again; interval: 400; onTriggered: link.updateAll() } // its name comes a little before its state
    // Values arrive wrapped: make a plain one
    readonly property var now: { const v = link.properties["State"]; try { return running && v !== undefined && v !== null ? JSON.parse("" + v) : {}; } catch (e) { return {}; } }
    readonly property var recent: now.recent || []
    readonly property bool covered: now.covered === true
    readonly property string face: covered ? "x-office-spreadsheet" : "korochat"

    function call(member, args) { DBus.SessionBus.asyncCall({ service: root.service, path: "/", iface: root.service, member: member, arguments: args || [] }); }
    // A window may not come to the front by itself; Plasma's own list of windows may bring it
    function open(key) { if (!running) { shell.connectSource("kstart --application korochat"); return; }
        if (key) call("open_chat", [key]); else call("show_again", [""]); front.tries = 12; front.start(); }
    // Not by D-Bus activation: then just asking how it is would open it
    P5Support.DataSource { id: shell; engine: "executable"; onNewData: source => disconnectSource(source) }
    TaskManager.TasksModel { id: windows; groupMode: TaskManager.TasksModel.GroupDisabled }
    Timer {
        id: front
        property int tries: 0
        interval: 150; repeat: true
        onTriggered: {
            for (let i = 0; i < windows.count; ++i) {
                const at = windows.makeModelIndex(i);
                if (windows.data(at, TaskManager.AbstractTasksModel.IsWindow) && /^korochat(\.desktop)?$/.test("" + windows.data(at, TaskManager.AbstractTasksModel.AppId))) { if (!windows.data(at, TaskManager.AbstractTasksModel.IsActive)) windows.requestActivate(at); stop(); return; }
            }
            if (--tries <= 0) stop();
        }
    }

    Plasmoid.icon: face
    Plasmoid.status: now.shine || now.unread > 0 ? PlasmaCore.Types.ActiveStatus : PlasmaCore.Types.PassiveStatus
    toolTipMainText: covered ? "Presupuesto 2027" : "korochat"
    toolTipSubText: !running ? "Cerrado" : now.unread > 0 ? now.unread + " sin leer" : ""
    switchWidth: Kirigami.Units.gridUnit * 10
    switchHeight: Kirigami.Units.gridUnit * 7

    compactRepresentation: MouseArea {
        onClicked: root.expanded = !root.expanded
        Shiny { anchors.centerIn: parent; width: Math.min(parent.width, parent.height); height: width; source: root.face; count: root.now.unread || 0; shiny: root.now.shine === true }
    }
    fullRepresentation: ColumnLayout {
        Layout.minimumWidth: Kirigami.Units.gridUnit * 13
        Layout.minimumHeight: Kirigami.Units.gridUnit * 9
        Layout.preferredWidth: Kirigami.Units.gridUnit * 17
        Layout.preferredHeight: Kirigami.Units.gridUnit * 14
        spacing: Kirigami.Units.smallSpacing
        RowLayout {
            Layout.fillWidth: true
            Layout.margins: Kirigami.Units.smallSpacing
            spacing: Kirigami.Units.largeSpacing
            Shiny { Layout.preferredWidth: Kirigami.Units.iconSizes.large; Layout.preferredHeight: width; source: root.face; count: root.now.unread || 0; shiny: root.now.shine === true; TapHandler { onTapped: root.open("") } }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                Kirigami.Heading { Layout.fillWidth: true; level: 3; elide: Text.ElideRight; text: root.covered ? "Presupuesto 2027" : "korochat" }
                PC.Label { Layout.fillWidth: true; elide: Text.ElideRight; opacity: 0.75; font: Kirigami.Theme.smallFont
                    text: !root.running ? "Cerrado: no llegan avisos" : root.covered ? "Sin cambios" : root.now.shine ? "Te escribió alguien especial" : root.now.locked ? "Bloqueado" : "Abierto" }
            }
        }
        ListView {
            id: list
            Layout.fillWidth: true; Layout.fillHeight: true
            clip: true
            model: root.recent
            delegate: PC.ItemDelegate {
                id: one
                required property var modelData
                width: list.width
                onClicked: root.open(modelData.key)
                contentItem: RowLayout {
                    spacing: Kirigami.Units.smallSpacing
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        PC.Label { Layout.fillWidth: true; elide: Text.ElideRight; textFormat: Text.PlainText; font.bold: true; text: (one.modelData.star ? "★ " : "") + one.modelData.name }
                        PC.Label { Layout.fillWidth: true; elide: Text.ElideRight; textFormat: Text.PlainText; maximumLineCount: 1; visible: text !== ""; opacity: 0.8; text: one.modelData.text }
                    }
                    PC.Label { opacity: 0.7; font: Kirigami.Theme.smallFont; text: one.modelData.when }
                }
            }
            PC.Label { anchors.centerIn: parent; visible: list.count === 0; opacity: 0.6; text: root.covered ? "" : "Nada nuevo" }
        }
        RowLayout {
            Layout.fillWidth: true
            PC.Button { Layout.fillWidth: true; icon.name: "window"; text: "Abrir"; onClicked: root.open("") }
            PC.Button { visible: root.running; icon.name: "object-locked"; display: PC.AbstractButton.IconOnly; text: "Bloquear"; enabled: root.now.locked !== true; onClicked: root.call("lock_now"); PC.ToolTip.text: text; PC.ToolTip.visible: hovered }
            PC.Button { visible: root.running; icon.name: "x-office-spreadsheet"; display: PC.AbstractButton.IconOnly; text: "Tapadera"; onClicked: root.call("cover_now"); PC.ToolTip.text: text; PC.ToolTip.visible: hovered }
        }
    }
}
