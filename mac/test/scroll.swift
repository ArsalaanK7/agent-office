// A trackpad starts to scroll with steps of a few points: the chat must not take them back. Run by scroll.sh.
import AppKit
import SwiftUI

MainActor.assumeIsolated {
    _ = NSApplication.shared
    let place = ListPlace(), v = LongListView(place)
    let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 600, height: 400), styleMask: [.borderless], backing: .buffered, defer: false)
    w.contentView = v
    v.show((0..<100).map(String.init)) { AnyView(Text($0).frame(height: 30)) }
    v.layoutSubtreeIfNeeded()
    RunLoop.main.run(until: Date() + 0.2)
    let clip = v.contentView, bottom = clip.bounds.minY
    @MainActor func step(_ by: CGFloat) { clip.scroll(to: NSPoint(x: 0, y: clip.bounds.minY + by)); v.reflectScrolledClipView(clip) }
    for _ in 0..<10 { step(-3) }
    precondition(bottom - clip.bounds.minY == 30 && !place.end, "small steps up were taken back")
    for _ in 0..<10 { step(3) }
    precondition(place.end, "not back at the end")
    print("ok")
}
