// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "GameCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "GameCore", targets: ["GameCore"])],
    targets: [
        .target(name: "GameCore", resources: [.process("Resources")]),
        .testTarget(name: "GameCoreTests", dependencies: ["GameCore"], resources: [.copy("Fixtures")]),
    ]
)
