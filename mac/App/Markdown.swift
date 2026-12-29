import SwiftUI
// Stand-in: the text of agents with its Markdown laid out, see web/prose.js and MAKE in web/talk.js.
struct Prose: View { let text: String; var size: CGFloat = 16; init(_ text: String, size: CGFloat = 16) { self.text = text; self.size = size }; var body: some View { Text(text).font(reading(size)).textSelection(.enabled) } }
