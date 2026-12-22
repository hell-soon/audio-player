import AppKit
#if AUDIO_SPARKLE
import Sparkle
#endif

@MainActor
final class AudioUpdates: NSObject {
    private weak var window: NSWindow?
    private var timer: Timer?
    private var checking = false
    private var manualRequested = false
    private var shown: MacVersion?
    #if AUDIO_SPARKLE
    private var controller: SPUStandardUpdaterController?
    fileprivate var candidate: MacUpdate?
    private let signed = true
    #else
    private let signed = false
    #endif

    init(window: NSWindow) { self.window = window }

    func start() {
        check(manual: false)
        let timer = Timer.scheduledTimer(withTimeInterval: 6 * 3600, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.check(manual: false) }
        }
        timer.tolerance = 600
        self.timer = timer
    }

    func check(manual: Bool) {
        manualRequested = manualRequested || manual
        guard !checking else { return }
        checking = true
        Task {
            defer { checking = false; manualRequested = false }
            do {
                guard let update = try await lookup() else {
                    if manualRequested { message("Нет доступных обновлений", "Новых совместимых выпусков для этого канала нет.") }
                    return
                }
                guard manualRequested || shown != update.version else { return }
                #if AUDIO_SPARKLE
                guard controller?.updater.sessionInProgress != true else { return }
                candidate = update
                if controller == nil {
                    let c = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil)
                    try c.updater.start()
                    controller = c
                }
                if manualRequested { controller?.checkForUpdates(nil) }
                else { controller?.updater.checkForUpdatesInBackground() }
                #else
                guard let window, window.attachedSheet == nil else { return }
                shown = update.version
                message("Доступна Audio \(update.version)", "Скачать DMG для Apple Silicon с GitHub? Установите его вручную, когда закончите слушать. Текущий плеер продолжит работу.", url: update.dmg)
                #endif
            } catch {
                if manualRequested { message("Не удалось проверить обновления", "Проверьте подключение и повторите попытку позже.") }
            }
        }
    }

    private func lookup() async throws -> MacUpdate? {
        #if arch(arm64)
        let arch = "arm64"
        #else
        let arch = "unsupported"
        #endif
        let os = ProcessInfo.processInfo.operatingSystemVersion
        guard let system = MacVersion("\(os.majorVersion).\(os.minorVersion).\(os.patchVersion)"),
              let value = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let version = MacVersion(value) else { throw URLError(.cannotParseResponse) }
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        var releases = [GitHubRelease]()
        for page in 1...5 {
            let url = URL(string: "https://api.github.com/repos/\(MacUpdate.repo)/releases?per_page=100&page=\(page)")!
            var request = URLRequest(url: url, timeoutInterval: 15)
            request.setValue("Audio-macOS/\(version)", forHTTPHeaderField: "User-Agent")
            let (data, response) = try await session.data(for: request)
            guard response.url == url, (response as? HTTPURLResponse)?.statusCode == 200,
                  data.count <= 8_000_000 else { throw URLError(.badServerResponse) }
            let batch = try JSONDecoder().decode([GitHubRelease].self, from: data)
            releases += batch
            if batch.count < 100 { break }
        }
        return MacUpdate.newest(releases, current: version, system: system, architecture: arch, signed: signed)
    }

    private func message(_ title: String, _ detail: String, url: URL? = nil) {
        guard let window, window.attachedSheet == nil else { return }
        if manualRequested { window.makeKeyAndOrderFront(nil) }
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = detail
        if url != nil {
            alert.addButton(withTitle: "Скачать DMG")
            alert.addButton(withTitle: "Позже")
        }
        alert.beginSheetModal(for: window) { response in
            if response == .alertFirstButtonReturn, let url { NSWorkspace.shared.open(url) }
        }
    }
}

#if AUDIO_SPARKLE
extension AudioUpdates: SPUUpdaterDelegate {
    func feedURLString(for updater: SPUUpdater) -> String? { candidate?.feed?.absoluteString }

    func updater(_ updater: SPUUpdater, shouldProceedWithUpdate item: SUAppcastItem,
                 updateCheck: SPUUpdateCheck) throws {
        guard let candidate, item.fileURL == candidate.dmg,
              item.displayVersionString == candidate.version.description,
              let build = Int(item.versionString),
              let running = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
              let installed = Int(running), build > installed else { throw URLError(.badServerResponse) }
    }
}
#endif
