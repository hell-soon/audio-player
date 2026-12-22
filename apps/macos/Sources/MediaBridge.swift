import AppKit
import WebKit
import MediaPlayer

struct AudioTrackSnapshot: Codable, Equatable {
    let title: String
    let artist: String
    let album: String
    let playing: Bool
    let duration: Double
    let position: Double
    let actions: [String]
    let artwork: String?
}

private func eventCode(_ string: String) -> UInt32 {
    string.utf8.reduce(0) { ($0 << 8) | UInt32($1) }
}

@MainActor
final class AudioMediaBridge: NSObject {
    private weak var webView: WKWebView?
    private var current: AudioTrackSnapshot?
    var onPresentation: ((AudioTrackSnapshot?, NSImage?) -> Void)?
    private var artworkImage: NSImage?
    private var refreshTimer: Timer?
    private var refreshing = false
    private var lastUpdate: Date = .distantPast
    private var previousArtwork: String?
    private var imageArtwork: MPMediaItemArtwork?
    private var remoteTargets: [(MPRemoteCommand, Any)] = []
    private var publishedPlaying: Bool?
    private var publishedTitle: String?

    static func configure(_ config: WKWebViewConfiguration) {
        guard let url = Bundle.main.url(forResource: "MediaBridge", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8) else { return }
        config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    init(webView: WKWebView) {
        self.webView = webView
        super.init()
        setupCommands()
        let manager = NSAppleEventManager.shared()
        for event in ["Stat", "Prev", "Next", "PlPs"] {
            manager.setEventHandler(self, andSelector: #selector(onAppleEvent(_:reply:)), forEventClass: eventCode("AudO"), andEventID: eventCode(event))
        }
        let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
            DispatchQueue.main.async { self?.refresh() }
        }
        RunLoop.main.add(timer, forMode: .common)
        refreshTimer = timer
    }

    private var canControl: Bool {
        current != nil && Date().timeIntervalSince(lastUpdate) < 5 &&
        webView?.url.map(AudioNavigation.classify) == .audio
    }

    private func setupCommands() {
        let center = MPRemoteCommandCenter.shared()
        let mapping: [(MPRemoteCommand, String)] = [
            (center.playCommand, "play"), (center.pauseCommand, "pause"),
            (center.togglePlayPauseCommand, "toggle"),
            (center.nextTrackCommand, "nexttrack"), (center.previousTrackCommand, "previoustrack")
        ]
        for (command, action) in mapping {
            command.isEnabled = false
            let target = command.addTarget { [weak self] _ in
                DispatchQueue.main.async { _ = self?.perform(action) }
                return .success
            }
            remoteTargets.append((command, target))
        }
        center.seekForwardCommand.isEnabled = false
        center.seekBackwardCommand.isEnabled = false
    }

    @discardableResult
    func perform(_ action: String) -> Bool {
        guard canControl, let webView, let current else { return false }
        let resolved = action == "toggle" ? (current.playing ? "pause" : "play") : action
        guard ["play", "pause", "nexttrack", "previoustrack"].contains(resolved),
              current.actions.contains(resolved) else { return false }
        // action is a fixed allowlisted literal. The page has no privileged native bridge.
        webView.evaluateJavaScript("window.__audioMacMedia?.dispatch('\(action)') === true") { [weak self] _, _ in
            self?.refresh()
        }
        return true
    }

    func refresh() {
        guard let webView, webView.url.map(AudioNavigation.classify) == .audio else { clear(); return }
        if refreshing {
            if Date().timeIntervalSince(lastUpdate) >= 5 { clear() }
            return
        }
        refreshing = true
        webView.evaluateJavaScript("JSON.stringify(window.__audioMacMedia?.snapshot() ?? null)") { [weak self] value, error in
            guard let self else { return }
            self.refreshing = false
            guard error == nil, let string = value as? String, let data = string.data(using: .utf8),
                  data.count <= 512_000, let track = try? JSONDecoder().decode(AudioTrackSnapshot.self, from: data),
                  !track.title.isEmpty, track.duration.isFinite, track.position.isFinite,
                  track.duration >= 0, track.position >= 0 else { self.clear(); return }
            self.lastUpdate = Date()
            let old = self.current
            self.current = track
            self.publish(track)
            if old?.title != track.title || old?.artist != track.artist || old?.playing != track.playing ||
                old?.actions != track.actions || old?.artwork != track.artwork {
                self.onPresentation?(track, self.artworkImage)
            }
        }
    }

    private func publish(_ track: AudioTrackSnapshot) {
        let center = MPRemoteCommandCenter.shared()
        center.nextTrackCommand.isEnabled = track.actions.contains("nexttrack")
        center.previousTrackCommand.isEnabled = track.actions.contains("previoustrack")
        center.playCommand.isEnabled = track.actions.contains("play")
        center.pauseCommand.isEnabled = track.actions.contains("pause")
        center.togglePlayPauseCommand.isEnabled = track.actions.contains("play") && track.actions.contains("pause")
        // A paused player must not constantly reclaim Now Playing from another running player.
        let changed = publishedTitle != track.title || publishedPlaying != track.playing || previousArtwork != track.artwork
        guard track.playing || changed else { return }
        if previousArtwork != track.artwork {
            previousArtwork = track.artwork
            artworkImage = nil
            imageArtwork = nil
            if let encoded = track.artwork, encoded.utf8.count < 350_000,
               let bytes = Data(base64Encoded: encoded), let image = NSImage(data: bytes) {
                artworkImage = image
                imageArtwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            }
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: track.title, MPMediaItemPropertyArtist: track.artist,
            MPMediaItemPropertyAlbumTitle: track.album,
            MPNowPlayingInfoPropertyPlaybackRate: track.playing ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: track.position
        ]
        if track.duration > 0 { info[MPMediaItemPropertyPlaybackDuration] = track.duration }
        if let imageArtwork { info[MPMediaItemPropertyArtwork] = imageArtwork }
        let nowPlaying = MPNowPlayingInfoCenter.default()
        nowPlaying.nowPlayingInfo = info
        if publishedPlaying != track.playing {
            nowPlaying.playbackState = track.playing ? .playing : .paused
        }
        publishedPlaying = track.playing
        publishedTitle = track.title
    }

    func clear() {
        guard current != nil || publishedTitle != nil else { return }
        current = nil
        artworkImage = nil
        onPresentation?(nil, nil)
        publishedTitle = nil
        publishedPlaying = nil
        previousArtwork = nil
        imageArtwork = nil
        for (command, _) in remoteTargets { command.isEnabled = false }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        MPNowPlayingInfoCenter.default().playbackState = .stopped
    }

    @objc private func onAppleEvent(_ event: NSAppleEventDescriptor, reply: NSAppleEventDescriptor) {
        let value: String
        switch event.eventID {
        case eventCode("Stat"):
            if canControl, let current, let data = try? JSONEncoder().encode(current), let json = String(data: data, encoding: .utf8) {
                value = json
            } else { value = "null" }
        case eventCode("Prev"): value = perform("previoustrack") ? "ok" : "unavailable"
        case eventCode("Next"): value = perform("nexttrack") ? "ok" : "unavailable"
        case eventCode("PlPs"): value = perform("toggle") ? "ok" : "unavailable"
        default: value = "unavailable"
        }
        reply.setParam(NSAppleEventDescriptor(string: value), forKeyword: AEKeyword(keyDirectObject))
    }
}
