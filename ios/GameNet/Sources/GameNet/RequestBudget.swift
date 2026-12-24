/// Sliding-window cap on this phone's requests. The server allows 60 per 10 s per IP and a room of
/// eight phones shares one, so each takes at most its own slice.
@MainActor
final class RequestBudget {
    private let max: Int
    private let window: Duration
    private var spent: [ContinuousClock.Instant] = []

    init(max: Int, window: Duration) {
        self.max = max
        self.window = window
    }

    /// Waits for a free slot. `reserve` slots are left for more urgent requests.
    func acquire(reserve: Int = 0) async throws -> ContinuousClock.Instant {
        while true {
            try Task.checkCancellation()
            let now = ContinuousClock.now
            spent.removeAll { now - $0 >= window }
            let allowed = Swift.max(1, max - reserve)
            if spent.count < allowed {
                spent.append(now)
                return now
            }
            try await Task.sleep(for: window - (now - spent[spent.count - allowed]))
        }
    }

    /// For a request that never reached the server, so being offline does not use up the budget.
    func refund(_ slot: ContinuousClock.Instant) {
        if let i = spent.firstIndex(of: slot) { spent.remove(at: i) }
    }
}
