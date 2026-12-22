import AppKit

@MainActor
final class MiniPlayer: NSObject {
    private let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 352, height: 112),
                                styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    private let body = NSView()
    private let cover = NSImageView()
    private let title = NSTextField(labelWithString: "")
    private let artist = NSTextField(labelWithString: "")
    private var buttons: [NSButton] = []
    private let command: (String) -> Void
    private let actions = ["previoustrack", "toggle", "nexttrack"]

    init(command: @escaping (String) -> Void) {
        self.command = command
        super.init()
        panel.title = "Мини-плеер Audio"
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.isReleasedWhenClosed = false
        panel.isMovableByWindowBackground = true
        panel.hidesOnDeactivate = false
        panel.level = .floating
        panel.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        panel.isExcludedFromWindowsMenu = true
        if let screen = NSScreen.main {
            let frame = screen.visibleFrame
            panel.setFrameTopLeftPoint(NSPoint(x: frame.maxX - 376, y: frame.maxY - 24))
        }
        body.frame = NSRect(origin: .zero, size: panel.frame.size)
        body.autoresizingMask = [.width, .height]
        cover.frame = NSRect(x: 14, y: 14, width: 84, height: 84)
        cover.wantsLayer = true
        cover.layer?.cornerRadius = 16
        cover.layer?.masksToBounds = true
        cover.imageScaling = .scaleProportionallyUpOrDown
        body.addSubview(cover)
        for (label, y, size, weight) in [(title, 74, 15, NSFont.Weight.semibold), (artist, 54, 13, .regular)] {
            label.frame = NSRect(x: 112, y: y, width: 196, height: 20)
            label.font = .systemFont(ofSize: CGFloat(size), weight: weight)
            label.lineBreakMode = .byTruncatingTail
            label.maximumNumberOfLines = 1
            body.addSubview(label)
        }
        artist.textColor = .secondaryLabelColor
        for (index, x) in [108, 158, 208, 310].enumerated() {
            let button = NSButton(frame: NSRect(x: x, y: index == 3 ? 74 : 9, width: index == 3 ? 30 : 42, height: index == 3 ? 28 : 40))
            button.isBordered = false
            button.contentTintColor = .labelColor
            button.imagePosition = .imageOnly
            button.tag = index
            button.target = self
            button.action = #selector(click(_:))
            body.addSubview(button)
            buttons.append(button)
        }
        symbol(0, "backward.fill", "Предыдущий трек")
        symbol(2, "forward.fill", "Следующий трек")
        symbol(3, "xmark.circle.fill", "Закрыть мини-плеер")
        buttons[3].contentTintColor = .secondaryLabelColor
        surface()
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(surface),
            name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
        render(nil, artwork: nil)
    }

    @objc private func surface() {
        body.removeFromSuperview()
        let background: NSView
        if NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency {
            let solid = NSBox(frame: body.bounds)
            solid.boxType = .custom
            solid.borderWidth = 0
            solid.cornerRadius = 26
            solid.fillColor = .windowBackgroundColor
            background = solid
        } else if #available(macOS 26.0, *) {
            let glass = NSGlassEffectView(frame: body.bounds)
            glass.style = .regular
            glass.cornerRadius = 26
            glass.contentView = body
            panel.contentView = glass
            return
        } else {
            let blur = NSVisualEffectView(frame: body.bounds)
            blur.material = .hudWindow
            blur.blendingMode = .behindWindow
            blur.state = .active
            blur.wantsLayer = true
            blur.layer?.cornerRadius = 26
            blur.layer?.masksToBounds = true
            background = blur
        }
        background.addSubview(body)
        panel.contentView = background
    }

    private func symbol(_ index: Int, _ name: String, _ label: String) {
        let b = buttons[index]
        b.image = NSImage(systemSymbolName: name, accessibilityDescription: label)?
            .withSymbolConfiguration(.init(pointSize: index == 1 ? 25 : 17, weight: .medium))
        b.toolTip = label
        b.setAccessibilityLabel(label)
    }

    @objc private func click(_ sender: NSButton) {
        if sender.tag == 3 { panel.orderOut(nil) }
        else { command(actions[sender.tag]) }
    }

    func toggle() {
        if panel.isVisible { panel.orderOut(nil); return }
        panel.alphaValue = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 1 : 0
        panel.orderFront(nil)
        NSAnimationContext.runAnimationGroup { context in
            context.duration = panel.alphaValue == 1 ? 0 : 0.18
            panel.animator().alphaValue = 1
        }
    }

    func render(_ track: AudioTrackSnapshot?, artwork: NSImage?) {
        let text = track?.title ?? "Сейчас тихо"
        let subtitle = track?.artist ?? "Выберите трек в Audio"
        if title.stringValue != text || artist.stringValue != subtitle {
            if panel.isVisible && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
                for view in [cover, title, artist] as [NSView] {
                    view.wantsLayer = true
                    let fade = CATransition()
                    fade.type = .fade
                    fade.duration = 0.18
                    view.layer?.add(fade, forKey: "track")
                }
            }
            title.stringValue = text
            artist.stringValue = subtitle
            title.toolTip = text
            artist.toolTip = subtitle
        }
        cover.image = artwork ?? NSApp.applicationIconImage
        let playing = track?.playing == true
        symbol(1, playing ? "pause.fill" : "play.fill", playing ? "Пауза" : "Воспроизвести")
        for (index, action) in actions.enumerated() {
            let key = action == "toggle" ? (playing ? "pause" : "play") : action
            buttons[index].isEnabled = track?.actions.contains(key) == true
        }
    }
}

#if AUDIO_FIXTURE
extension MiniPlayer {
    func capture(_ file: String, dark: Bool) throws {
        panel.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        let view = panel.contentView!
        if #available(macOS 26, *), !NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency {
            precondition(view is NSGlassEffectView)
        }
        view.layoutSubtreeIfNeeded()
        view.displayIfNeeded()
        let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: bitmap)
        try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: file))
    }

    func testButtons() {
        for button in buttons.prefix(3) where button.isEnabled { click(button) }
    }
}
#endif
