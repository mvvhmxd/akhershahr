import AVFoundation

/// What the game asks of the audio layer; tests pass a silent one.
protocol SoundPlaying: Sendable {
    func play(_ sfx: Sfx) async
    func setMuted(_ muted: Bool) async
    func setActive(_ active: Bool) async
    func setScene(_ scene: String?) async
}

struct SilentSound: SoundPlaying {
    func play(_ sfx: Sfx) async {}
    func setMuted(_ muted: Bool) async {}
    func setActive(_ active: Bool) async {}
    func setScene(_ scene: String?) async {}
}

/// Synthesized effects through AVAudioEngine and streamed ambience beds, all off the main thread.
/// Nothing is created until the first sound; muting or backgrounding stops everything.
actor SoundPlayer: SoundPlaying {
    private var muted = true
    private var active = true
    private var scene: String?

    private var sessionReady = false
    private var engine: AVAudioEngine?
    private var voices: [AVAudioPlayerNode] = []
    private var nextVoice = 0
    private var buffers: [Sfx: AVAudioPCMBuffer] = [:]
    private var idleStop: Task<Void, Never>?

    private var config: AmbienceConfig?
    private var beds: [Bed] = []
    private var shots: [AVAudioPlayer] = []
    private var accents: [(url: URL, gain: Float)] = []
    private var accentRange: [Double] = [7, 20]
    private var nextAccent = Date.distantFuture
    private var playingKey: String?
    private var ticker: Task<Void, Never>?
    private var observers: [any NSObjectProtocol] = []

    private struct Bed {
        var url: URL
        var gain: Float
        var player: AVAudioPlayer
        var fading: AVAudioPlayer?
    }

    private var audible: Bool { active && !muted }

    func setMuted(_ muted: Bool) {
        self.muted = muted
        refresh()
    }

    func setActive(_ active: Bool) {
        self.active = active
        refresh()
    }

    func setScene(_ scene: String?) {
        self.scene = scene
        refresh()
    }

    func play(_ sfx: Sfx) {
        guard audible, let engine = startedEngine(), let buffer = buffer(sfx) else { return }
        let voice = voices[nextVoice]
        nextVoice = (nextVoice + 1) % voices.count
        voice.scheduleBuffer(buffer, at: nil, options: .interrupts)
        if engine.isRunning { voice.play() }
        idleStop?.cancel()
        idleStop = Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            if !Task.isCancelled { await self?.pauseEngine() }
        }
    }

    // MARK: Effects

    private func prepareSession() {
        guard !sessionReady else { return }
        sessionReady = true
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        // Ambient: respects the silent switch and mixes with the player's own music.
        try? session.setCategory(.ambient, mode: .default)
        try? session.setActive(true)
        let center = NotificationCenter.default
        observers = [
            center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { [weak self] note in
                let ended = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.ended.rawValue
                Task { await self?.interrupted(ended: ended) }
            },
            center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: nil) { [weak self] _ in
                Task { await self?.routeChanged() }
            },
            center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: nil) { [weak self] _ in
                Task { await self?.routeChanged() }
            },
        ]
        #endif
    }

    private func interrupted(ended: Bool) {
        if ended {
            #if os(iOS)
            try? AVAudioSession.sharedInstance().setActive(true)
            #endif
            refresh()
        } else {
            pauseEngine()
            for bed in beds { bed.player.pause(); bed.fading?.pause() }
        }
    }

    private func routeChanged() {
        // The engine is rebuilt on the next effect; the beds resume where they were.
        engine?.stop()
        engine = nil
        voices = []
        refresh()
    }

    private func startedEngine() -> AVAudioEngine? {
        prepareSession()
        if engine == nil {
            let new = AVAudioEngine()
            guard let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1) else { return nil }
            voices = (0..<4).map { _ in AVAudioPlayerNode() }
            for voice in voices {
                new.attach(voice)
                new.connect(voice, to: new.mainMixerNode, format: format)
            }
            engine = new
        }
        if let engine, !engine.isRunning {
            do { try engine.start() } catch { return nil }
        }
        return engine
    }

    private func pauseEngine() {
        engine?.stop()
    }

    private func buffer(_ sfx: Sfx) -> AVAudioPCMBuffer? {
        if let cached = buffers[sfx] { return cached }
        let samples = SoundSynth.samples(sfx, sampleRate: 44_100)
        guard let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1),
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
              let data = buffer.floatChannelData?[0] else { return nil }
        buffer.frameLength = AVAudioFrameCount(samples.count)
        samples.withUnsafeBufferPointer { source in
            if let base = source.baseAddress { data.update(from: base, count: samples.count) }
        }
        buffers[sfx] = buffer
        return buffer
    }

    // MARK: Ambience

    /// Brings playback in line with mute, foreground state and the wanted scene.
    private func refresh() {
        guard audible else {
            stopAmbience(fade: 0.08)
            pauseEngine()
            return
        }
        guard let scene else { return }
        prepareSession()
        if config == nil, let url = Bundle.main.url(forResource: "ambience", withExtension: "json"),
           let data = try? Data(contentsOf: url) {
            config = try? JSONDecoder().decode(AmbienceConfig.self, from: data)
        }
        guard let config else { return }
        let key = config.key(for: scene)
        if key == playingKey {
            for bed in beds where !bed.player.isPlaying { bed.player.play() }
            return
        }
        stopAmbience(fade: config.crossfade)
        guard let entry = config.scenes[key] else { return }
        playingKey = key
        beds = entry.beds.compactMap { layer in
            guard let url = url(layer.file), let player = try? AVAudioPlayer(contentsOf: url) else { return nil }
            // Start somewhere inside the bed so a return visit does not replay the same first seconds.
            player.currentTime = Double.random(in: 0..<max(0.1, player.duration - 2 * config.loopFade))
            player.volume = 0
            player.play()
            player.setVolume(layer.gain, fadeDuration: config.crossfade)
            return Bed(url: url, gain: layer.gain, player: player)
        }
        accents = (entry.accents ?? []).compactMap { layer in url(layer.file).map { ($0, layer.gain) } }
        accentRange = entry.accentEvery ?? config.accentEvery
        nextAccent = accents.isEmpty ? .distantFuture : .now.addingTimeInterval(interval())
        ticker = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                await self?.tick()
            }
        }
    }

    private func url(_ file: String) -> URL? {
        Bundle.main.url(forResource: file, withExtension: "mp3", subdirectory: "ambience")
    }

    private func interval() -> Double {
        guard accentRange.count == 2 else { return 12 }
        return Double.random(in: accentRange[0]...max(accentRange[0], accentRange[1]))
    }

    /// Crossfades each bed across its loop seam and fires the occasional accent.
    private func tick() {
        guard audible, let config else { return }
        for i in beds.indices {
            let current = beds[i].player
            let fade = min(config.loopFade, current.duration / 4)
            guard current.duration - current.currentTime <= fade + 0.25 || !current.isPlaying,
                  let next = try? AVAudioPlayer(contentsOf: beds[i].url) else { continue }
            next.volume = 0
            next.play()
            next.setVolume(beds[i].gain, fadeDuration: fade)
            current.setVolume(0, fadeDuration: fade)
            beds[i].fading = current
            beds[i].player = next
        }
        if Date.now >= nextAccent, let pick = accents.randomElement(), let player = try? AVAudioPlayer(contentsOf: pick.url) {
            let jitter = config.accentGainJitter
            player.volume = pick.gain * Float.random(in: (1 - jitter)...(1 + jitter))
            player.pan = Float.random(in: -config.accentPan...config.accentPan)
            player.play()
            shots = shots.filter(\.isPlaying) + [player]
            nextAccent = .now.addingTimeInterval(interval())
        }
    }

    private func stopAmbience(fade: Double) {
        ticker?.cancel()
        ticker = nil
        playingKey = nil
        nextAccent = .distantFuture
        let old = beds.flatMap { [$0.player, $0.fading].compactMap { $0 } } + shots
        beds = []
        shots = []
        guard !old.isEmpty else { return }
        for player in old { player.setVolume(0, fadeDuration: fade) }
        retiring.append(contentsOf: old)
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(fade + 0.1))
            await self?.retire()
        }
    }

    private var retiring: [AVAudioPlayer] = []

    private func retire() {
        for player in retiring where player.volume <= 0.01 { player.stop() }
        retiring.removeAll { !$0.isPlaying }
    }
}
