import SwiftUI

struct RootView: View {
    @Environment(Store.self) var store
    var body: some View { SceneView().foregroundStyle(Color(store.theme.ink)) }
}
