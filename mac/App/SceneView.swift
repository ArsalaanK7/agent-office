import SwiftUI
// Stand-in: the office itself, see web/world.js and web/layout.js.
struct SceneView: View { @Environment(Store.self) var store; var body: some View { Color(store.theme.bg).overlay(Text("Scene")) } }
