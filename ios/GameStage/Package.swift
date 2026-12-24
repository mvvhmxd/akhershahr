// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "GameStage",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "GameStage", targets: ["GameStage"])],
    targets: [
        .target(
            name: "GameStage",
            // Copied as three folders: a single folder called "Resources" breaks iOS code signing.
            resources: [.copy("Resources/models"), .copy("Resources/content"), .copy("Resources/fonts")]
        ),
        .testTarget(name: "GameStageTests", dependencies: ["GameStage"]),
    ]
)
