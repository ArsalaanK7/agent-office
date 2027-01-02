// Agent Office as a Mac app: one native window, and the engine (server/) as its helper.
import Cocoa
import SwiftUI

final class OfficeWindow: NSWindow {
    var back: () -> Void = {}
    override func keyDown(with event: NSEvent) { if event.keyCode == 53 { back() } else { super.keyDown(with: event) } }
}
@MainActor final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation {
    let server = Process()
    let leash = Pipe() // the server leaves when this closes, so it never outlives the app
    var window: NSWindow!
    let store = Store()
    var link: URL?
    var stopping = false

    func applicationDidFinishLaunching(_ note: Notification) {
        window = OfficeWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Agent Office"
        window.minSize = NSSize(width: 760, height: 520)
        window.contentView = NSHostingView(rootView: RootView().environment(store))
        window.backgroundColor = store.theme.bg
        window.delegate = self
        (window as! OfficeWindow).back = { [store] in store.back() }
        window.isReleasedWhenClosed = false
        window.center()
        #if !DEV
        window.setFrameAutosaveName("main")
        #endif
        #if DEV
        window.setFrameOrigin(NSPoint(x: -20000, y: -20000)); window.orderBack(nil) // a test build draws out of sight and leaves the screen and the keyboard alone
        #else
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        #endif
        store.bringForward = { [weak self] in self?.window.deminiaturize(nil); self?.window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
        HotKey.one.press = { [store] in store.speak() }
        #if !DEV
        if !HotKey.one.hold(Voice.one.keys) { HotKey.one.hold(nil) } // taken by another app: Speak still works, and Settings says so when it is picked again
        #endif
        #if DEV
        if Dev.start(self) { return }
        #endif
        startServer()
    }

    // MARK: the server

    func startServer() {
        let inside = Bundle.main.bundleURL.appendingPathComponent("Contents")
        server.executableURL = inside.appendingPathComponent("MacOS/node")
        // A small young generation keeps Node from growing its heap for the steady churn of polling.
        server.arguments = ["--max-semi-space-size=1", inside.appendingPathComponent("Resources/server/index.js").path, "--in-app"]
        server.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser
        server.standardInput = leash
        let out = Pipe()
        server.standardOutput = out
        final class Said: @unchecked Sendable { var text = "" } // only the pipe's own queue touches it
        let said = Said()
        // It prints its address, and then either keeps running or leaves because another one already runs.
        out.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            said.text += String(decoding: data, as: UTF8.self)
            guard let r = said.text.range(of: #"http://127\.0\.0\.1:\d+/\?token=[\w-]+(?=\s)"#, options: .regularExpression), let url = URL(string: String(said.text[r])) else { return }
            handle.readabilityHandler = { if $0.availableData.isEmpty { $0.readabilityHandler = nil } }
            DispatchQueue.main.async { self.link = url; self.store.connect(API(link: url)) }
        }
        server.terminationHandler = { p in
            let status = p.terminationStatus
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                if self.stopping || (status == 0 && self.link != nil) { return }
                self.trouble("Agent Office stopped unexpectedly.", "Quit it and open it again. Your agents and settings are safe.")
            }
        }
        do { try server.run() } catch { trouble("Agent Office could not start.", "Move it to your Applications folder and open it again.") }
    }

    func trouble(_ title: String, _ text: String) {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = text
        box.addButton(withTitle: "Quit")
        box.runModal()
        stopping = true
        NSApp.terminate(nil)
    }

    func applicationDidBecomeActive(_ note: Notification) { Alerts.one.clear() } // now the window itself shows who needs the user

    // MARK: leaving

    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }

    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        store.prefs.save()
        let unsaved = Shelf.unsaved
        if !unsaved.isEmpty && !stopping {
            let box = NSAlert()
            box.messageText = unsaved.count == 1 ? "\(lastPart(unsaved[0].path)) is not saved." : "\(unsaved.count) files are not saved."
            box.informativeText = unsaved.count == 1 ? "What you typed is lost if you quit without saving." : "\(unsaved.prefix(8).map(\.path).joined(separator: "\n"))\n\nWhat you typed is lost if you quit without saving."
            for title in ["Save and quit", "Cancel", "Quit without saving"] { box.addButton(withTitle: title) }
            box.buttons[2].hasDestructiveAction = true
            switch box.runModal() {
            case .alertFirstButtonReturn:
                Task {
                    var failed: OpenFile?
                    for f in unsaved where !(await f.save(store.api)) { failed = failed ?? f }
                    // Not from inside this task: quitting waits for the main queue, which would be standing still.
                    guard let failed else { return RunLoop.main.perform { NSApp.terminate(nil) } }
                    let no = NSAlert()
                    no.messageText = "\(lastPart(failed.path)) was not saved, so Agent Office stays open."; no.informativeText = failed.said
                    no.runModal()
                    store.openDev(tab: "files")
                }
                return .terminateCancel
            case .alertThirdButtonReturn: break
            default: return .terminateCancel
            }
        }
        guard server.isRunning, !stopping else { return .terminateNow } // someone else's server stays
        let count = store.agents.filter { $0.owned && ($0.isBusy || $0.asks) }.count
        if count > 0 {
            let box = NSAlert()
            box.messageText = count == 1 ? "One agent is still working." : "\(count) agents are still working."
            box.informativeText = "Quitting stops them. Their chats are kept, and a message brings them back."
            box.addButton(withTitle: "Quit")
            box.addButton(withTitle: "Keep working")
            if box.runModal() != .alertFirstButtonReturn { return .terminateCancel }
        }
        stopping = true
        server.terminate()
        let server = server
        DispatchQueue.global().async {
            server.waitUntilExit()
            DispatchQueue.main.async { app.reply(toApplicationShouldTerminate: true) }
        }
        return .terminateLater
    }

    // MARK: menus

    @objc func settings(_ sender: Any?) { store.sheet = store.sheet == nil ? .settings("defaults") : nil }
    @objc func search(_ sender: Any?) { if store.sheet == nil, window.attachedSheet == nil { store.sheet = .search } } // a question of the window's own counts as a sheet too
    // The file editor has a find bar of its own. Everywhere else this searches everything.
    @objc func find(_ sender: NSMenuItem) {
        sender.tag = NSTextFinder.Action.showFindInterface.rawValue
        var at = window.firstResponder as? NSView // the text, or the find bar over it
        while let v = at, !(v is CodeScroll) { at = v.superview }
        if store.sheet == nil, let editor = at as? CodeScroll { (editor.documentView as? NSTextView)?.performTextFinderAction(sender) } else { search(sender) }
    }
    @objc func newAgent(_ sender: Any?) { store.newAgent() }
    // One step back first: what is open closes before the window, and with it the app, does.
    @objc func close(_ sender: Any?) { if store.sheet != nil || store.dev != nil || store.chat != nil || store.selected != nil { store.back() } else { window.performClose(nil) } }
    @objc func panel(_ sender: Any?) { store.togglePanel() }
    @objc func openCli(_ sender: Any?) { store.openCli() }
    @objc func developerRoom(_ sender: Any?) { if store.dev == nil { store.openDev() } else { store.dev = nil } }
    @objc func nextWaiting(_ sender: Any?) { store.nextWaiting() }
    func validateMenuItem(_ i: NSMenuItem) -> Bool { i.action == #selector(nextWaiting(_:)) ? !store.waiting.isEmpty : true }
}

// MARK: menus

func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
    let top = NSMenuItem(), menu = NSMenu(title: title)
    items.forEach(menu.addItem)
    top.submenu = menu
    return top
}
func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
    let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
    i.keyEquivalentModifierMask = mods
    return i
}

// The text view's own find bar reads what to do from the item's tag.
func find(_ title: String, _ action: NSTextFinder.Action, _ key: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
    let i = item(title, #selector(NSResponder.performTextFinderAction(_:)), key, mods)
    i.tag = action.rawValue
    return i
}

let app = NSApplication.shared
let office = MainActor.assumeIsolated { App() }
app.delegate = office
#if DEV
app.setActivationPolicy(.accessory)
#else
app.setActivationPolicy(.regular)
#endif
let bar = NSMenu()
bar.addItem(menu("Agent Office", [
    item("About Agent Office", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
    item("Settings…", #selector(App.settings(_:)), ","), .separator(),
    item("Hide Agent Office", #selector(NSApplication.hide(_:)), "h"), item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(),
    item("Quit Agent Office", #selector(NSApplication.terminate(_:)), "q"),
]))
bar.addItem(menu("File", [item("New Agent", #selector(App.newAgent(_:)), "n"), item("Developer Room", #selector(App.developerRoom(_:)), "d", [.command, .shift]), item("Open CLI", #selector(App.openCli(_:)), "t", [.command, .shift]), .separator(), item("Save", Selector(("saveDocument:")), "s")]))
bar.addItem(menu("Edit", [
    item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
    item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a"), .separator(),
    item("Find…", #selector(App.find(_:)), "f"), item("Search Everything…", #selector(App.search(_:)), "f", [.command, .shift]), find("Find Next", .nextMatch, "g"), find("Find Previous", .previousMatch, "g", [.command, .shift]),
]))
bar.addItem(menu("View", [item("Show or Hide Front Desk", #selector(App.panel(_:)), "0"), item("Next Agent That Needs You", #selector(App.nextWaiting(_:)), "j"), .separator(), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])]))
let windows = menu("Window", [item("Close", #selector(App.close(_:)), "w"), item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:)))])
bar.addItem(windows)
app.mainMenu = bar
app.windowsMenu = windows.submenu
app.run()
