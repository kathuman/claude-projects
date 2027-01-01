import AVKit
import MediaPlayer
import UIKit
import WebKit

/// Shows the page and connects it to the phone: player, lock screen, speakers, files, links.
final class RadioController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private static let site = "https://kathuman.github.io/claude-projects/world-radio-map/"
    private let player = Player(), route = AVRoutePickerView()
    private var web: WKWebView!
    private var sleeper: Timer?, gone = false, left = 0.0
    private let keptFile = URL.applicationSupportDirectory.appendingPathComponent("saved.json")

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 10 / 255, green: 47 / 255, blue: 82 / 255, alpha: 1)
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(PackedFiles(), forURLScheme: PackedFiles.scheme)
        c.userContentController.add(self, name: "radio")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self; web.uiDelegate = self
        web.isOpaque = false; web.backgroundColor = .clear
        web.scrollView.bounces = false; web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        route.alpha = 0.01; route.isUserInteractionEnabled = false; route.isAccessibilityElement = false
        for v in [route, web!] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        let s = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: s.topAnchor), web.bottomAnchor.constraint(equalTo: s.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: s.leadingAnchor), web.trailingAnchor.constraint(equalTo: s.trailingAnchor),
            route.centerXAnchor.constraint(equalTo: s.centerXAnchor), route.bottomAnchor.constraint(equalTo: s.bottomAnchor),
            route.widthAnchor.constraint(equalToConstant: 44), route.heightAnchor.constraint(equalToConstant: 44)])

        player.tell = { [weak self] id, what, why in
            log.info("player: \(what, privacy: .public) \(why, privacy: .public)")
            self?.call("RadioIPhone.heard", id, what, why)
        }
        player.goOn = { [weak self] in self?.page("toggle") }
        lockScreen()
        let n = NotificationCenter.default
        n.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.wentAway() }
        n.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in self?.cameBack() }
        open()
    }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    private func open() {
        gone = false
        let u = web.configuration.userContentController
        u.removeAllUserScripts()
        let kept = (try? String(contentsOf: keptFile, encoding: .utf8)) ?? ""
        let bridge = (try? String(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("web/bridge.js"), encoding: .utf8)) ?? ""
        u.addUserScript(WKUserScript(source: "window.RADIO_KEPT=\(Self.js(kept));\n" + bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.load(URLRequest(url: PackedFiles.home))
    }

    // MARK: to the page

    private static func js(_ v: Any) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: [v]), let s = String(data: d, encoding: .utf8) else { return "null" }
        return String(s.dropFirst().dropLast())
    }
    private func call(_ function: String, _ values: Any...) {
        web.evaluateJavaScript("\(function)(\(values.map(Self.js).joined(separator: ",")));0") { _, e in
            if let e { log.warning("page: \(function, privacy: .public): \(e.localizedDescription, privacy: .public)") }
        }
    }
    /// One of the page's own actions: toggle, stop, next or prev. If iOS has closed the page in the meantime, it starts again and plays on.
    private func page(_ action: String) { if gone { open() } else { call("radioApp." + action) } }

    // MARK: from the page

    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == PackedFiles.scheme,
              let b = m.body as? [String: Any], let what = b["do"] as? String else { return }
        let text = b["text"] as? String ?? "", id = b["id"] as? Int ?? 0, url = b["url"] as? String ?? ""
        switch what {
        case "play": player.play(id, url)
        case "stop": player.stop()
        case "volume": player.volume = Float(b["v"] as? Double ?? 1)
        case "probe": player.probe(id, url) { [weak self] fine in self?.call("RadioIPhone.probed", id, fine) }
        case "state": nowPlaying(b["state"] as? String ?? "", b["name"] as? String ?? "", b["place"] as? String ?? "")
        case "keep":
            try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
            try? Data(text.utf8).write(to: keptFile, options: .atomic)
        case "sleep": sleep(b["minutes"] as? Double ?? 0)
        case "share": show(UIActivityViewController(activityItems: [text], applicationActivities: nil))
        case "save":
            let f = FileManager.default.temporaryDirectory.appendingPathComponent("world-radio-backup.json")
            guard (try? Data(text.utf8).write(to: f, options: .atomic)) != nil else { return }
            show(UIDocumentPickerViewController(forExporting: [f], asCopy: true))
        case "output": (route.subviews.first { $0 is UIButton } as? UIButton)?.sendActions(for: .touchUpInside)   // iOS's own list: this phone, AirPlay, Bluetooth
        case "ready": if player.wanted { page("toggle") }               // the page was restarted while the radio played on
        case "log": log.info("page: \(text, privacy: .public)")
        default: break
        }
    }

    private func sleep(_ minutes: Double) {                             // timed here: the page's own clock stops when the phone is locked
        sleeper?.invalidate(); sleeper = nil
        guard minutes > 0 else { return }
        sleeper = Timer.scheduledTimer(withTimeInterval: minutes * 60, repeats: false) { [weak self] _ in self?.player.stop(); self?.page("asleep") }
    }
    private func show(_ c: UIViewController) {
        c.popoverPresentationController?.sourceView = view
        (presentedViewController ?? self).present(c, animated: true)
    }

    // MARK: lock screen and control centre

    private func lockScreen() {
        let r = MPRemoteCommandCenter.shared()
        for (command, action) in [(r.playCommand, "toggle"), (r.pauseCommand, "stop"), (r.stopCommand, "stop"), (r.togglePlayPauseCommand, "toggle"), (r.nextTrackCommand, "next"), (r.previousTrackCommand, "prev")] {
            command.addTarget { [weak self] _ in self?.pressed(action); return .success }
        }
    }
    private func pressed(_ action: String) { if action == "stop" { player.stop() }; page(action) }

    private func nowPlaying(_ state: String, _ name: String, _ place: String) {
        log.info("state: \(state, privacy: .public) \(name, privacy: .public)")
        var i: [String: Any] = [MPMediaItemPropertyTitle: name, MPMediaItemPropertyArtist: state == "wait" ? "Tuning in…" : place,
                                MPNowPlayingInfoPropertyIsLiveStream: true, MPNowPlayingInfoPropertyPlaybackRate: state == "live" ? 1.0 : 0.0]
        if let g = UIImage(named: "Globe") { i[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: g.size) { _ in g } }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = name.isEmpty ? nil : i
    }

    // MARK: leaving and coming back

    private func wentAway() {
        left = player.position
        log.info("away: playing \(self.player.sounding), position \(self.left)")
        #if DEBUG                                                       // the test presses "next" on a locked phone
        if ProcessInfo.processInfo.environment["RADIO_TEST_NEXT"] != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [weak self] in
                guard let self else { return }
                log.info("still away: playing \(self.player.sounding), played for \(self.player.position - self.left) s; pressing next")
                self.pressed("next")
            }
        }
        #endif
    }
    private func cameBack() {
        log.info("back: playing \(self.player.sounding), position \(self.player.position)")
        if gone { open() }
    }

    // MARK: pages and links

    /// iOS may close the page to free memory. The radio plays on; the page returns when it is needed.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        log.warning("page process gone")
        gone = true
        if UIApplication.shared.applicationState != .background { open() }
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url, a.targetFrame?.isMainFrame ?? true else { done(.allow); return }
        if u == PackedFiles.home { done(.allow); return }
        outside(u); done(.cancel)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { outside(u) }
        return nil
    }
    private func outside(_ u: URL) {                                    // links open in the browser, so the radio plays on
        var to = u
        if u.scheme == PackedFiles.scheme { to = URL(string: Self.site + u.path.drop { $0 == "/" } + (u.fragment.map { "#" + $0 } ?? "")) ?? u }
        guard ["http", "https", "mailto", "sms"].contains(to.scheme?.lowercased() ?? "") else { return }
        UIApplication.shared.open(to)
    }
}
