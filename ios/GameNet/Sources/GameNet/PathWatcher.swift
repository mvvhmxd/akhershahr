import Network

/// Calls `onReturn` when the network comes back or changes to another interface.
final class PathWatcher: Sendable {
    private let monitor = NWPathMonitor()

    init(onReturn: @escaping @Sendable () -> Void) {
        let last = Last()
        monitor.pathUpdateHandler = { path in
            let now = path.status == .satisfied ? path.availableInterfaces.first?.name ?? "" : nil
            let previous = last.value
            last.value = .some(now)
            // The first update only describes the starting point.
            if case .some(let before) = previous, let now, before != now { onReturn() }
        }
        monitor.start(queue: DispatchQueue(label: "GameNet.path"))
    }

    deinit { monitor.cancel() }

    /// Only touched on the monitor's serial queue.
    private final class Last: @unchecked Sendable {
        var value: String??
    }
}
