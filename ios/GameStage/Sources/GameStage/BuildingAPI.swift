import SwiftUI

/// One flat of the family building.
public struct BuildingFloor: Equatable, Sendable {
    /// 1...8 from the bottom.
    public var floor: Int
    public var isLit: Bool
    /// The player's own floor: lit in the money colour.
    public var isMine: Bool
    /// Shown on a tag beside the flat while it is lit (the host screen).
    public var name: String?
    /// The family's progress through the month. The building does not draw it, as on the web host.
    public var day: Int?
    public var isWinner: Bool
    /// A disconnected player: dimmed.
    public var isOffline: Bool

    public init(floor: Int, isLit: Bool, isMine: Bool = false, name: String? = nil, day: Int? = nil, isWinner: Bool = false, isOffline: Bool = false) {
        self.floor = floor
        self.isLit = isLit
        self.isMine = isMine
        self.name = name
        self.day = day
        self.isWinner = isWinner
        self.isOffline = isOffline
    }
}

/// The eight-storey building of a room: the phone lobby, and the big-screen host view.
///
/// A newly lit floor flickers on and opens its shutters. On the host screen (floors carry names and none is
/// `isMine`) the camera also zooms to the family moving in, and floors already lit at first appearance are simply
/// shown. A floor that becomes `isWinner` lights in the money colour and the camera visits it.
/// The models and textures are loaded when the view appears and released when it goes away.
public struct BuildingView: View {
    private let floors: [BuildingFloor]
    private let insets: StageInsets
    @Environment(\.layoutDirection) private var layoutDirection
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    /// The insets are the parts of the view covered by panels; the building is framed in what is left.
    public init(floors: [BuildingFloor], topInset: CGFloat = 0, bottomInset: CGFloat = 0, leadingInset: CGFloat = 0, trailingInset: CGFloat = 0) {
        self.floors = floors
        insets = StageInsets(top: topInset, bottom: bottomInset, leading: leadingInset, trailing: trailingInset)
    }

    public var body: some View {
        var insets = insets
        insets.rightToLeft = layoutDirection == .rightToLeft
        return BuildingRepresentable(floors: floors, insets: insets, reduceMotion: reduceMotion, active: scenePhase == .active)
            .environment(\.layoutDirection, .leftToRight)
            .accessibilityElement()
            .accessibilityLabel(Text(verbatim: description))
    }

    /// The names on the lit floors, for VoiceOver.
    private var description: String {
        floors.filter { $0.isLit }.sorted { $0.floor > $1.floor }.compactMap(\.name).joined(separator: "، ")
    }
}

@MainActor final class BuildingController {
    let surface = StageSurface(background: cgColor("#3a2f5c"))
    private var floors: [BuildingFloor] = []
    private var stage: BuildingScene?
    private var loading: Task<Void, Never>?

    func update(_ new: [BuildingFloor]) {
        floors = new
        if let stage {
            stage.apply(new)
            surface.refresh()
        } else if loading == nil {
            loading = Task { [weak self] in
                let built = await SceneBuilder(options: .building).building().value
                guard let self, !Task.isCancelled else { return }
                // Posed before it fades in, so a host never sees an empty building first.
                built.apply(floors)
                await surface.show(built, fade: StageContent.timing.fadeMs / 1000)
                stage = built
                built.apply(floors)
                surface.refresh()
            }
        }
    }

    func stop() {
        loading?.cancel()
        surface.stop()
    }
}

struct BuildingRepresentable {
    var floors: [BuildingFloor]
    var insets: StageInsets
    var reduceMotion: Bool
    var active: Bool

    @MainActor private func apply(_ controller: BuildingController) {
        controller.surface.reduceMotion = reduceMotion
        controller.surface.active = active
        controller.surface.insets = insets
        controller.update(floors)
    }
}

#if canImport(UIKit)
extension BuildingRepresentable: UIViewRepresentable {
    func makeCoordinator() -> BuildingController { BuildingController() }
    func makeUIView(context: Context) -> StageSurface { context.coordinator.surface }
    func updateUIView(_ view: StageSurface, context: Context) { apply(context.coordinator) }
    static func dismantleUIView(_ view: StageSurface, coordinator: BuildingController) { coordinator.stop() }
}
#else
extension BuildingRepresentable: NSViewRepresentable {
    func makeCoordinator() -> BuildingController { BuildingController() }
    func makeNSView(context: Context) -> StageSurface { context.coordinator.surface }
    func updateNSView(_ view: StageSurface, context: Context) { apply(context.coordinator) }
    static func dismantleNSView(_ view: StageSurface, coordinator: BuildingController) { coordinator.stop() }
}
#endif
