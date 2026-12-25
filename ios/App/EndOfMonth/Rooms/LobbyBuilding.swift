import SwiftUI

/// The building, floor by floor: lit where a family has moved in, this phone's floor outlined.
/// A flat stand-in until GameStage offers the 3D building (`BuildingView` takes the same facts).
struct LobbyBuilding: View {
    let floors: [HostFloor]
    var floorHeight: CGFloat = 34

    var body: some View {
        VStack(spacing: 3) {
            Triangle().fill(Color.deduct).frame(height: floorHeight * 0.55)
            ForEach(floors.reversed()) { floor in
                HStack(spacing: 6) {
                    ForEach(0..<3, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(floor.isLit ? Color.amber : Color.inkSoft.opacity(floor.name == nil ? 0.25 : 0.55))
                    }
                }
                .padding(4)
                .frame(maxHeight: floorHeight)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                .overlay {
                    if floor.isMine || floor.isWinner {
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .strokeBorder(floor.isWinner ? Color.warn : Color.money, lineWidth: 3)
                    }
                }
                .overlay {
                    if let name = floor.name, !floor.isMine {
                        HStack(spacing: 4) {
                            if floor.isWinner { Image(systemName: "crown.fill") }
                            if floor.isOffline { Image(systemName: "wifi.slash") }
                            Text(verbatim: name).lineLimit(1)
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 8)
                        .background(Color.card.opacity(0.92), in: Capsule())
                    }
                }
            }
        }
        .frame(maxWidth: floorHeight * 6)
        .animation(.game, value: floors)
        .accessibilityHidden(true)
    }

    private struct Triangle: Shape {
        func path(in rect: CGRect) -> Path {
            Path { path in
                path.move(to: CGPoint(x: rect.midX, y: rect.minY))
                path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
                path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
                path.closeSubpath()
            }
        }
    }
}
