import AppKit
import WebKit

@MainActor
final class AudioApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var status: NSVisualEffectView!
    private var statusText: NSTextField!
    private var retryButton: NSButton!
    private let smoke = CommandLine.arguments.contains("--smoke-test")
    private var smokeFinished = false
    private var mini: MiniPlayer?
    private var updates: AudioUpdates?
    private var mediaBridge: AudioMediaBridge?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = smoke ? .nonPersistent() : .default()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        AudioMediaBridge.configure(configuration)

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.underPageBackgroundColor = NSColor(calibratedRed: 14/255, green: 14/255, blue: 18/255, alpha: 1)

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 800),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Audio"
        window.minSize = NSSize(width: 640, height: 480)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.setFrameAutosaveName(smoke ? "AudioSmokeWindow" : "AudioMainWindow")
        window.collectionBehavior = [.fullScreenPrimary]
        window.backgroundColor = webView.underPageBackgroundColor
        window.tabbingMode = .disallowed

        let container = NSView()
        container.wantsLayer = true
        container.layer?.backgroundColor = window.backgroundColor.cgColor
        window.contentView = container
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor)
        ])

        status = NSVisualEffectView()
        status.material = .hudWindow
        status.blendingMode = .withinWindow
        status.state = .active
        status.wantsLayer = true
        status.layer?.cornerRadius = 18
        status.layer?.masksToBounds = true
        status.translatesAutoresizingMaskIntoConstraints = false
        statusText = NSTextField(wrappingLabelWithString: "Загружаем Audio…")
        statusText.alignment = .center
        statusText.font = .systemFont(ofSize: 16, weight: .medium)
        statusText.maximumNumberOfLines = 3
        retryButton = NSButton(title: "Повторить", target: self, action: #selector(retry))
        retryButton.bezelStyle = .rounded
        retryButton.isHidden = true
        let stack = NSStackView(views: [statusText, retryButton])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        status.addSubview(stack)
        container.addSubview(status)
        NSLayoutConstraint.activate([
            status.centerXAnchor.constraint(equalTo: container.centerXAnchor),
            status.centerYAnchor.constraint(equalTo: container.centerYAnchor),
            status.widthAnchor.constraint(equalToConstant: 306),
            stack.leadingAnchor.constraint(equalTo: status.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: status.trailingAnchor, constant: -20),
            stack.topAnchor.constraint(equalTo: status.topAnchor, constant: 22),
            stack.bottomAnchor.constraint(equalTo: status.bottomAnchor, constant: -22)
        ])
        if !smoke {
            let bridge = AudioMediaBridge(webView: webView)
            mediaBridge = bridge
            let player = MiniPlayer { [weak bridge] action in bridge?.perform(action) }
            mini = player
            bridge.onPresentation = { [weak player] in player?.render($0, artwork: $1) }
            updates = AudioUpdates(window: window)
            updates?.start()
        }
        buildMenus()

        if !smoke {
            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        loadHome()
        if smoke {
            DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [weak self] in
                self?.finishSmoke(false, message: "Timeout while loading Audio")
            }
        }
    }

    private func buildMenus() {
        let mainMenu = NSMenu()
        func item(_ title: String, _ selector: Selector, _ key: String = "",
                  target: AnyObject? = nil, modifiers: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
            let result = NSMenuItem(title: title, action: selector, keyEquivalent: key)
            result.target = target
            result.keyEquivalentModifierMask = modifiers
            return result
        }
        func menu(_ title: String, _ items: [NSMenuItem]) {
            let parent = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            let sub = NSMenu(title: title)
            items.forEach { sub.addItem($0) }
            parent.submenu = sub
            mainMenu.addItem(parent)
        }
        menu("Audio", [
            item("Об Audio", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), target: NSApp),
            .separator(),
            item("Мини-плеер", #selector(toggleMini), "m", target: self, modifiers: [.command, .shift]),
            item("Проверить обновления…", #selector(checkUpdates), target: self),
            .separator(),
            item("Скрыть Audio", #selector(NSApplication.hide(_:)), "h", target: NSApp),
            item("Выйти из Audio", #selector(NSApplication.terminate(_:)), "q", target: NSApp)
        ])
        menu("Правка", [
            item("Вырезать", #selector(NSText.cut(_:)), "x"),
            item("Копировать", #selector(NSText.copy(_:)), "c"),
            item("Вставить", #selector(NSText.paste(_:)), "v"),
            item("Выделить всё", #selector(NSText.selectAll(_:)), "a")
        ])
        menu("Плеер", [
            item("Назад", #selector(back), "[", target: self),
            item("Вперёд", #selector(forward), "]", target: self),
            item("Обновить", #selector(reload), "r", target: self),
            item("Главная", #selector(loadHome), "l", target: self, modifiers: [.command, .shift]),
            .separator(),
            item("Предыдущий трек", #selector(previousTrack), target: self),
            item("Воспроизведение / пауза", #selector(toggleTrack), target: self),
            item("Следующий трек", #selector(nextTrack), target: self)
        ])
        menu("Окно", [
            item("Свернуть", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Закрыть окно", #selector(NSWindow.performClose(_:)), "w"),
            item("Полноэкранный режим", #selector(NSWindow.toggleFullScreen(_:)), "f", modifiers: [.command, .control])
        ])
        NSApp.mainMenu = mainMenu
    }

    @objc private func loadHome() {
        showLoading()
        webView.load(URLRequest(url: AudioNavigation.home))
    }
    @objc private func toggleMini() { mini?.toggle() }
    @objc private func checkUpdates() { updates?.check(manual: true) }
    @objc private func previousTrack() { _ = mediaBridge?.perform("previoustrack") }
    @objc private func toggleTrack() { _ = mediaBridge?.perform("toggle") }
    @objc private func nextTrack() { _ = mediaBridge?.perform("nexttrack") }
    @objc private func back() { if webView.canGoBack { webView.goBack() } }
    @objc private func forward() { if webView.canGoForward { webView.goForward() } }
    @objc private func reload() { webView.reload() }
    @objc private func retry() {
        showLoading()
        if webView.url.map(AudioNavigation.classify) == .audio { webView.reload() }
        else { loadHome() }
    }

    private func showLoading() {
        statusText.stringValue = "Загружаем Audio…"
        retryButton.isHidden = true
        status.isHidden = false
    }

    private func showError() {
        statusText.stringValue = "Не удалось открыть Audio. Проверь интернет."
        retryButton.isHidden = false
        status.isHidden = false
    }

    private func askExternal(_ url: URL) {
        guard !smoke else { finishSmoke(false, message: "Unexpected external navigation"); return }
        let alert = NSAlert()
        alert.messageText = "Открыть внешнюю ссылку?"
        alert.informativeText = url.host ?? "Внешний сайт"
        alert.addButton(withTitle: "Открыть в браузере")
        alert.addButton(withTitle: "Отмена")
        alert.beginSheetModal(for: window) { response in
            if response == .alertFirstButtonReturn { NSWorkspace.shared.open(url) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if let frame = navigationAction.targetFrame, !frame.isMainFrame {
            decisionHandler(.allow)
            return
        }
        switch AudioNavigation.classify(url) {
        case .audio:
            if navigationAction.targetFrame == nil {
                decisionHandler(.cancel)
                webView.load(navigationAction.request)
            } else { decisionHandler(.allow) }
        case .external:
            decisionHandler(.cancel)
            status.isHidden = true
            askExternal(url)
        case .blocked:
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        status.isHidden = true
        guard smoke else { mediaBridge?.refresh(); return }
        webView.evaluateJavaScript("({path: location.pathname, title: document.title, mediaSession: 'mediaSession' in navigator, encryptedMedia: 'requestMediaKeySystemAccess' in navigator, bridge: typeof window.__audioMacMedia?.dispatch === 'function', body: document.body.innerText.length})") { value, error in
            guard let info = value as? [String: Any],
                  let title = info["title"] as? String, !title.isEmpty,
                  let body = info["body"] as? Int, body > 0, info["bridge"] as? Bool == true, error == nil else {
                self.finishSmoke(false, message: "No usable page content"); return
            }
            let fixture = """
              (() => {
                const bridge = window.__audioMacMedia;
                const session = navigator.mediaSession;
                const calls = [];
                for (const action of ['play', 'pause', 'nexttrack', 'previoustrack']) {
                  try { session.setActionHandler(action, event => calls.push(event.action)); } catch {}
                }
                session.metadata = new MediaMetadata({title:'Local fixture', artist:'Test'});
                const snapshot = bridge.snapshot();
                const next = bridge.dispatch('nexttrack');
                const previous = bridge.dispatch('previoustrack');
                const toggle = bridge.dispatch('toggle');
                session.metadata = null;
                for (const action of ['play','pause','nexttrack','previoustrack']) {
                  try { session.setActionHandler(action,null); } catch {}
                }
                return snapshot?.title === 'Local fixture' && next && previous && toggle &&
                  calls.join(',') === 'nexttrack,previoustrack,play';
              })()
              """
            webView.evaluateJavaScript(fixture) { value, error in
                let passed = (value as? Bool) == true && error == nil
                self.finishSmoke(passed, message: passed
                    ? "Loaded real Audio login; WebKit native next/previous/play callback fixture passed"
                    : "WebKit media callback fixture failed")
            }
        }
    }

    private func handleFailure(_ error: Error) {
        let err = error as NSError
        if err.domain == NSURLErrorDomain && err.code == NSURLErrorCancelled { return }
        mediaBridge?.clear()
        showError()
        if smoke { finishSmoke(false, message: "Navigation error \(err.domain) \(err.code)") }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { handleFailure(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { handleFailure(error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        mediaBridge?.clear()
        showError()
        if smoke { finishSmoke(false, message: "Web content process terminated") }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        return true
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        // Keep the same player and queue in memory; Cmd+Q is the explicit quit action.
        sender.orderOut(nil)
        return false
    }

    private func finishSmoke(_ passed: Bool, message: String) {
        guard !smokeFinished else { return }
        smokeFinished = true
        print(message)
        exit(passed ? 0 : 1)
    }
}

@main
struct AudioEntryPoint {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        let delegate = AudioApp()
        app.delegate = delegate
        app.setActivationPolicy(CommandLine.arguments.contains("--smoke-test") ? .accessory : .regular)
        app.run()
    }
}
