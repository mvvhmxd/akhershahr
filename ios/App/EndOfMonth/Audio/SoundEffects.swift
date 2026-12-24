import Foundation

enum Sfx: String, CaseIterable, Sendable {
    case tap, spend, earn, shock, good, morning, night, end, tick
}

/// The effects of `src/engine/audio.ts`, rendered to samples.
enum SoundSynth {
    enum Wave: Sendable { case sine, triangle, square, sawtooth }

    struct Tone: Sendable {
        var from: Double
        var to: Double
        var duration: Double
        var wave: Wave
        var volume: Double
        var delay: Double = 0
    }

    static func tones(_ sfx: Sfx) -> [Tone] {
        func t(_ a: Double, _ b: Double, _ d: Double, _ w: Wave, _ v: Double, _ delay: Double = 0) -> Tone {
            Tone(from: a, to: b, duration: d, wave: w, volume: v, delay: delay)
        }
        switch sfx {
        case .tap: return [t(520, 560, 0.05, .triangle, 0.12)]
        case .tick: return [t(1400, 1300, 0.025, .square, 0.03)]
        case .spend: return [t(420, 260, 0.16, .triangle, 0.16), t(300, 180, 0.2, .sine, 0.1, 0.07)]
        case .earn: return [t(880, 1320, 0.1, .triangle, 0.16), t(1320, 1760, 0.14, .sine, 0.12, 0.06)]
        case .shock: return [t(196, 150, 0.32, .sawtooth, 0.07), t(185, 140, 0.34, .sine, 0.12, 0.02)]
        case .good: return [523.0, 659, 784].enumerated().map { t($1, $1 * 1.01, 0.22, .triangle, 0.12, Double($0) * 0.08) }
        case .morning: return [392.0, 494, 587].enumerated().map { t($1, $1, 0.35, .sine, 0.08, Double($0) * 0.12) }
        case .night: return [440.0, 349, 294].enumerated().map { t($1, $1 * 0.99, 0.4, .sine, 0.07, Double($0) * 0.14) }
        case .end: return [523.0, 659, 784, 1047].enumerated().map { t($1, $1 * 1.01, 0.4, .triangle, 0.14, Double($0) * 0.13) }
        }
    }

    /// Bus gain of the web mixer's effects channel (0.9 × 0.8).
    static let busGain = 0.72

    static func samples(_ sfx: Sfx, sampleRate: Double) -> [Float] {
        let parts = tones(sfx)
        let length = parts.map { $0.delay + $0.duration + 0.05 }.max() ?? 0
        var out = [Float](repeating: 0, count: Int(length * sampleRate))
        for tone in parts {
            let start = Int(tone.delay * sampleRate)
            let count = Int(tone.duration * sampleRate)
            var phase = 0.0
            let attack = 0.012
            for i in 0..<count where start + i < out.count {
                let time = Double(i) / sampleRate
                let frequency = tone.from * pow(max(tone.to, 20) / tone.from, time / tone.duration)
                phase = (phase + frequency / sampleRate).truncatingRemainder(dividingBy: 1)
                let value: Double = switch tone.wave {
                case .sine: sin(2 * .pi * phase)
                case .triangle: 1 - 4 * abs(phase - 0.5)
                case .square: phase < 0.5 ? 1 : -1
                case .sawtooth: 2 * phase - 1
                }
                let envelope = time < attack
                    ? 0.0001 * pow(tone.volume / 0.0001, time / attack)
                    : tone.volume * pow(0.0001 / tone.volume, (time - attack) / max(0.001, tone.duration - attack))
                out[start + i] += Float(value * envelope * busGain)
            }
        }
        return out
    }
}
