import Foundation

enum AudioNavigation {
    static let home = URL(string: "https://autio-player.vercel.app/")!

    enum Destination: Equatable {
        case audio
        case external
        case blocked
    }

    static func classify(_ url: URL) -> Destination {
        guard url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased(), !host.isEmpty,
              url.user == nil, url.password == nil else { return .blocked }
        if host == home.host, url.port == nil || url.port == 443 { return .audio }
        return .external
    }
}
