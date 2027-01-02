// Speaking to the front desk: macOS turns the words into text, so it works whichever tool the agent runs in.
import AVFoundation
import Carbon.HIToolbox
import Speech
import SwiftUI

@MainActor @Observable final class Voice {
    enum Stage { case off, starting, on, ending }
    static let one = Voice()
    private(set) var stage = Stage.off
    private(set) var heard = ""
    private(set) var trouble = ""
    var asked = false      // the shortcut was pressed; the form takes it from there
    var startsAfter = true // the agent starts as soon as the user is done speaking
    var keys: Keys? = .usual
    @ObservationIgnored var dropped: () -> Void = {} // puts back what was in the box before
    @ObservationIgnored private var done = ""        // what was said before the last pause
    @ObservationIgnored private var turn = 0
    @ObservationIgnored private var part = 0
    @ObservationIgnored private var engine: AVAudioEngine?
    @ObservationIgnored private var watch: NSObjectProtocol?
    @ObservationIgnored private var task: SFSpeechRecognitionTask?
    @ObservationIgnored private var waiting: CheckedContinuation<Void, Never>?
    @ObservationIgnored private let mic = Mic()

    func start() async {
        guard stage == .off else { return }
        turn += 1
        let mine = turn
        stage = .starting; heard = ""; done = ""; trouble = ""
        #if DEV
        if let words = ProcessInfo.processInfo.environment["AGENT_OFFICE_VOICE"] { stage = .on; heard = words; return }
        #endif
        let may = await Self.allowed()
        guard mine == turn else { return } // cancelled while macOS was asking
        guard may else { return fail("Agent Office may not listen yet. Allow it in System Settings, Privacy & Security, under both Microphone and Speech Recognition.") }
        guard let ear = SFSpeechRecognizer() ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")), ear.isAvailable else { return fail("Speech recognition is not available on this Mac right now.") }
        let engine = AVAudioEngine()
        guard engine.inputNode.outputFormat(forBus: 0).sampleRate > 0 else { return fail("No microphone was found.") }
        self.engine = engine
        listen(ear)
        mic.tap(engine.inputNode)
        do { try engine.start() } catch { return fail("The microphone did not start. \(error.localizedDescription)") }
        stage = .on
        // Headphones switch over when their microphone turns on, and microphones come and go: each time the engine stops and has to start again.
        watch = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { _ in MainActor.assumeIsolated { self.again() } }
    }
    private func again() {
        guard stage == .on, let engine else { return }
        silence()
        guard engine.inputNode.outputFormat(forBus: 0).sampleRate > 0 else { return fail("The microphone is gone. What you said so far is kept.") }
        mic.tap(engine.inputNode)
        do { try engine.start() } catch { fail("The microphone stopped. What you said so far is kept.") }
    }
    // The last words arrive a moment later. False when it was cancelled or went wrong meanwhile.
    func finish() async -> Bool {
        guard stage == .on else { return false }
        let mine = turn
        #if DEV
        if engine == nil { close(); return true }
        #endif
        stage = .ending
        silence()
        mic.request?.endAudio()
        Task { try? await Task.sleep(for: .seconds(3)); if mine == turn, stage == .ending { close() } }
        await withCheckedContinuation { waiting = $0 }
        return mine == turn
    }
    func cancel() { guard stage != .off else { return }; turn += 1; close() }
    func drop() { cancel(); dropped() }

    private static nonisolated func allowed() async -> Bool {
        guard await AVCaptureDevice.requestAccess(for: .audio) else { return false }
        return await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) } }
    }
    // One stretch of speech. After a pause macOS may begin its text anew, so each stretch gets a request of its own.
    private func listen(_ ear: SFSpeechRecognizer) {
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.addsPunctuation = true
        request.taskHint = .dictation
        request.requiresOnDeviceRecognition = ear.supportsOnDeviceRecognition
        mic.request = request
        task?.cancel()
        part += 1
        let mine = part
        task = ear.recognitionTask(with: request) { result, error in // on the main queue
            let words = result?.bestTranscription.formattedString ?? "", over = result.map { $0.isFinal || $0.speechRecognitionMetadata != nil } ?? false
            MainActor.assumeIsolated { if mine == self.part { self.take(words, over, error, ear) } }
        }
    }
    private func take(_ words: String, _ over: Bool, _ error: Error?, _ ear: SFSpeechRecognizer) {
        if !words.isEmpty { heard = spoken(done, words) }
        guard over || error != nil else { return }
        done = heard
        if stage == .ending { return close() }
        if let e = error as NSError?, e.code != 1110 { return fail(e.localizedDescription) } // 1110: nobody spoke for a while
        listen(ear)
    }
    private func fail(_ why: String) { turn += 1; trouble = why; close() }
    private func silence() { engine?.stop(); engine?.inputNode.removeTap(onBus: 0) }
    private func close() {
        if let watch { NotificationCenter.default.removeObserver(watch) }
        watch = nil
        silence(); engine = nil
        part += 1; task?.cancel(); task = nil; mic.request = nil
        stage = .off
        waiting?.resume(); waiting = nil
    }
}
// Hands the sound from the audio thread to whichever request is listening.
private final class Mic: @unchecked Sendable {
    private let lock = NSLock()
    private var now: SFSpeechAudioBufferRecognitionRequest?
    var request: SFSpeechAudioBufferRecognitionRequest? { get { lock.withLock { now } } set { lock.withLock { now = newValue } } }
    func tap(_ node: AVAudioInputNode) { node.installTap(onBus: 0, bufferSize: 1024, format: nil) { [self] sound, _ in request?.append(sound) } }
}

// The shortcut, which works from any app while this one runs. macOS asks no permission for it.
@MainActor final class HotKey {
    static let one = HotKey()
    var press: () -> Void = {}
    private var held: EventHotKeyRef?
    private var heard = false
    // False when macOS or another app keeps these keys for itself.
    @discardableResult func hold(_ keys: Keys?) -> Bool {
        if let held { UnregisterEventHotKey(held) }
        held = nil
        guard let keys else { return true }
        if !heard {
            heard = true
            var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in MainActor.assumeIsolated { HotKey.one.press() }; return noErr }, 1, &kind, nil, nil)
        }
        return RegisterEventHotKey(UInt32(keys.code), UInt32(keys.mods), EventHotKeyID(signature: 0x4147_4F46, id: 1), GetApplicationEventTarget(), 0, &held) == noErr
    }
}
extension Keys {
    // Nil for what would get in the way of typing: two of the four modifier keys, or a function key.
    init?(_ e: NSEvent) {
        let all: [(NSEvent.ModifierFlags, Int, String)] = [(.control, controlKey, "Control"), (.option, optionKey, "Option"), (.shift, shiftKey, "Shift"), (.command, cmdKey, "Command")]
        let mods = all.filter { e.modifierFlags.contains($0.0) }, sign = e.charactersIgnoringModifiers?.unicodeScalars.first?.value ?? 0
        let function = (NSF1FunctionKey...NSF20FunctionKey).contains(Int(sign))
        guard mods.count > 1 || function else { return nil }
        let named = [kVK_Space: "Space", kVK_Return: "Return", kVK_Tab: "Tab", kVK_Delete: "Delete", kVK_ForwardDelete: "Forward Delete", kVK_LeftArrow: "Left", kVK_RightArrow: "Right", kVK_UpArrow: "Up", kVK_DownArrow: "Down", kVK_Home: "Home", kVK_End: "End", kVK_PageUp: "Page Up", kVK_PageDown: "Page Down", kVK_ANSI_KeypadEnter: "Enter"]
        let key = function ? "F\(Int(sign) - NSF1FunctionKey + 1)" : named[Int(e.keyCode)] ?? (e.characters(byApplyingModifiers: []) ?? "").uppercased()
        guard !key.isEmpty else { return nil }
        self.init(code: Int(e.keyCode), mods: mods.reduce(0) { $0 | $1.1 }, label: (mods.map(\.2) + [key]).joined(separator: "+"))
    }
}

struct VoiceSettings: View {
    @Environment(Store.self) var store
    @State private var catcher: Any? // listens for the next keys while the user picks them
    var body: some View {
        let voice = Voice.one
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Button(catcher != nil ? "Press the new keys" : voice.keys?.label ?? "Set a shortcut") { catcher == nil ? pick() : stop() }.buttonStyle(.pixel(catcher != nil ? .on : .plain)).accessibilityLabel("Shortcut to speak: \(catcher != nil ? "press the new keys" : voice.keys?.label ?? "none")")
                if catcher != nil { Button("Cancel", action: stop).buttonStyle(.quiet) } else if voice.keys != nil { Button("Turn off") { set(nil) }.buttonStyle(.quiet) }
            }
            Outcome(store, "voice")
            Check(label: "Start the agent when I am done speaking", hint: "Off, your words stay in the task box, so you can read them first.", on: voice.startsAfter) { voice.startsAfter = $0; store.prefs["voiceStarts", true] = $0 }
        }.field("Speak to the front desk", hint: "Press the shortcut in any app, say the task, and press it again. Or use Speak under the task box. Your Mac turns speech into text itself; only for languages it cannot do alone does the sound go to Apple.")
            .onDisappear(perform: stop)
    }
    private func pick() {
        store.notes["voice"] = nil
        HotKey.one.hold(nil) // else the old keys would never get here
        catcher = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in
            if e.keyCode == kVK_Escape { stop() } else if let keys = Keys(e) { set(keys) } else { store.notes["voice"] = ("Use at least two of Control, Option, Shift and Command with a key, or a function key.", true) }
            return nil
        }
    }
    private func stop() {
        guard let c = catcher else { return }
        NSEvent.removeMonitor(c); catcher = nil
        HotKey.one.hold(Voice.one.keys)
    }
    private func set(_ keys: Keys?) {
        let old = Voice.one.keys
        if let catcher { NSEvent.removeMonitor(catcher) }
        catcher = nil
        guard HotKey.one.hold(keys) else { HotKey.one.hold(old); store.notes["voice"] = ("\(keys?.label ?? "") is taken by macOS or another app. Pick other keys.", true); return }
        Voice.one.keys = keys; store.prefs["voiceKeys", ""] = keys?.text ?? "off"
        store.notes["voice"] = (keys == nil ? "The shortcut is off." : "Saved", false)
    }
}
