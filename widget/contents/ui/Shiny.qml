// korochat's icon, with its number and the light that passes over it when a special chat wrote.
import QtQuick
import QtQuick.Effects
import org.kde.kirigami as Kirigami

Item {
    id: me
    property string source: "korochat"
    property int count: 0
    property bool shiny: false
    Kirigami.Icon { id: icon; anchors.fill: parent; source: me.source; layer.enabled: me.shiny }
    Loader {
        anchors.fill: parent
        active: me.shiny
        sourceComponent: Item {
            Item {
                id: light
                anchors.fill: parent
                layer.enabled: true
                    // As its own effect: a hidden source was not painted again while it moved
                    layer.effect: MultiEffect { autoPaddingEnabled: false; maskEnabled: true; maskSource: icon; maskThresholdMin: 0.4; maskSpreadAtMin: 1 }
                Rectangle { anchors.fill: parent; color: "#2affd66e" }
                Rectangle {
                    id: band
                    width: parent.width * 0.5; height: parent.height * 2; y: -parent.height / 2; rotation: 20
                    gradient: Gradient { orientation: Gradient.Horizontal; GradientStop { position: 0; color: "#00fffbe6" } GradientStop { position: 0.5; color: "#e6fffbe6" } GradientStop { position: 1; color: "#00fffbe6" } }
                    property real way: 0             // not in pixels: an animation keeps the size from when it began
                        x: light.width * (way * 2 - 0.75)
                        SequentialAnimation on way {
                        running: me.visible && Kirigami.Units.longDuration > 0; loops: Animation.Infinite
                        NumberAnimation { from: 0; to: 1; duration: 1400 }
                        PauseAnimation { duration: 2000 }
                    }
                }
            }
        }
    }
    Rectangle {
        visible: me.count > 0
        anchors { right: parent.right; top: parent.top; margins: -height * 0.15 }
        height: Math.max(14, me.height * 0.36); width: Math.max(height, number.implicitWidth + height * 0.6); radius: height / 2
        color: "#d32f2f"; border { width: 1; color: "#ffffff" }
        Text { id: number; anchors.centerIn: parent; text: me.count > 99 ? "99+" : me.count; color: "white"; font { pixelSize: parent.height * 0.68; bold: true } }
    }
}
