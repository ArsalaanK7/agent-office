// Where a project runs: a Kubernetes namespace or an Azure Container Apps environment. Only looking.
import SwiftUI

private struct Workload: Decodable, Equatable, Identifiable {
    @L var name: String; @L var kind: String; @L var state: String; @L var ready: Int; @L var wanted: Int; @L var image: String; @L var status: String; @L var revision: String; @L var url: String; @L var least: Int; @L var most: Int
    var id: String { "\(kind) \(name)" }
}
private struct Pod: Decodable, Equatable, Identifiable {
    @L var name: String; @L var status: String; @L var state: String; @L var ready: Int; @L var wanted: Int; @L var restarts: Int; @L var since: Double; @L var containers: [String]
    var id: String { name }
}
private struct Running: Decodable, Equatable { @L var project: String; var set: Cluster?; var workloads: [Workload]?; var pods: [Pod]? }
private struct Environment_: Decodable, Equatable { @L var environment: String; @L var group: String; @L var subscription: String }
private struct Options: Decodable { var contexts: [String]?; var namespaces: [String]?; var environments: [Environment_]? }
private struct PodLog { var container = "", before = false, text = "", bad = false }
private struct Watched: Equatable { var set: Cluster?; var look: Int }

struct ClusterTab: View {
    let place: Place
    var body: some View { Where(place: place).id("\(place.folder) \(place.agent ?? "")") }
}

private struct Where: View {
    @Environment(Store.self) var store
    let place: Place
    @State private var project = ""
    @State private var data: Running?
    @State private var error = ""
    @State private var look = 0
    @State private var changing = false
    @State private var forgetting = false
    @State private var logs: [String: PodLog] = [:]
    // What is being picked.
    @State private var kind = "kubernetes"
    @State private var context = ""
    @State private var namespace = ""
    @State private var contexts: [String]?
    @State private var namespaces: [String]?
    @State private var environments: [Environment_]?
    @State private var environment = ""
    @State private var pickError = ""
    @State private var typeIt = false

    var body: some View {
        let set = store.project(project).cluster
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                if project.isEmpty { if error.isEmpty { Hint("Looking") } else { Outcome(error, bad: true) } }
                else if changing || set == nil { picking(set) }
                else if let set { shown(set) }
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
        .task {
            struct Named: Decodable { @L var project: String }
            guard let api = store.api else { return }
            do { project = try await api.get(Named.self, "/dev/tests" + query()).project } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
        }
        .task(id: Watched(set: set, look: look)) {
            if data?.set != set { data = nil; logs = [:]; error = "" }
            guard set != nil else { return }
            repeat { await read(set) } while (try? await Task.sleep(for: .seconds(15))) != nil
        }
    }
    private func query(_ more: [String: String] = [:]) -> String { API.query(place.json.merging(more) { a, _ in a }) }
    private func read(_ set: Cluster?) async {
        guard let api = store.api else { return }
        do {
            let now = try await api.get(Running.self, "/dev/cluster" + query())
            if !Task.isCancelled { data = now; error = "" }
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }

    // ---- picking
    private func unpicked(_ value: String) -> [(String, String)] { value.isEmpty ? [("", "Pick one")] : [] }
    private func choices(_ more: [String: String]) async -> Options? {
        pickError = ""
        do { return try await store.api?.get(Options.self, "/dev/choices" + query(more)) } catch { if !Task.isCancelled { pickError = error.localizedDescription }; return nil }
    }
    private func keep(_ value: Any) {
        let project = project
        Task {
            if await store.change("cluster", { try await $0.call("POST", "/settings", ["projects": [project: ["cluster": value]]]) }) { changing = false; look += 1 }
        }
    }
    private func picking(_ set: Cluster?) -> some View {
        let picked: Cluster? = kind == "kubernetes"
            ? (context.isEmpty || namespace.isEmpty ? nil : Cluster(kind: kind, context: context, namespace: namespace.trimmingCharacters(in: .whitespaces)))
            : environments?.first { "\($0.group)/\($0.environment)" == environment }.map { Cluster(kind: kind, environment: $0.environment, group: $0.group, subscription: $0.subscription) }
        return VStack(alignment: .leading, spacing: 16) {
            Heading("Where does \(lastPart(project)) run?")
            Choices(label: "Kind", options: [Choice(id: "kubernetes", label: "Kubernetes"), Choice(id: "azure", label: "Azure Container Apps")], value: kind) { kind = $0; pickError = "" }
            if kind == "kubernetes" {
                if let contexts {
                    if contexts.isEmpty { Hint("kubectl knows no cluster yet. Sign in to one in a terminal, then come back.") } else { Drop(label: "Cluster", options: unpicked(context) + contexts.map { ($0, $0) }, value: context) { context = $0; namespace = "" }.field("Cluster") }
                } else if pickError.isEmpty { Hint("Looking") }
                if !context.isEmpty {
                    if typeIt { LineField(label: "Namespace", placeholder: "default", text: $namespace).field("Namespace", hint: "Type its name.") }
                    else if let namespaces { Drop(label: "Namespace", options: unpicked(namespace) + namespaces.map { ($0, $0) }, value: namespace) { namespace = $0 }.field("Namespace") }
                    else { Hint("Looking for namespaces") }
                }
            } else if let environments {
                if environments.isEmpty { Hint("No Container Apps environment was found.") } else { Drop(label: "Environment", options: unpicked(environment) + environments.map { ("\($0.group)/\($0.environment)", "\($0.environment), in \($0.group)") }, value: environment) { environment = $0 }.field("Environment") }
            } else if pickError.isEmpty { Hint("Asking Azure. This can take a while.") }
            Outcome(pickError, bad: true)
            HStack(spacing: 10) {
                Button("Save") { if let picked { keep(picked.json) } }.buttonStyle(.go).disabled(picked == nil)
                if set != nil { Button("Cancel") { changing = false }.buttonStyle(.pixel) }
            }
            Outcome(store, "cluster")
        }.frame(maxWidth: 560, alignment: .leading)
        .task(id: kind) {
            if kind == "kubernetes" { if contexts == nil { contexts = await choices(["kind": kind])?.contexts } }
            else if environments == nil { environments = await choices(["kind": kind])?.environments }
        }
        .task(id: context) {
            namespaces = nil; typeIt = false
            guard !context.isEmpty else { return }
            let got = await choices(["kind": "kubernetes", "context": context])?.namespaces
            if !Task.isCancelled { namespaces = got; typeIt = got == nil }
        }
    }

    // ---- looking
    @ViewBuilder private func shown(_ set: Cluster) -> some View {
        let kube = set.kind == "kubernetes"
        HStack(alignment: .firstTextBaseline, spacing: 18) {
            Text(kube ? "Cluster \(set.context ?? ""), namespace \(set.namespace ?? "")" : "Azure environment \(set.environment ?? ""), resource group \(set.group ?? "")").font(reading(16, .semibold)).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            LookAgain { await read(set) }
            Button("Change") { changing = true }.buttonStyle(.quiet)
            Button("Forget it") { forgetting = true }.buttonStyle(.quiet).disabled(forgetting)
        }
        if forgetting {
            HStack(spacing: 10) {
                Text("Forget where \(lastPart(project)) runs? The cluster itself is not touched.").font(reading(15)).fixedSize(horizontal: false, vertical: true)
                Button("Yes, forget it") { forgetting = false; keep(NSNull()) }.buttonStyle(.pixel(.bad, small: true))
                Button("Keep it") { forgetting = false }.buttonStyle(.pixel(.plain, small: true))
            }
        }
        Outcome(store, "cluster")
        Outcome(error, bad: true)
        if data == nil && error.isEmpty { Hint("Looking") }
        if let data {
            let workloads = data.workloads ?? [], pods = (data.pods ?? []).sorted { (rank($0.state), $0.name) < (rank($1.state), $1.name) }
            if workloads.isEmpty && pods.isEmpty { Hint("Nothing runs here.") }
            if !workloads.isEmpty { VStack(alignment: .leading, spacing: 8) { Heading(kube ? "Workloads" : "Container apps"); ForEach(workloads) { workload($0, kube) } } }
            if !pods.isEmpty { VStack(alignment: .leading, spacing: 8) { Heading("Pods"); ForEach(pods) { pod($0, set) } } }
        }
    }
    private func rank(_ state: String) -> Int { ["bad": 0, "waiting": 1, "good": 2][state] ?? 3 }
    private func mark(_ state: String) -> some View {
        let t = store.theme!
        let (word, symbol, colour) = switch state { case "good": ("Fine", "checkmark", t.good); case "bad": ("Trouble", "xmark", t.bad); case "done": ("Done", "checkmark", t.muted); default: ("Waiting", "clock", t.accent) }
        return Label(word, systemImage: symbol).font(reading(14, .semibold)).foregroundStyle(Color(colour)).frame(width: 90, alignment: .leading)
    }
    private func workload(_ w: Workload, _ kube: Bool) -> some View {
        let t = store.theme!
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                mark(w.state)
                VStack(alignment: .leading, spacing: 3) {
                    Text(w.name).font(reading(15, .semibold))
                    Text(kube ? "\(w.kind), \(w.ready) of \(w.wanted) ready" : [w.status, w.revision.isEmpty ? "" : "revision \(w.revision)", "\(w.least) to \(w.most) copies"].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(14))
                    Text(w.image).font(.system(size: 12, design: .monospaced)).foregroundStyle(Color(t.muted))
                    if w.url.hasPrefix("https://"), let url = URL(string: w.url) { Link(destination: url) { Text(w.url).font(reading(14)).underline() }.foregroundStyle(Color(t.ink)) }
                }.fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                Spacer(minLength: 0)
                if !kube { logButton(w.name, containers: []) }
            }
            if !kube { logView(w.name, containers: [], restarted: false) }
        }.padding(12).background(Color(t.bg))
    }
    private static let words = ["Pending": "Waiting to start", "Succeeded": "Finished", "CrashLoopBackOff": "Keeps crashing", "Error": "Crashed", "OOMKilled": "Ran out of memory", "ImagePullBackOff": "Cannot fetch its image", "ErrImagePull": "Cannot fetch its image", "Evicted": "Removed to free room", "CreateContainerConfigError": "Its settings are wrong"]
    private func pod(_ p: Pod, _ set: Cluster) -> some View {
        let t = store.theme!, status = p.status == "Running" && p.state != "good" ? "Running, not ready" : Self.words[p.status] ?? p.status
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                mark(p.state)
                VStack(alignment: .leading, spacing: 3) {
                    Text(p.name).font(reading(15, .semibold))
                    Text([status, "\(p.ready) of \(p.wanted) ready", plural(p.restarts, "restart"), p.since > 0 ? "\(span(Date().timeIntervalSince1970 * 1000 - p.since)) old" : ""].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(14)).help(p.status)
                }.fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                Spacer(minLength: 0)
                logButton(p.name, containers: p.containers)
                Button("Open a shell") { store.openTerminal(TerminalOrder(folder: place.folder, args: ["kubectl", "--context=\(set.context ?? "")", "--namespace=\(set.namespace ?? "")", "exec", "-it", p.name, "--", "sh"], title: p.name)) }.buttonStyle(.quiet).fixedSize().accessibilityLabel("Open a shell on \(p.name)")
            }
            logView(p.name, containers: p.containers, restarted: p.restarts > 0)
        }.padding(12).background(Color(t.bg))
    }
    private func logButton(_ name: String, containers: [String]) -> some View {
        Button(logs[name] == nil ? "Show the log" : "Hide the log") { if logs[name] == nil { readLog(name, containers.count > 1 ? containers[0] : "", false) } else { logs[name] = nil } }.buttonStyle(.quiet).fixedSize().accessibilityLabel("\(logs[name] == nil ? "Show the log" : "Hide the log") of \(name)")
    }
    @ViewBuilder private func logView(_ name: String, containers: [String], restarted: Bool) -> some View {
        if let log = logs[name] {
            if containers.count > 1 { Drop(label: "Container", options: containers.map { ($0, $0) }, value: log.container) { readLog(name, $0, log.before) }.frame(maxWidth: 280) }
            if restarted { Check(label: "Before its last restart", on: log.before) { readLog(name, log.container, $0) } }
            if log.bad { Outcome(log.text, bad: true) } else if log.text.isEmpty { Hint("Reading the log") } else { LogBox(text: log.text, title: "Send the log of \(name)", say: "This is the log of \(name). Tell me what is wrong.", folder: place.folder) }
        }
    }
    private func readLog(_ name: String, _ container: String, _ before: Bool) {
        logs[name] = PodLog(container: container, before: before)
        struct Answer: Decodable { @L var text: String }
        var more = ["name": name]
        if !container.isEmpty { more["container"] = container }
        if before { more["before"] = "1" }
        Task {
            var log = PodLog(container: container, before: before)
            do { log.text = try await store.api?.get(Answer.self, "/dev/podlog" + query(more)).text ?? "" } catch { log.text = error.localizedDescription; log.bad = true }
            if logs[name]?.container == container && logs[name]?.before == before { logs[name] = log }
        }
    }
}
