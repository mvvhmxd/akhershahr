import SwiftUI
#if canImport(UIKit)
import UIKit

/// The system share sheet for an image rendered on demand.
struct ShareSheet: UIViewControllerRepresentable {
    let items: ShareItems

    func makeUIViewController(context: Context) -> UIActivityViewController {
        var activity: [Any] = [items.text, items.link]
        if let image = items.image { activity.insert(image, at: 0) }
        return UIActivityViewController(activityItems: activity, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

#else
struct ShareSheet: View {
    let items: ShareItems
    var body: some View { Text(items.text) }
}
#endif

struct ShareItems: Equatable, Sendable {
    var image: URL?
    var text: String
    var link: URL
}
