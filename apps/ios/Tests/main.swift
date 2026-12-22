import Foundation

let cases: [(String, AudioNavigation.Destination)] = [
    ("https://autio-player.vercel.app/", .audio),
    ("https://autio-player.vercel.app/library", .audio),
    ("https://autio-player.vercel.app:443/login", .audio),
    ("https://autio-player.vercel.app:444/", .external),
    ("https://autio-player.vercel.app.evil.example/", .external),
    ("https://ya.ru/device", .external),
    ("http://autio-player.vercel.app/", .blocked),
    ("file:///private/secret", .blocked),
    ("javascript:alert(1)", .blocked),
    ("https://user:pass@autio-player.vercel.app/", .blocked)
]
for (input, expected) in cases {
    guard let url = URL(string: input), AudioNavigation.classify(url) == expected else {
        fatalError("Unexpected navigation policy: \(input)")
    }
}
print("Passed \(cases.count) navigation cases")
