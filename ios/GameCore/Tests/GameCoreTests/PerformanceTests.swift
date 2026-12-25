import Foundation
import Testing
import GameCore

// Timings for the steps an app performs. Run with:
//   GAMECORE_BENCH=1 swift test --package-path ios/GameCore -c release -Xswiftc -enable-testing --filter performance
@Test(.enabled(if: ProcessInfo.processInfo.environment["GAMECORE_BENCH"] != nil))
func performance() throws {
    let clock = ContinuousClock()
    func ms(_ d: Duration) -> Double { Double(d.components.seconds) * 1e3 + Double(d.components.attoseconds) / 1e15 }
    func report(_ name: String, _ samples: [Double]) {
        let s = samples.sorted()
        print(String(format: "bench %-22@ first %8.4f  median %8.4f  p99 %8.4f  max %8.4f ms  (n=%d)",
                     name as NSString, samples[0], s[s.count / 2], s[s.count * 99 / 100], s[s.count - 1], s.count))
    }

    var loads: [Double] = []
    for _ in 0..<21 { loads.append(ms(try clock.measure { _ = try Content.load() })) }
    report("content load", loads)

    let content = Content.shared
    var choices: [Double] = [], days: [Double] = [], starts: [Double] = [], months: [Double] = []
    for seed in 1...200 {
        var s = try createRun(content, seed)
        while s.phase != .ended {
            if s.phase == .morning {
                starts.append(ms(try clock.measure { try startCards(content, &s) }))
            } else if s.current != nil {
                let view = try currentView(content, s)!
                let option = try pick(.comfortable, content, &s, view)
                choices.append(ms(try clock.measure {
                    try choose(content, &s, option)
                    _ = try currentView(content, s)
                }))
            } else {
                days.append(ms(try clock.measure {
                    _ = try endDay(content, &s)
                    try nextDay(content, &s)
                }))
            }
        }
    }
    for seed in 1...200 { months.append(ms(try clock.measure { _ = try playRun(content, seed, .careful) })) }
    report("startCards", starts)
    report("choose + currentView", choices)
    report("endDay + nextDay", days)
    report("one bot month", months)
}
