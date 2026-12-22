import AppKit

@main
struct NativeTests {
    static func policy() {
        let current = MacVersion("0.1.2")!
        for invalid in ["0.1", "-1.0.0", "1.2.3-rc1", "1.2.3+build", "01.2.3", "1.2.3/..", "1.2.3\n"] {
            precondition(MacVersion(invalid) == nil)
        }
        func release(_ version: String, repo: String = MacUpdate.repo, asset: String = "Audio-arm64.dmg",
                     draft: Bool = false, beta: Bool = false, minimum: String = "14.0.0",
                     signed: Bool = false) -> GitHubRelease {
            let tag = "macos-v" + version
            let assets = ([asset] + (signed ? ["appcast.xml"] : [])).map { name in
                GitHubRelease.Asset(name: name, browser_download_url: "https://github.com/\(repo)/releases/download/\(tag)/\(name)", state: "uploaded", size: 100)
            }
            return GitHubRelease(tag_name: tag, draft: draft, prerelease: beta, assets: assets, body: "Audio-Minimum-macOS: " + minimum)
        }
        func choose(_ input: [GitHubRelease], arch: String = "arm64", signed: Bool = false) -> MacUpdate? {
            MacUpdate.newest(input, current: current, system: MacVersion("26.0.0")!, architecture: arch, signed: signed)
        }
        precondition(choose([release("0.1.1"), release("0.1.2"), release("1.0.0-rc"),
            release("2.0.0", repo: "other/audio"), release("2.1.0", draft: true),
            release("3.0.0", beta: true), release("3.1.0", minimum: "27.0.0"),
            release("3.2.0", asset: "Audio-intel.dmg")]) == nil)
        precondition(choose([release("1.2.3")], arch: "x86_64") == nil)
        precondition(choose([release("1.2.3")], signed: true) == nil)
        precondition(choose([release("0.1.10"), release("0.1.9")])?.version.description == "0.1.10")
        precondition(choose([release("0.2.0", signed: true)], signed: true)?.feed?.lastPathComponent == "appcast.xml")
        let future = release("1.0.0")
        let unknown = GitHubRelease(tag_name: future.tag_name, draft: false, prerelease: false,
                                    assets: future.assets, body: nil)
        precondition(choose([unknown]) == nil)
        print("PASS: release policy")
    }

    @MainActor static func main() throws {
        policy()
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.accessory)
        var calls: [String] = []
        let mini = MiniPlayer { calls.append($0) }
        mini.testButtons()
        precondition(calls.isEmpty)
        let art = NSImage(contentsOfFile: "Resources/AppIcon.png")
        let track = AudioTrackSnapshot(title: "Вечер у моря", artist: "Северный берег", album: "", playing: true,
            duration: 230, position: 42, actions: ["pause", "nexttrack", "previoustrack"], artwork: nil)
        mini.render(track, artwork: art)
        mini.testButtons()
        precondition(calls == ["previoustrack", "toggle", "nexttrack"])
        try mini.capture(".build/mini-light.png", dark: false)
        try mini.capture(".build/mini-dark.png", dark: true)
        mini.render(nil, artwork: nil)
        mini.testButtons()
        precondition(calls.count == 3)
        print("PASS: native panel and synthetic commands")
    }
}
