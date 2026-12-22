import SwiftUI
import UIKit
import Combine
import WebKit
import AVFAudio

@main
struct AudioApp: App {
    var body: some Scene {
        WindowGroup {
            AudioScreen()
        }
    }
}

struct AudioScreen: View {
    @StateObject private var session = WebSession()

    var body: some View {
        ZStack {
            Color(red: 14 / 255, green: 14 / 255, blue: 18 / 255)
                .ignoresSafeArea()

            AudioWebView(session: session)
                .opacity(session.error == nil ? 1 : 0)
                .accessibilityHidden(session.error != nil)

            if session.isLoading && session.error == nil {
                ProgressView()
                    .tint(.white)
                    .allowsHitTesting(false)
            }

            if let error = session.error {
                VStack(spacing: 16) {
                    Image(systemName: "wifi.exclamationmark")
                        .font(.system(size: 40, weight: .light))
                    Text("Не удалось открыть Audio")
                        .font(.title2.bold())
                    Text(error)
                        .font(.callout)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.secondary)
                    Button("Повторить") { session.loadHome() }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(red: 0.64, green: 0.55, blue: 0.95))
                }
                .foregroundStyle(.white)
                .padding(28)
            }
        }
        .preferredColorScheme(.dark)
        .alert("Открыть внешнюю ссылку?", isPresented: $session.confirmExternal) {
            Button("Открыть в Safari") { session.openExternal() }
            Button("Отмена", role: .cancel) { session.pendingURL = nil }
        } message: {
            Text(session.pendingURL?.host ?? "Внешний сайт")
        }
    }
}

@MainActor
final class WebSession: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    @Published var error: String?
    @Published var isLoading = true
    @Published var confirmExternal = false
    var pendingURL: URL?
    let webView: WKWebView

    override init() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaPlaybackAllowsAirPlay = true
        // Do not autoplay when the app launches; the existing player starts after a user tap.
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false

        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 14 / 255, green: 14 / 255, blue: 18 / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        // Category only: WebKit starts the actual media session when the user plays a track.
        // No activation or silent background audio at launch.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        loadHome()
    }

    func loadHome() {
        error = nil
        isLoading = true
        webView.load(URLRequest(url: AudioNavigation.home))
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        isLoading = true
        error = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isLoading = false
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        handle(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handle(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        isLoading = false
        error = "WebKit остановил страницу. Откройте плеер снова."
    }

    private func handle(_ failure: Error) {
        let nsError = failure as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
            isLoading = false
            return
        }
        isLoading = false
        error = "Проверьте интернет и попробуйте ещё раз."
    }

    private func askExternal(_ url: URL) {
        pendingURL = url
        confirmExternal = true
    }

    func openExternal() {
        guard let url = pendingURL else { return }
        pendingURL = nil
        UIApplication.shared.open(url)
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }

        // Subframes are governed by WebKit's ordinary web security policies.
        if let frame = navigationAction.targetFrame, !frame.isMainFrame {
            decisionHandler(.allow)
            return
        }

        switch AudioNavigation.classify(url) {
        case .audio:
            if navigationAction.targetFrame == nil {
                webView.load(navigationAction.request)
                decisionHandler(.cancel)
            } else {
                decisionHandler(.allow)
            }
        case .external:
            decisionHandler(.cancel)
            askExternal(url)
        case .blocked:
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        // Popup navigations are handled in the navigation policy above.
        return nil
    }
}

struct AudioWebView: UIViewRepresentable {
    let session: WebSession

    func makeUIView(context: Context) -> WKWebView { session.webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
