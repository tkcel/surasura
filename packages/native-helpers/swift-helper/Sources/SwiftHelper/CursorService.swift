import AppKit
import Foundation

/// マウスカーソルの形を変える。
///
/// スーパーモードのカードは、使っているアプリからフォーカスを奪わないウィンドウに出している。
/// macOS は前面のアプリ以外にカーソルの形を変えさせないので、カード側（Electron）の指定は効かない。
/// ここでは、前面でないプロセスからもカーソルを変えられるようにする非公開の設定
/// （SetsCursorInBackground）を使う。Apple が公開していない機能なので、使えない環境では何もしない。
enum CursorService {
    private static var prepared = false
    private static var available = false

    private static func prepare() {
        if prepared { return }
        prepared = true
        _ = NSApplication.shared

        typealias ConnectionFunction = @convention(c) () -> Int32
        typealias SetPropertyFunction = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32
        let anyImage = UnsafeMutableRawPointer(bitPattern: -2)  // RTLD_DEFAULT
        guard let connectionSymbol = dlsym(anyImage, "_CGSDefaultConnection"),
              let setPropertySymbol = dlsym(anyImage, "CGSSetConnectionProperty")
        else {
            FileHandle.standardError.write("[CursorService] Background cursor is not available on this system.\n".data(using: .utf8)!)
            return
        }
        let connection = unsafeBitCast(connectionSymbol, to: ConnectionFunction.self)()
        let status = unsafeBitCast(setPropertySymbol, to: SetPropertyFunction.self)(
            connection, connection, "SetsCursorInBackground" as CFString, kCFBooleanTrue)
        available = status == 0
        FileHandle.standardError.write("[CursorService] SetsCursorInBackground status: \(status)\n".data(using: .utf8)!)
    }

    /// 斜めの大きさ変更カーソルは公開されていないので、あれば使い、なければ上下の矢印にする
    private static func diagonal(_ selector: String) -> NSCursor {
        let sel = NSSelectorFromString(selector)
        if NSCursor.responds(to: sel), let cursor = NSCursor.perform(sel)?.takeUnretainedValue() as? NSCursor {
            return cursor
        }
        return NSCursor.resizeUpDown
    }

    private static func cursor(named name: String) -> NSCursor {
        switch name {
        case "pointer": return NSCursor.pointingHand
        case "grab": return NSCursor.openHand
        case "grabbing": return NSCursor.closedHand
        case "ns-resize": return NSCursor.resizeUpDown
        case "ew-resize": return NSCursor.resizeLeftRight
        case "nwse-resize": return diagonal("_windowResizeNorthWestSouthEastCursor")
        case "nesw-resize": return diagonal("_windowResizeNorthEastSouthWestCursor")
        default: return NSCursor.arrow
        }
    }

    static func set(_ name: String) {
        DispatchQueue.main.async {
            prepare()
            guard available else { return }
            cursor(named: name).set()
        }
    }
}
