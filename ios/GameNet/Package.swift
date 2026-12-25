// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "GameNet",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "GameNet", targets: ["GameNet"])],
    targets: [
        .target(name: "GameNet"),
        .testTarget(name: "GameNetTests", dependencies: ["GameNet"], exclude: ["Support"]),
    ]
)
