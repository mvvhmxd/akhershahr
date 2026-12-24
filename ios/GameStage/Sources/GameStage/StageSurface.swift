import QuartzCore
import SceneKit
import SwiftUI

#if canImport(UIKit)
import UIKit
typealias PlatformView = UIView
typealias PlatformImageView = UIImageView
#else
import AppKit
typealias PlatformView = NSView
typealias PlatformImageView = NSImageView
#endif

/// Breaks the retain cycle between a display link and its view.
@MainActor private final class LinkTarget: NSObject {
    weak var surface: StageSurface?
    init(_ surface: StageSurface) { self.surface = surface }
    @objc func tick(_ link: CADisplayLink) { surface?.tick(link) }
}

/// Shows one `StageScene` at a time, cross-fading between them, and renders only when something moves:
/// 30 fps while characters idle, 60 during fades and reactions, nothing when inactive or under Reduce Motion.
@MainActor final class StageSurface: PlatformView {
    private let sceneView = SCNView(frame: .zero, options: nil)
    private let overlay = PlatformImageView(frame: .zero)
    private var link: CADisplayLink?
    private var lastTick: CFTimeInterval?
    private var time: Float = 0
    private var fading = false

    private(set) var current: StageScene?
    var insets = StageInsets() { didSet { if insets != oldValue { refresh() } } }
    var reduceMotion = false { didSet { if reduceMotion != oldValue { refresh() } } }
    var active = true { didSet { if active != oldValue { refresh() } } }
    /// Gives a hidden scene time while it finishes a reaction.
    var background: (() -> StageScene?)?
    var onMemoryWarning: (() -> Void)?

    /// Low Power Mode, a hot device or an old one: the reduced look, 30 fps and fewer pixels.
    private var constrained: Bool { StageQuality.device == .reduced }

    init(background: CGColor = cgColor("#3a332d")) {
        super.init(frame: .zero)
        sceneView.rendersContinuously = false
        sceneView.isPlaying = false
        sceneView.autoenablesDefaultLighting = false
        sceneView.allowsCameraControl = false
        addSubview(sceneView)
        addSubview(overlay)
        overlay.isHidden = true
        #if canImport(UIKit)
        clipsToBounds = true
        isUserInteractionEnabled = false
        overlay.contentMode = .scaleToFill
        backgroundColor = UIColor(cgColor: background)
        sceneView.backgroundColor = UIColor(cgColor: background)
        #else
        wantsLayer = true
        layer?.masksToBounds = true
        layer?.backgroundColor = background
        overlay.imageScaling = .scaleAxesIndependently
        overlay.wantsLayer = true
        #endif
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(powerChanged), name: ProcessInfo.thermalStateDidChangeNotification, object: nil)
        center.addObserver(self, selector: #selector(powerChanged), name: .NSProcessInfoPowerStateDidChange, object: nil)
        #if canImport(UIKit)
        center.addObserver(self, selector: #selector(memoryWarning), name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
        #endif
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("StageSurface is created in code") }

    /// Posted on arbitrary threads.
    @objc nonisolated private func powerChanged() {
        Task { @MainActor [weak self] in
            self?.applyQuality()
            self?.refresh()
        }
    }

    @objc private func memoryWarning() { onMemoryWarning?() }

    private func applyQuality() {
        let low = constrained
        sceneView.antialiasingMode = low ? .none : .multisampling4X
        current?.sun.light?.castsShadow = !low
        current?.setQuality(low ? .reduced : .high)
        #if canImport(UIKit)
        // Two pixels per point is indistinguishable for soft 3D and costs less than half of three.
        let scale = traitCollection.displayScale > 0 ? traitCollection.displayScale : 2
        sceneView.contentScaleFactor = min(scale, low ? 1.5 : 2)
        #endif
    }

    // MARK: - Showing scenes

    /// Uploads the scene's resources off the main thread first, then cross-fades to it over `fade` seconds.
    func show(_ stage: StageScene, fade: TimeInterval) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            sceneView.prepare([stage.scene]) { @Sendable _ in done.resume() }
        }
        let first = current == nil
        let fades = window != nil && fade > 0 && bounds.width > 0 && active
        if fades && !first {
            overlay.image = sceneView.snapshot()
            setAlpha(overlay, 1)
            overlay.isHidden = false
        }
        current = stage
        applyQuality()
        if reduceMotion { stage.freeze() } else if fades { stage.arrive() }
        stage.place(size: bounds.size, insets: insets, time: time)
        sceneView.scene = stage.scene
        sceneView.pointOfView = stage.cameraNode
        guard fades else {
            overlay.isHidden = true
            refresh()
            return
        }
        fading = true
        refresh()
        let view: PlatformView = first ? sceneView : overlay
        if first { setAlpha(view, 0) }
        await animateAlpha(view, to: first ? 1 : 0, duration: fade)
        fading = false
        overlay.isHidden = true
        overlay.image = nil
        refresh()
    }

    private func setAlpha(_ view: PlatformView, _ value: CGFloat) {
        #if canImport(UIKit)
        view.alpha = value
        #else
        view.alphaValue = value
        #endif
    }

    private func animateAlpha(_ view: PlatformView, to value: CGFloat, duration: TimeInterval) async {
        #if canImport(UIKit)
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            UIView.animate(withDuration: duration, delay: 0, options: [.curveLinear], animations: { view.alpha = value },
                           completion: { _ in done.resume() })
        }
        #else
        NSAnimationContext.beginGrouping()
        NSAnimationContext.current.duration = duration
        view.animator().alphaValue = value
        NSAnimationContext.endGrouping()
        try? await Task.sleep(for: .seconds(duration))
        #endif
    }

    // MARK: - Frame loop

    private var running: Bool { active && !reduceMotion && window != nil && current != nil && bounds.width > 0 }

    /// Redraws once after a change, and starts or stops the frame loop to match.
    func refresh() {
        guard let stage = current else { return }
        if reduceMotion { stage.freeze() }
        stage.place(size: bounds.size, insets: insets, time: time)
        stage.scene.isPaused = !active
        if running {
            if link == nil {
                let target = LinkTarget(self)
                #if canImport(UIKit)
                let new = CADisplayLink(target: target, selector: #selector(LinkTarget.tick(_:)))
                #else
                let new = displayLink(target: target, selector: #selector(LinkTarget.tick(_:)))
                #endif
                new.add(to: .main, forMode: .common)
                link = new
                lastTick = nil
            }
            setRate()
        } else {
            link?.invalidate()
            link = nil
        }
        redraw()
    }

    private func redraw() {
        #if canImport(UIKit)
        if active { sceneView.setNeedsDisplay() }
        #else
        sceneView.needsDisplay = true
        #endif
    }

    private func setRate() {
        let busy = fading || current?.isBusy == true
        let preferred: Float = busy && !constrained ? 60 : 30
        if link?.preferredFrameRateRange.preferred != preferred {
            link?.preferredFrameRateRange = CAFrameRateRange(minimum: preferred, maximum: preferred, preferred: preferred)
        }
    }

    fileprivate func tick(_ link: CADisplayLink) {
        guard running, let stage = current else { return refresh() }
        let dt = Float(min(0.1, max(0, link.timestamp - (lastTick ?? link.timestamp))))
        lastTick = link.timestamp
        time += dt
        stage.advance(dt)
        if let hidden = background?(), hidden !== stage, hidden.isBusy { hidden.advance(dt) }
        stage.place(size: bounds.size, insets: insets, time: time)
        setRate()
    }

    /// Ends the frame loop when the view goes away.
    func stop() {
        link?.invalidate()
        link = nil
    }

    private func layoutContents() {
        sceneView.frame = bounds
        overlay.frame = bounds
        refresh()
    }

    #if canImport(UIKit)
    override func layoutSubviews() {
        super.layoutSubviews()
        layoutContents()
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { stop() } else { applyQuality(); refresh() }
    }
    #else
    override func layout() {
        super.layout()
        layoutContents()
    }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if window == nil { stop() } else { applyQuality(); refresh() }
    }
    #endif
}
