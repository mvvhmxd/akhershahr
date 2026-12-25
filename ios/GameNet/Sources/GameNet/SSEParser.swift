/// Incremental `text/event-stream` parser. Bytes may arrive split anywhere (mid line, between CR and LF,
/// inside a UTF-8 character); lines are only decoded once complete.
struct SSEParser {
    struct Event: Equatable {
        var type: String
        var data: String
    }

    /// Guards against a stream that never ends a line or an event.
    private let limit: Int
    private var line: [UInt8] = []
    private var data: [String] = []
    private var dataBytes = 0
    private var type = ""
    private var overflowed = false
    private var afterCR = false
    private var atStart = true

    init(limit: Int = 1 << 20) { self.limit = limit }

    mutating func push(_ byte: UInt8) -> Event? {
        let wasCR = afterCR
        afterCR = byte == 13
        switch byte {
        case 10: return wasCR ? nil : endLine()
        case 13: return endLine()
        default:
            if line.count < limit { line.append(byte) } else { overflowed = true }
            return nil
        }
    }

    mutating func push(_ bytes: some Sequence<UInt8>) -> [Event] {
        bytes.compactMap { push($0) }
    }

    private mutating func endLine() -> Event? {
        defer { line.removeAll(keepingCapacity: true) }
        if atStart {
            atStart = false
            if line.starts(with: [0xEF, 0xBB, 0xBF]) { line.removeFirst(3) }
        }
        if line.isEmpty { return dispatch() }
        if line[0] == UInt8(ascii: ":") { return nil } // comment (keep-alive)
        let colon = line.firstIndex(of: UInt8(ascii: ":")) ?? line.endIndex
        var value = line[min(colon + 1, line.endIndex)...]
        if value.first == UInt8(ascii: " ") { value = value.dropFirst() }
        switch String(decoding: line[..<colon], as: UTF8.self) {
        case "data":
            dataBytes += value.count
            if dataBytes <= limit { data.append(String(decoding: value, as: UTF8.self)) } else { overflowed = true }
        case "event": type = String(decoding: value, as: UTF8.self)
        default: break // id, retry and unknown fields: every event is a full snapshot
        }
        return nil
    }

    private mutating func dispatch() -> Event? {
        defer {
            data.removeAll(keepingCapacity: true)
            dataBytes = 0
            type = ""
            overflowed = false
        }
        guard !data.isEmpty, !overflowed else { return nil }
        return Event(type: type.isEmpty ? "message" : type, data: data.joined(separator: "\n"))
    }
}
