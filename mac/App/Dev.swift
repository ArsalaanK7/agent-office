// Only in builds made by mac/dev.sh: made-up agents from a file, and a picture of the window for checking.
#if DEV
import AppKit

@MainActor enum Dev {
    // AGENT_OFFICE_STATE: a state as JSON, shown without any engine. AGENT_OFFICE_DO: "chat:<id>", "open:<id>", "dev:git", "sheet:settings/look", "tab:usage", "theme:neon",
    // "world:tower", "big:break", separated by spaces. AGENT_OFFICE_SHOT: where to save a picture of the window, after which the app quits. AGENT_OFFICE_SIZE: 1360x880.
    static func start(_ app: App) -> Bool {
        let env = ProcessInfo.processInfo.environment, store = app.store
        if let size = env["AGENT_OFFICE_SIZE"]?.split(separator: "x").compactMap({ Double($0) }), size.count == 2 { app.window.setContentSize(NSSize(width: size[0], height: size[1])) }
        DispatchQueue.main.asyncAfter(deadline: .now() + (env["AGENT_OFFICE_STATE"] == nil ? 9 : 0.4)) {
            for order in (env["AGENT_OFFICE_DO"] ?? "").split(separator: " ") {
                let p = order.split(separator: ":", maxSplits: 1).map(String.init), v = p.count > 1 ? p[1] : ""
                switch p[0] {
                case "chat": store.openChat(v)
                case "open": store.open(v)
                case "dev": store.openDev(tab: v)
                case "sheet": let s = v.split(separator: "/", maxSplits: 1).map(String.init); store.sheet = ["settings": .settings(s.last ?? "defaults"), "setup": .setup, "review": .review(s.count > 1 ? s[1] : nil), "rounds": .rounds(s.last ?? ""), "remove": .remove([s.last ?? ""])][s[0]]
                case "tab": store.show(v)
                case "theme": store.wear(v)
                case "world": store.world = v
                case "big": store.big = v
                default: break
                }
            }
        }
        if let shot = env["AGENT_OFFICE_SHOT"] {
            DispatchQueue.main.asyncAfter(deadline: .now() + (Double(env["AGENT_OFFICE_WAIT"] ?? "") ?? (env["AGENT_OFFICE_STATE"] == nil ? 13 : 3))) { picture(app.window, shot); app.stopping = true; app.server.isRunning ? app.server.terminate() : (); exit(0) }
        }
        guard let file = env["AGENT_OFFICE_STATE"], let data = FileManager.default.contents(atPath: file) else { return false }
        do { store.take(try JSONDecoder().decode(OfficeState.self, from: data)) } catch { print("state:", error) }
        return true
    }
    // The window's own picture of itself. Needs no permission, unlike a screenshot. Sheets and popovers are windows of their own and are saved next to it.
    static func picture(_ window: NSWindow, _ path: String) {
        for (i, w) in ([window] + window.sheets + (window.childWindows ?? [])).enumerated() {
            guard let v = w.contentView else { continue }
            v.wantsLayer = true; v.layoutSubtreeIfNeeded(); v.displayIfNeeded()
            let size = v.bounds.size
            guard let c = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { print("no context"); continue }
            // Text and controls draw themselves; pictures that live only in layers (the workers) come from the layer tree.
            if v.isFlipped { c.translateBy(x: 0, y: size.height); c.scaleBy(x: 1, y: -1) }
            v.layer?.render(in: c)
            guard let image = c.makeImage(), let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else { print("no picture"); continue }
            do { try png.write(to: URL(fileURLWithPath: i == 0 ? path : path.replacingOccurrences(of: ".png", with: "-\(i).png"))) } catch { print(error) }
        }
    }
}
#endif
