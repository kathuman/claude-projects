import SwiftUI

/// World Radio Map for iPhone: the website's own files, packed into the app, with the phone's own player.
@main
struct RadioApp: App {
    var body: some Scene { WindowGroup { Screen().ignoresSafeArea() } }
}

private struct Screen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> RadioController { RadioController() }
    func updateUIViewController(_ c: RadioController, context: Context) {}
}
