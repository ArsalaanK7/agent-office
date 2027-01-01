// What the pop-up and the chat share: answering, sending a message, giving a task, and what became of it.
// Drafts belong to the agent: text typed in one place is there in the other, and stays until it was sent, also after a restart.
import SwiftUI

extension Store {
    private static var skillLists: [String: (at: Date, items: [Skill])] = [:]
    private struct Skills: Decodable { let items: [Skill] }
    func skills(in folder: String?) async -> [Skill] {
        let key = folder ?? ""
        if let old = Self.skillLists[key], Date().timeIntervalSince(old.at) < 60 { return old.items }
        let items = (try? await api?.get(Skills.self, "/skills" + API.query(["folder": key])))?.items ?? []
        Self.skillLists[key] = (Date(), items)
        return items
    }
    // Someone with nothing to do goes back to the desk the moment the task is sent, not when the engine says so.
    func giveTask(_ id: String, _ text: String) {
        guard sent[id]?.kind != .sending else { return }
        if isAside(text) { Task { await run(id, text, "message", ["text": text]) }; return } // it gets no task
        expect(id)
        Task { if !(await run(id, text, "message", ["text": text, "when": "now"], done: "Started.")) { expect(id, false) } }
    }
    func setPermission(_ a: Agent, _ mode: String) {
        guard mode != a.permission else { return }
        Task { await run(a.id, "permission", ["mode": mode], done: mode == "auto" ? "Auto is on. \(harness(a.harness)?.auto?.note ?? "")" : "It asks you again before it does something new.") }
    }
    func setEffort(_ a: Agent, _ level: String) {
        guard !level.isEmpty, level != a.effort else { return }
        Task { await run(a.id, "effort", ["effort": level], done: "Effort is \(level) from its next message.") }
    }
    func answer(_ id: String, _ ask: Ask, _ o: Ask.Option? = nil, text: String = "") {
        if o == nil && isAside(text) { Task { await run(id, text, "message", ["text": text]) }; return } // the question stays open
        Task { if await run(id, o?.label ?? text, "answer", o.map { ["askId": ask.id, "optionId": $0.id] } ?? ["askId": ask.id, "text": text], done: "Answer sent.") { answered.insert(ask.id) } }
    }
}

// "/btw question": answered on the side, so it goes as typed and changes nothing.
private func isAside(_ text: String) -> Bool { text.range(of: #"^/btw(\s|$)"#, options: .regularExpression) != nil }

// A text box that grows with its text. Offers skills while it starts with "/", the way the tools' own command lines do.
struct WriteBox: View {
    @Environment(Store.self) var store
    let label: String
    var placeholder = ""
    @Binding var text: String
    var lines: ClosedRange<CGFloat> = 1...8
    var sendsOnReturn = false
    var folder: String?
    var skills = true
    var btw = false // offers /btw, which is no skill: only where the message goes to a Claude Code chat
    var focused: FocusState<Bool>.Binding
    let send: () -> Void
    @State private var shown: [Skill] = []
    @State private var at = 0
    private var line: CGFloat { 22 * Comfort.shared.text }
    private var typed: String? { text.range(of: #"^/[\w.:-]*$"#, options: .regularExpression) != nil ? String(text.dropFirst()) : nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ZStack(alignment: .topLeading) {
                // Has the height of the text, which the editor itself does not tell.
                Text(text.isEmpty ? " " : text + (text.hasSuffix("\n") ? " " : "")).font(reading(16)).padding(.horizontal, 5).frame(maxWidth: .infinity, minHeight: lines.lowerBound * line, maxHeight: lines.upperBound * line, alignment: .topLeading).fixedSize(horizontal: false, vertical: true).frame(maxHeight: lines.upperBound * line).clipped().hidden()
                if text.isEmpty { Text(placeholder).font(reading(16)).foregroundStyle(Color(store.theme.muted)).padding(.horizontal, 5).allowsHitTesting(false).accessibilityHidden(true) }
                TextEditor(text: $text).font(reading(16)).scrollContentBackground(.hidden).focused(focused).accessibilityLabel(label)
                    .onKeyPress(phases: .down, action: key)
            }.padding(EdgeInsets(top: 9, leading: 6, bottom: 9, trailing: 6)).modifier(Boxed(focused: focused.wrappedValue))
            if !shown.isEmpty && focused.wrappedValue { list }
        }.task(id: typed) {
            guard skills, let typed else { shown = []; return }
            let all = await store.skills(in: folder)
            guard !Task.isCancelled else { return }
            let aside = btw && "btw".hasPrefix(typed.lowercased()) ? [Skill(id: "btw", name: "btw", description: "Ask on the side. It is not interrupted.", harnesses: ["claude"])] : []
            shown = aside + matching(all, typed); at = 0
        }
    }
    private var list: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(shown.enumerated()), id: \.element.id) { i, s in
                        Button { take(s) } label: {
                            VStack(alignment: .leading, spacing: 1) { Text("/" + s.name).font(reading(15, .semibold)); Text(s.description).font(reading(13)).foregroundStyle(Color(store.theme.muted)).lineLimit(1) }
                                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.vertical, 6).background(Color(i == at ? store.theme.panel2 : store.theme.bg)).overlay(alignment: .leading) { if i == at { Color(store.theme.accent).frame(width: 4) } }.contentShape(Rectangle())
                        }.buttonStyle(.plain).focusable(false).id(i).accessibilityAddTraits(i == at ? .isSelected : [])
                    }
                }
            }.frame(height: min(CGFloat(shown.count) * 47, 212)).onChange(of: at) { _, now in reader.scrollTo(now) }
        }.overlay(Rectangle().stroke(Color(store.theme.muted), lineWidth: 2)).accessibilityLabel("Skills")
    }
    private func take(_ s: Skill) { text = "/\(s.name) "; shown = [] }
    // While the list is open Return picks a skill, and sends only after that.
    private func key(_ k: KeyPress) -> KeyPress.Result {
        if !shown.isEmpty && k.modifiers.isDisjoint(with: [.command, .control]) {
            switch k.key {
            case .downArrow: at = (at + 1) % shown.count; return .handled
            case .upArrow: at = (at + shown.count - 1) % shown.count; return .handled
            case .return, .tab: take(shown[at]); return .handled
            case .escape: shown = []; return .handled
            default: break
            }
        }
        if k.key == .return && (k.modifiers.contains(.command) || k.modifiers.contains(.control) || (sendsOnReturn && !k.modifiers.contains(.shift))) { send(); return .handled }
        return .ignored
    }
}

// The part of a pop-up or a chat where the user acts. chat: Return sends and the box starts small, as in any chat.
struct TalkBox: View {
    @Environment(Store.self) var store
    let agent: Agent
    var chat = false
    @FocusState private var focus: Bool
    @State private var askSince = Date.distantPast
    @State private var efforts: [String] = [] // what its model takes, for the chat's settings
    private struct Found: Decodable { let efforts: [String] }
    @State private var tall: CGFloat = 0 // how high all of what it wants to do is
    private var text: String { store.draft(agent.id).trimmingCharacters(in: .whitespacesAndNewlines) }
    private var ask: Ask? { agent.asks ? agent.ask.flatMap { store.answered.contains($0.id) ? nil : $0 } : nil }

    var body: some View {
        let a = agent, settled = a.asks && a.ask != nil && ask == nil, act = settled ? Acts(kind: .none) : actions(a, store.agent(a.parentId)), sent = store.sent[a.id], busy = sent?.kind == .sending
        VStack(alignment: .leading, spacing: 12) {
            if let ask { asking(ask, act) }
            if !a.waiting.isEmpty { unread(a.waiting) }
            switch act.kind {
            case .answer: EmptyView()
            case .message:
                Hint(act.why)
                box(act.label, act.label == "Message" ? "Type a message" : "Type its next message", big: false) { message(act.buttons[0]) }
                row { ForEach(Array(act.buttons.enumerated()), id: \.offset) { i, b in Button(b.text) { message(b) }.buttonStyle(.pixel(i == 0 ? .go : .plain, small: chat, wide: !chat)) } }
            case .task:
                if !chat { Heading("Give it a task") }
                box("Give it a task", "What should it do next?", big: true) { act.can ? giveTask() : newInstead() }
                if act.can { row { Button("Start task") { giveTask() }.buttonStyle(.pixel(.go, small: chat)); if !chat { Hint("Command+Return") } } } else {
                    Hint(act.why)
                    Button("Start a new agent with this task") { newInstead() }.buttonStyle(.pixel(.go, wide: true))
                    connect
                }
                if a.may.copy {
                    Button("Send in a copy here") { inCopy() }.buttonStyle(.pixel(.plain, small: chat))
                    Hint("This chat is open in another window, where Claude does not take messages from here as your approval. In a copy it does.")
                }
            case .none: if !act.why.isEmpty { Hint(act.why); connect }
            }
            if chat && act.kind != .message && !(act.kind == .task && act.can) { settings } // else they stand beside Send
        }.disabled(busy)
            .task(id: "\(agent.harness) \(agent.model) \(agent.effort != nil)") {
                efforts = []
                if chat, agent.effort != nil, let f = try? await store.api?.get(Found.self, "/windows" + API.query(["harness": agent.harness, "model": agent.model])), !Task.isCancelled { efforts = f.efforts }
            }
            // A new question can appear just as the user clicks: clicks that were meant for the old one are ignored.
            .onChange(of: agent.ask?.id) { _, now in if now != nil { askSince = Date() } }
            .onAppear { if !(agent.asks && !(agent.ask?.options.isEmpty ?? true)) { soon { true } } } // a question never puts a button under the Return key
            .onChange(of: agent.id) { _, _ in soon { true } }
            .onChange(of: act.kind) { _, now in if now != .answer { soon { let w = NSApp.keyWindow ?? NSApp.mainWindow ?? NSApp.windows.first; return w?.firstResponder === w } } }
    }
    private func unread(_ messages: [String]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Hint("Sent. It has not read \(messages.count == 1 ? "this" : "these") yet.")
            ForEach(Array(messages.enumerated()), id: \.offset) { _, m in
                Text(m).font(reading(15)).lineLimit(3).help(m).padding(EdgeInsets(top: 8, leading: 14, bottom: 8, trailing: 12)).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(store.theme.panel2)).overlay(alignment: .leading) { Color(store.theme.accent).frame(width: 4) }
            }
        }.accessibilityElement(children: .combine)
    }
    private func soon(_ when: @escaping () -> Bool) { Task { try? await Task.sleep(for: .milliseconds(80)); if when() { focus = true } } }

    private var settings: some View { HStack(spacing: 20) { PermissionSwitch(agent: agent); EffortSwitch(agent: agent, efforts: efforts) }.fixedSize() }
    // In a chat the settings stand at the left of the buttons, or over them where that gets too narrow.
    @ViewBuilder private func row<C: View>(@ViewBuilder _ c: () -> C) -> some View {
        let buttons = HStack(spacing: 10, content: c)
        if chat {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 0) { settings; Spacer(minLength: 20); buttons }
                VStack(alignment: .leading, spacing: 10) { settings; buttons.frame(maxWidth: .infinity, alignment: .trailing) }
            }
        } else { buttons.frame(maxWidth: .infinity, alignment: .leading) }
    }
    private func box(_ label: String, _ placeholder: String, big: Bool, _ send: @escaping () -> Void) -> some View {
        WriteBox(label: label, placeholder: placeholder, text: Binding(get: { store.draft(agent.id) }, set: { store.setDraft(agent.id, $0) }), lines: big && !chat ? 3...8 : 1...8, sendsOnReturn: chat || !big, folder: agent.folder, btw: agent.harness == "claude" && agent.parentId == nil, focused: $focus, send: send)
    }
    private func asking(_ ask: Ask, _ act: Acts) -> some View {
        let can = act.kind == .answer, typed = can && (ask.allowText || ask.options.isEmpty)
        return Framed(label: ["permission": "Permission", "input": "Your input"][ask.kind] ?? "Question") {
            Text(linked(ask.text)).font(reading(17)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            if !ask.detail.isEmpty {
                ScrollView { Text(linked(ask.detail)).font(monoFont(14)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding(12).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 } }
                    .frame(maxHeight: 200).fixedSize(horizontal: false, vertical: ask.detail.count < 400).background(Color(store.theme.bg)).accessibilityLabel(ask.kind == "permission" ? "What it wants to do" : "Details")
                if tall > 201 { Hint("There is more. Scroll to read all of it.") }
            }
            if can { ForEach(ask.options) { o in option(ask, o) } }
            if typed || (can && !act.buttons.isEmpty) {
                let send = { typed ? answer(ask) : message(act.buttons[0]) }
                if !chat { Text(!typed ? "Or say something else" : ask.options.isEmpty ? "Your answer" : ask.kind == "permission" ? "Or say what to do instead" : "Or type your own").font(store.theme.body()) }
                box("Your answer", !chat ? "Type here" : !typed ? "Or say something else" : ask.options.isEmpty ? "Your answer" : ask.kind == "permission" ? "Or say what to do instead" : "Or type your own", big: false, send)
                HStack(spacing: 10) {
                    if typed { Button("Send answer") { answer(ask) }.buttonStyle(.pixel(ask.options.isEmpty ? .go : .plain, small: chat, wide: !chat)) }
                    if !typed { ForEach(Array(act.buttons.enumerated()), id: \.offset) { _, b in Button(b.text) { message(b) }.buttonStyle(.pixel(.plain, small: chat, wide: !chat)) } } // these would not answer the question
                }.frame(maxWidth: .infinity, alignment: chat ? .trailing : .leading)
            }
        }
    }
    private func option(_ ask: Ask, _ o: Ask.Option) -> some View {
        let first = ask.kind == "permission" && o.id == ask.options.first?.id // as on an alert card
        return Button { answer(ask, o) } label: {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Image(systemName: "arrowtriangle.right.fill").font(.system(size: 11)).foregroundStyle(Color(first ? store.theme.accentInk : store.theme.accent)).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) { Text(o.label).font(store.theme.body()); Hint(o.description) }.multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
        }.buttonStyle(.pixel(first ? .go : .plain, wide: true))
    }
    @ViewBuilder private var connect: some View {
        if let h = store.harness(agent.harness), h.needsConnect && !h.connected {
            Button("Connect \(h.label)") { Task { await store.change(h.id, busy: "Working on it", done: "Connected") { try await $0.call("POST", "/connect/\(API.part(h.id))", ["on": true]) } } }.buttonStyle(.pixel)
            Hint(connectNote(h, true)); Outcome(store, h.id)
        }
    }
    private func message(_ b: TalkButton) {
        let t = text, id = agent.id, who = "your helper \"\(agent.name.isEmpty ? agent.title : agent.name)\""
        guard !t.isEmpty else { focus = true; return }
        let words = switch isAside(t) ? .plain : b.how { case .about: "About \(who): \(t)"; case .pass: "Pass this on to \(who) and tell me what it answers: \(t)"; case .plain: t }
        Task { await store.run(id, t, "message", ["text": words, "when": b.when], to: b.to) }
    }
    private func giveTask() { if text.isEmpty { focus = true } else { store.giveTask(agent.id, text) } }
    private func inCopy() { let t = text, id = agent.id; if t.isEmpty { focus = true } else { Task { await store.run(id, t, "message", ["text": t, "copy": true]) } } }
    private func newInstead() {
        let a = agent
        store.newAgent(task: text, folder: a.folder, route: Route(provider: a.provider, harness: a.harness, account: a.account, model: a.model))
        store.setDraft(a.id, "")
        store.selected = nil
    }
    private func answer(_ ask: Ask, _ o: Ask.Option? = nil) {
        guard Date().timeIntervalSince(askSince) > 0.6 else { return }
        if o == nil && text.isEmpty { focus = true } else { store.answer(agent.id, ask, o, text: text) }
    }
}
func connectNote(_ h: Harness, _ on: Bool) -> String {
    on ? "Adds Agent Office to \(h.label)'s own settings, so you can answer and message it from here. The settings file is backed up first." : "Takes Agent Office out of \(h.label)'s settings again."
}
func permissionOptions(_ h: Harness?, off: String = "") -> [Choice] {
    [Choice(id: "ask", label: "Ask me", off: off), Choice(id: "auto", label: "Auto", off: !off.isEmpty ? off : h?.auto.map { $0.available ? "" : $0.note } ?? "")]
}

// The name, which turns into a text box with a click.
struct NamePlate: View {
    @Environment(Store.self) var store
    let agent: Agent
    var lines = 3
    @State private var name = ""
    @State private var editing = false
    @State private var hover = false
    @FocusState private var focus: Bool
    var body: some View {
        if editing {
            TextField("", text: $name).faded("Empty for the chat's own title", name.isEmpty).textFieldStyle(.plain).font(reading(17)).padding(.horizontal, 8).frame(minHeight: 36).modifier(Boxed(focused: true)).focused($focus).accessibilityLabel("Name")
                .onSubmit { done(true) }.onExitCommand { done(false) }.onChange(of: focus) { _, now in if !now { done(true) } }.onAppear { focus = true }
        } else {
            let title = Text(agent.title).font(store.theme.head(17)).lineSpacing(6).multilineTextAlignment(.leading).lineLimit(lines)
            if !agent.may.rename { title.accessibilityAddTraits(.isHeader) } else { Button { start() } label: {
                title.padding(.horizontal, 8).padding(.vertical, 4).frame(minHeight: 36).contentShape(Rectangle())
                    .overlay(Rectangle().strokeBorder(Color(hover ? store.theme.accent : store.theme.line), lineWidth: 2))
            }.buttonStyle(.plain).onHover { hover = $0 }.help("Rename").accessibilityAddTraits(.isHeader)
                .onChange(of: store.editingName, initial: true) { _, now in if now { store.editingName = false; start() } } }
        }
    }
    private func start() { guard agent.may.rename else { return }; name = agent.name; editing = true }
    private func done(_ save: Bool) {
        guard editing else { return }
        editing = false
        let now = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
        if save && now != agent.name { Task { await store.run(agent.id, "name", ["name": now], done: now.isEmpty ? "It has its chat's own title again." : "Renamed.") } }
    }
}
extension Store { @discardableResult func run(_ id: String, _ what: String, _ body: [String: Any], done: String) async -> Bool { await run(id, "", what, body, done: done) } }

// Ask me or Auto, for one running agent.
struct PermissionSwitch: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View {
        if let now = agent.permission, !now.isEmpty {
            HStack(spacing: 8) { Hint("Permissions")
                Choices(label: "Permissions", options: permissionOptions(store.harness(agent.harness), off: agent.may.permission ? "" : "This cannot be changed while it runs."), value: now) { mode in
                    store.setPermission(agent, mode)
                }
            }
        }
    }
}

// How hard one running agent thinks. Not there where its tool or model has no such setting.
struct EffortSwitch: View {
    @Environment(Store.self) var store
    let agent: Agent
    let efforts: [String]
    var body: some View {
        if let now = agent.effort, !efforts.isEmpty {
            let able = agent.may.permission // not for a reviewer, like its permissions
            HStack(spacing: 8) {
                Hint("Effort")
                Drop(label: "Effort", options: (now.isEmpty ? [("", "Tool decides")] : []) + efforts.map { ($0, $0) }, value: now) { store.setEffort(agent, $0) }
                    .disabled(!able).opacity(able ? 1 : 0.6).help(able ? "" : "This cannot be changed while it reviews.")
            }
        }
    }
}

// The chat in its tool's app or command line, and a plain terminal in its folder. Settings can send a provider's agents to another tool.
struct Opener: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View {
        let boss = store.agent(agent.parentId), chat = agent.may.open ? agent : boss?.may.open == true ? boss : nil // an employee is reached through its manager
        let chosen = store.harness(store.settings.openWith[agent.provider]), foreign = chosen?.installed == true && chosen?.id != agent.harness, h = foreign ? chosen : store.harness(agent.harness)
        // One of ours at work holds its own chat. The buttons stay in sight, and work again when it is done.
        let held = chat == nil && !foreign && agent.owned && agent.parentId == nil && (agent.isBusy || agent.asks)
        if !agent.gone, let here = chat ?? (agent.folder != nil ? agent : nil) {
            if chat != nil || foreign || held {
                let app = h?.app?.installed == true, inApp = app && (store.settings.openIn[h?.id ?? ""] == "app" || h?.cli.isEmpty == true)
                let label = inApp ? "Open in app" : "Open in CLI"
                let help = held ? "It is at work here. Wait until it is done, or stop it." : "Opens this chat in \(h?.label ?? "the tool") \(inApp ? "app" : "CLI")"
                Button { Task { await store.run(agent.id, "", "open", ["in": inApp ? "app" : "cli"], to: here.id, done: "Opening \(h?.label ?? "the tool") \(inApp ? "app" : "CLI").") } } label: { Text(label).fixedSize() }
                    .buttonStyle(.pixel(.plain, small: true, wide: true)).disabled(held).help(help)
            } else {
                Button { Task { await store.run(agent.id, "", "open", ["in": "shell"], to: here.id, done: "Opening a terminal.") } } label: { Text("Open terminal").fixedSize() }
                    .buttonStyle(.pixel(.plain, small: true, wide: true))
            }
        }
    }
}
