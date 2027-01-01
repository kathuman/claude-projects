import AVFoundation
import os

let log = Logger(subsystem: "com.kathuman.worldradiomap", category: "radio")

/// Plays one station. iOS freezes the web page while the phone is locked, so waiting, giving up and reconnecting are timed here. Main thread only.
final class Player {
    var tell: (_ id: Int, _ what: String, _ why: String) -> Void = { _, _, _ in }
    private(set) var wanted = false
    private let av = AVPlayer()
    private var id = 0, url: URL?, played = false, again = 0, cutOff = false
    private var watch: [NSKeyValueObservation] = [], itemWatch: NSKeyValueObservation?, alarm: Timer?
    private var tests: [Int: (AVPlayer, NSKeyValueObservation, Timer)] = [:]
    /// Called when a phone call or the like has ended and the radio may go on.
    var goOn: () -> Void = {}

    init() {
        av.allowsExternalPlayback = false                               // AirPlay as sound, not as a video
        watch.append(av.observe(\.timeControlStatus) { [weak self] _, _ in DispatchQueue.main.async { self?.changed() } })
        let c = NotificationCenter.default
        for n in [Notification.Name.AVPlayerItemDidPlayToEndTime, .AVPlayerItemFailedToPlayToEndTime] {
            c.addObserver(forName: n, object: nil, queue: .main) { [weak self] m in
                guard let self, let i = m.object as? AVPlayerItem, i === self.av.currentItem else { return }
                self.lost("the stream ended")
            }
        }
        c.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] m in
            guard let self, let raw = m.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
            if AVAudioSession.InterruptionType(rawValue: raw) == .began { if self.wanted { self.cutOff = true; self.pausedOutside() } }
            else {
                let o = AVAudioSession.InterruptionOptions(rawValue: m.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
                if self.cutOff, o.contains(.shouldResume) { self.goOn() }
                self.cutOff = false
            }
        }
    }

    var volume: Float { get { av.volume } set { av.volume = newValue } }
    var position: Double { av.currentTime().seconds }
    var sounding: Bool { av.timeControlStatus == .playing }

    func play(_ n: Int, _ address: String) {
        stop()
        id = n
        guard let u = URL(string: address), Self.allowed(u) else { tell(n, "error", "not a public address"); return }
        url = u; wanted = true; played = false; again = 0
        do { let s = AVAudioSession.sharedInstance(); try s.setCategory(.playback); try s.setActive(true) } catch { log.warning("audio session: \(error.localizedDescription, privacy: .public)") }
        start()
    }

    func stop() {
        wanted = false; cutOff = false
        alarm?.invalidate(); alarm = nil; itemWatch = nil
        av.pause(); av.replaceCurrentItem(with: nil)
    }

    private func start() {
        guard let url else { return }
        let item = AVPlayerItem(url: url)
        itemWatch = item.observe(\.status) { [weak self, weak item] _, _ in
            DispatchQueue.main.async { if let self, let item, item === self.av.currentItem, item.status == .failed { self.lost(item.error?.localizedDescription ?? "failed") } }
        }
        av.replaceCurrentItem(with: item)
        av.play()
        patience(15)
    }

    /// Gives up on silence after a while.
    private func patience(_ s: TimeInterval) {
        alarm?.invalidate()
        alarm = Timer.scheduledTimer(withTimeInterval: s, repeats: false) { [weak self] _ in self?.lost("no sound after \(Int(s)) s") }
    }

    private func changed() {
        guard wanted else { return }
        switch av.timeControlStatus {
        case .playing:
            alarm?.invalidate()
            alarm = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in self?.again = 0 }   // steady again
            played = true; tell(id, "playing", "")
        case .waitingToPlayAtSpecifiedRate:
            if played { tell(id, "waiting", ""); patience(12) }
        default:                                                        // the headphones came out, unless the stream is just being restarted
            let item = av.currentItem
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
                guard let self, self.wanted, self.played, item != nil, self.av.currentItem === item, self.av.timeControlStatus == .paused, item?.status != .failed else { return }
                self.pausedOutside()
            }
        }
    }

    private func pausedOutside() { let n = id, c = cutOff; stop(); cutOff = c; tell(n, "paused", "") }

    /// A station that was playing gets three more tries; one that never played is the page's to judge.
    private func lost(_ why: String) {
        guard wanted else { return }
        log.info("lost: \(why, privacy: .public), played \(self.played), again \(self.again)")
        if played, again < 3 { again += 1; tell(id, "waiting", ""); start(); return }
        let n = id; stop(); tell(n, "error", why)
    }

    /// Does this address answer with sound? For "Test again".
    func probe(_ n: Int, _ address: String, _ done: @escaping (Bool) -> Void) {
        guard let u = URL(string: address), Self.allowed(u) else { done(false); return }
        let p = AVPlayer(playerItem: AVPlayerItem(url: u)); p.isMuted = true
        let end: (Bool) -> Void = { [weak self] fine in
            guard let t = self?.tests.removeValue(forKey: n) else { return }
            t.2.invalidate(); p.pause(); p.replaceCurrentItem(with: nil); done(fine)
        }
        let o = p.observe(\.currentItem!.status) { p, _ in
            DispatchQueue.main.async { if p.currentItem?.status == .readyToPlay { end(true) } else if p.currentItem?.status == .failed { end(false) } }
        }
        tests[n] = (p, o, Timer.scheduledTimer(withTimeInterval: 12, repeats: false) { _ in end(false) })
    }

    /// Anyone can add a station to the directory. One that points at the phone itself or into the home network is refused.
    static func allowed(_ u: URL) -> Bool {
        guard let s = u.scheme?.lowercased(), s == "http" || s == "https", u.user == nil, u.password == nil, var h = u.host?.lowercased(), !h.isEmpty else { return false }
        if h.hasSuffix(".") { h.removeLast() }
        if h.contains(":") { return false }                             // a bare IPv6 address
        var a = in_addr()
        if inet_aton(h, &a) != 0 {                                      // also catches 127.1 and 2130706433
            let n = UInt32(bigEndian: a.s_addr), b = n >> 24, c = n >> 16 & 255
            return !(b == 0 || b == 10 || b == 127 || b >= 224 || (b == 172 && (16...31).contains(c)) || (b == 192 && c == 168) || (b == 169 && c == 254) || (b == 100 && (64...127).contains(c)) || (b == 198 && (18...19).contains(c)))
        }
        return h.contains(".") && !["local", "localhost", "internal", "lan", "home", "arpa", "corp", "intranet"].contains(h.split(separator: ".").last.map(String.init) ?? "")
    }
}
