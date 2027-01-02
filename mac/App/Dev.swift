// Only in builds made by mac/dev.sh: made-up agents from a file, and a picture of the window for checking.
#if DEV
import AppKit

@MainActor enum Dev {
    // AGENT_OFFICE_STATE: a state as JSON, shown without any engine. AGENT_OFFICE_DO: "chat:<id>", "open:<id>", "dev:git", "dev:files@/a/folder", "sheet:settings/look", "tab:usage", "theme:neon",
    // "world:tower", "alert:<id>,<id>", "big:break", "click:300,200", "drag:300,200,300,260", "type:two_words", "press:cmd+s", "speak", "scroll:300,200,400", "wait:2", "quit", "shot:/a/picture.png", separated by spaces. AGENT_OFFICE_SHOT: where to save a picture of the window, after which the app quits. AGENT_OFFICE_SIZE: 1360x880.
    static func start(_ app: App) -> Bool {
        let env = ProcessInfo.processInfo.environment, store = app.store
        if let size = env["AGENT_OFFICE_SIZE"]?.split(separator: "x").compactMap({ Double($0) }), size.count == 2 { app.window.setContentSize(NSSize(width: size[0], height: size[1])) }
        Task {
            try? await Task.sleep(for: .seconds(env["AGENT_OFFICE_STATE"] == nil ? 9 : 0.4))
            for order in (env["AGENT_OFFICE_DO"] ?? "").split(separator: " ") {
                let p = order.split(separator: ":", maxSplits: 1).map(String.init), v = p.count > 1 ? p[1] : ""
                switch p[0] {
                case "chat": store.openChat(v)
                case "open": store.open(v)
                case "dev": let s = v.split(separator: "@", maxSplits: 1).map(String.init); store.openDev(folder: s.count > 1 ? s[1] : nil, tab: s.first ?? "git")
                case "sheet": let s = v.split(separator: "/", maxSplits: 1).map(String.init); store.sheet = ["search": .search, "settings": .settings(s.last ?? "defaults"), "setup": .setup, "review": .review(s.count > 1 ? s[1] : nil), "rounds": .rounds(s.last ?? ""), "remove": .remove([s.last ?? ""]), "hand": .hand(Hand(title: "Send this from the terminal", text: "npm error code 1\nnpm error path /made/up", say: "Please look at this.", folder: ""))][s[0]]
                case "speak": store.speak() // what the shortcut does; AGENT_OFFICE_VOICE is then what was said
                case "tab": store.show(v)
                case "theme": store.wear(v)
                case "world": store.world = v
                case "alert": Alerts.one.show(store, v.split(separator: ",").map(String.init))
                case "big": store.big = v
                case "wait": try? await Task.sleep(for: .seconds(Double(v) ?? 1))
                case "click", "drag": await mouse(v.split(separator: ",").compactMap { Double($0) }, app.window)
                case "scroll": // x,y,down: whatever scrolls under that point
                    let at = v.split(separator: ",").compactMap { Double($0) }, w = app.window.attachedSheet ?? app.window!
                    var view = w.contentView!.hitTest(NSPoint(x: at[0], y: w.contentView!.bounds.height - at[1]))
                    while let x = view, (x as? NSScrollView).map({ ($0.documentView?.frame.height ?? 0) > $0.contentView.bounds.height + 1 }) != true { view = x.superview }
                    if let s = view as? NSScrollView { s.contentView.scroll(to: NSPoint(x: s.contentView.bounds.minX, y: s.contentView.bounds.minY + at[2])); s.reflectScrolledClipView(s.contentView) }
                case "type": for c in v.replacingOccurrences(of: "_", with: " ") { key(String(c), app.window) }
                case "press": let k = v.split(separator: "+").map(String.init); key(["return": "\r", "escape": "\u{1b}", "tab": "\t", "down": "\u{f701}", "up": "\u{f700}"][k.last!] ?? k.last!, app.window, k.contains("cmd") ? .command : k.contains("shift") ? .shift : [])
                case "shot": picture(NSApp.modalWindow ?? app.window, v)
                case "quit": RunLoop.main.perform { NSApp.terminate(nil) } // outside this task, which would stand still while it asks
                default: break
                }
                if ["click", "drag", "press", "type"].contains(p[0]) { try? await Task.sleep(for: .seconds(0.7)) }
            }
        }
        if let shot = env["AGENT_OFFICE_SHOT"] {
            DispatchQueue.main.asyncAfter(deadline: .now() + (Double(env["AGENT_OFFICE_WAIT"] ?? "") ?? (env["AGENT_OFFICE_STATE"] == nil ? 13 : 3))) { picture(app.window, shot); app.stopping = true; app.server.isRunning ? app.server.terminate() : (); exit(0) }
        }
        guard let file = env["AGENT_OFFICE_STATE"], let data = FileManager.default.contents(atPath: file) else { return false }
        do { store.take(try JSONDecoder().decode(OfficeState.self, from: data)) } catch { print("state:", error) }
        return true
    }
    // x,y or x,y,to x,to y, counted from the top left as in the picture; a sheet, when there is one, gets it. Only this app's own window is touched.
    private static func mouse(_ at: [Double], _ main: NSWindow) async {
        guard at.count >= 2 else { return }
        let w = NSApp.modalWindow ?? Alerts.one.panel ?? main.attachedSheet ?? main, h = w.contentView!.bounds.height, from = NSPoint(x: at[0], y: h - at[1]), to = at.count >= 4 ? NSPoint(x: at[2], y: h - at[3]) : from
        func send(_ type: NSEvent.EventType, _ p: NSPoint) { if let e = NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) { NSApp.postEvent(e, atStart: false) } }
        send(.leftMouseDown, from)
        if to != from { for i in 1...8 { try? await Task.sleep(for: .milliseconds(30)); send(.leftMouseDragged, NSPoint(x: from.x + (to.x - from.x) * CGFloat(i) / 8, y: from.y + (to.y - from.y) * CGFloat(i) / 8)) } }
        send(.leftMouseUp, to)
    }
    private static func key(_ s: String, _ main: NSWindow, _ mods: NSEvent.ModifierFlags = []) {
        let w = NSApp.modalWindow ?? Alerts.one.panel ?? main.attachedSheet ?? main
        guard let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, characters: s, charactersIgnoringModifiers: s, isARepeat: false, keyCode: ["\r": 36, "\u{1b}": 53, "\t": 48, "\u{f701}": 125, "\u{f700}": 126][s] ?? 0) else { return }
        if mods == .command, w.performKeyEquivalent(with: e) || NSApp.mainMenu?.performKeyEquivalent(with: e) == true { return } // the views come before the menu, as for a real key
        w.sendEvent(e)
    }
    // The window's own picture of itself. Needs no permission, unlike a screenshot. Sheets and popovers are windows of their own and are saved next to it.
    static func picture(_ window: NSWindow, _ path: String) {
        for (i, w) in ([window] + window.sheets + (window.childWindows ?? []) + (Alerts.one.panel.map { [$0] } ?? [])).enumerated() {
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
