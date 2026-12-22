import Foundation

struct MacVersion: Comparable, CustomStringConvertible {
    private let parts: [Int]

    init?(_ value: String) {
        let fields = value.split(separator: ".", omittingEmptySubsequences: false)
        guard fields.count == 3 else { return nil }
        let numbers = fields.compactMap { Int($0) }
        guard numbers.count == 3, numbers.allSatisfy({ $0 >= 0 }),
              numbers.map(String.init).joined(separator: ".") == value else { return nil }
        parts = numbers
    }

    var description: String { parts.map(String.init).joined(separator: ".") }
    static func < (lhs: Self, rhs: Self) -> Bool { lhs.parts.lexicographicallyPrecedes(rhs.parts) }
}

struct GitHubRelease: Decodable {
    struct Asset: Decodable {
        let name: String
        let browser_download_url: String
        let state: String
        let size: Int
    }
    let tag_name: String
    let draft: Bool
    let prerelease: Bool
    let assets: [Asset]
    let body: String?
}

struct MacUpdate {
    static let repo = "hell-soon/audio-player"
    let version: MacVersion
    let dmg: URL
    let feed: URL?

    static func newest(_ releases: [GitHubRelease], current: MacVersion, system: MacVersion,
                       architecture: String, signed: Bool) -> MacUpdate? {
        guard architecture == "arm64" else { return nil }
        return releases.compactMap { release -> MacUpdate? in
            let tag = release.tag_name
            guard !release.draft, !release.prerelease, tag.hasPrefix("macos-v"),
                  let version = MacVersion(String(tag.dropFirst(7))), version > current else { return nil }
            // У первых двух DMG минимум 14.0. Для новых выпусков CI указывает минимум из plist.
            let marker = "Audio-Minimum-macOS: "
            let requirements = (release.body ?? "").components(separatedBy: .newlines).filter { $0.hasPrefix(marker) }
            guard requirements.count <= 1 else { return nil }
            let legacy = ["macos-v0.1.1", "macos-v0.1.2"].contains(tag)
            let minimum = requirements.first.map { String($0.dropFirst(marker.count)) }
            guard let required = MacVersion(minimum ?? (legacy ? "14.0.0" : "")), system >= required else { return nil }
            func asset(_ name: String) -> URL? {
                let expected = "https://github.com/\(repo)/releases/download/\(tag)/\(name)"
                guard release.assets.contains(where: {
                    $0.name == name && $0.browser_download_url == expected && $0.state == "uploaded" && $0.size > 0
                }) else { return nil }
                return URL(string: expected)
            }
            guard let dmg = asset("Audio-arm64.dmg") else { return nil }
            let feed = asset("appcast.xml")
            guard !signed || feed != nil else { return nil }
            return MacUpdate(version: version, dmg: dmg, feed: feed)
        }.max { $0.version < $1.version }
    }
}
