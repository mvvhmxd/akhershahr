import GameStage
import Metal
import SwiftUI

/// The room's building: GameStage's 3D one, or the flat stand-in on a device that cannot draw it.
struct BuildingBackdrop: View {
    let floors: [HostFloor]
    var topInset: CGFloat = 0
    var bottomInset: CGFloat = 0
    var leadingInset: CGFloat = 0

    private static let canDraw3D = MTLCreateSystemDefaultDevice() != nil

    var body: some View {
        if Self.canDraw3D {
            BuildingView(floors: floors.map {
                BuildingFloor(floor: $0.floor, isLit: $0.isLit, isMine: $0.isMine, name: $0.name,
                              isWinner: $0.isWinner, isOffline: $0.isOffline)
            }, topInset: topInset, bottomInset: bottomInset, leadingInset: leadingInset)
        } else {
            LobbyBuilding(floors: floors)
                .padding(EdgeInsets(top: topInset, leading: leadingInset, bottom: bottomInset, trailing: 0))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
