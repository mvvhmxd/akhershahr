import Foundation

// Port of the save checks in src/store.ts (`validRun`) and src/sim/profile.ts (`migrateRun`).

/// A saved run is only resumed if it still matches the current content tables.
public func validRun(_ content: Content, _ s: RunState) -> Bool {
    if s.v != 1 { return false }
    if let c = s.current, !c.isEmpty, !hasCard(content, c) { return false }
    if s.queue.contains(where: { !hasCard(content, $0) }) { return false }
    if s.scheduled.contains(where: { !hasCard(content, $0.card) }) { return false }
    if let p = s.pending, !hasCard(content, p.card) { return false }
    return true
}

/// Decodes a saved run, filling in the fields old saves lack. Throws if the JSON is not a run.
public func migrateRun(_ data: Data, adaptDefault: Bool) throws -> RunState {
    let decoder = JSONDecoder()
    decoder.userInfo[.adaptDefault] = adaptDefault
    return try decoder.decode(RunState.self, from: data)
}

/// The load check: nil unless the data decodes and passes `validRun`.
public func loadRun(_ content: Content, _ data: Data) -> RunState? {
    guard let s = try? migrateRun(data, adaptDefault: content.config.adapt.enabled), validRun(content, s) else { return nil }
    return s
}
