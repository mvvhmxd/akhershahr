import Foundation
import GameCore
import GameNet

/// Turns the run into what each screen shows, following `src/ui/app.ts`.
extension GameModel {
    private static let speakers: [String: LocalizedText] = [
        "mahmoud": .init(ar: "محمود", en: "Mahmoud"), "hanan": .init(ar: "حنان", en: "Hanan"),
        "youssef": .init(ar: "يوسف", en: "Youssef"), "mariam": .init(ar: "مريم", en: "Mariam"),
        "teta": .init(ar: "تيتة", en: "Teta"), "family": .init(ar: "العيلة", en: "The family"),
    ]

    func name(_ who: String) -> String { (Self.speakers[who] ?? Self.speakers["family"])?[lang] ?? who }

    func statName(_ stat: StatKey) -> String {
        switch stat {
        case .health: UIKey.health(lang)
        case .morale: UIKey.morale(lang)
        case .education: UIKey.education(lang)
        }
    }

    /// `Math.round`: halves go up.
    private func rounded(_ value: Double) -> Double { (value + 0.5).rounded(.down) }

    /// Fills `{p:price}` and `{name}` placeholders.
    func plain(_ text: LocalizedText, _ vars: [String: Double] = [:]) -> String {
        var out = text[lang]
        while let open = out.range(of: "{p:"), let close = out.range(of: "}", range: open.upperBound..<out.endIndex) {
            let key = String(out[open.upperBound..<close.lowerBound])
            var value = key
            if let content = library?.content, let run, let amount = try? price(content, run, key) {
                value = Format.num(amount, lang)
            }
            out.replaceSubrange(open.lowerBound..<close.upperBound, with: value)
        }
        return Format.fill(out, vars.mapValues { Format.num($0, lang) })
    }

    func makePage(_ screen: Screen, _ library: GameLibrary) -> Page? {
        switch screen {
        case .title: return .title(titlePage(library.content))
        case .multi: return .multi(MultiPage(error: roomError?(lang), busy: roomBusy))
        case .join: return .join(JoinPage(code: codeDraft, error: roomError?(lang), busy: roomBusy))
        case .wait: return room.map { .wait(waitPage($0)) }
        case .shared: return .shared(SharedPage(error: sharedError ? UIKey.sharedBad(lang) : nil))
        default: break
        }
        guard let run else { return nil }
        switch screen {
        case .title, .multi, .join, .wait, .shared: return nil
        case .morning: return .morning(morningPage(library.content, run))
        case .card: return cardPage(library.content, run).map(Page.card)
        case .note: return lastChoice.map { .note(notePage($0, run)) }
        case .evening: return .evening(eveningPage(library, run))
        case .ending: return endingPage(library, run).map(Page.ending)
        }
    }

    func makeHUD(_ content: Content) -> HUDState? {
        guard [.morning, .card, .note, .evening].contains(screen), let run else { return nil }
        let month = content.config.month
        return HUDState(
            dayTitle: dayTitle(content, run),
            date: Format.dateLine(year: month.year, month: month.month, day: run.day, lang),
            money: Int(rounded(run.money)),
            stats: statLines(run),
            debt: Int(rounded(totalDebt(run))),
            room: room.map {
                RoomChip(text: UIKey.roomChip(lang, ["code": $0.code, "floor": Format.num($0.floor, lang)]),
                         linked: $0.linked, offline: UIKey.hostOffline(lang),
                         closed: $0.gone ? UIKey.roomNotFound(lang) : nil)
            })
    }

    private func statLines(_ run: RunState) -> [StatLine] {
        STATS.map { StatLine(icon: $0.rawValue, name: statName($0), value: Int(rounded(run.stats[$0]))) }
    }

    private func dayTitle(_ content: Content, _ run: RunState) -> String {
        UIKey.dayOf(lang, ["d": Format.num(run.day, lang), "n": Format.num(content.config.month.days, lang)])
    }

    private func titlePage(_ content: Content) -> TitlePage {
        let inProgress = save.run.map { $0.phase != .ended } ?? false
        return TitlePage(
            continueDay: inProgress ? save.run.map { dayTitle(content, $0) } : nil,
            intro: UIKey.intro(lang, ["salary": Format.num(content.config.salary.value, lang)]),
            best: save.best.map { "\(UIKey.bestMonth(lang)): \(Format.money($0, lang, signed: true))" },
            ready: true)
    }

    private func morningPage(_ content: Content, _ run: RunState) -> MorningPage {
        let month = content.config.month
        return MorningPage(
            title: dayTitle(content, run),
            date: Format.dateLine(year: month.year, month: month.month, day: run.day, lang),
            wallet: Format.money(run.money, lang),
            ticker: run.ticker.map { ticker in
                var context = baseContext(run)
                context.shocks = shockTitles(content, run)
                return familyLine("ticker:\(run.seed):\(run.day):\(lang.rawValue)", kind: .ticker, who: nil,
                                  fallback: plain(ticker), context: context)
            })
    }

    private func cardPage(_ content: Content, _ run: RunState) -> CardPage? {
        guard let view = try? currentView(content, run) else { return nil }
        let card = try? cardById(content, view.id)
        let kind: String? = switch view.kind {
        case .shock: UIKey.kind_shock(lang)
        case .good: UIKey.kind_good(lang)
        case .zero: UIKey.kind_zero(lang)
        case .borrow: UIKey.kind_borrow(lang)
        case .decision: nil
        }
        let options = view.options.enumerated().map { index, option in
            OptionRow(
                id: option.id,
                number: Format.num(index + 1, lang),
                label: plain(option.label, view.vars),
                money: moneyHint(option, view, card),
                arrows: STATS.compactMap { stat in
                    guard let value = option.arrows[stat], value != 0 else { return nil }
                    return ArrowHint(icon: stat.rawValue, name: statName(stat), up: value > 0, strong: abs(value) >= 6)
                },
                hidden: option.hidden,
                needsBorrow: option.needsBorrow,
                enabled: option.affordable)
        }
        return CardPage(
            cardID: view.id, kind: view.kind.rawValue, kindLabel: kind, who: name(view.who.rawValue),
            day: Format.num(run.day, lang), dayTitle: dayTitle(content, run), icon: view.icon,
            title: plain(view.title, view.vars), text: plain(view.text, view.vars),
            aiGenerated: view.aiGenerated == true, reaction: reactionLine(run), options: options,
            showHint: !save.seenHint)
    }

    private func moneyHint(_ option: OptionView, _ view: CardView, _ card: Card?) -> MoneyHint? {
        let gain = MoneyHint(kind: .gain, text: Format.money(option.income, lang, signed: true))
        if view.kind == .borrow { return option.income > 0 ? gain : nil }
        if option.id == "__skip" || option.id == "__end" { return nil }
        if option.cost > 0 { return MoneyHint(kind: .cost, text: Format.money(-option.cost, lang, signed: true)) }
        if option.income > 0 { return gain }
        if card?.options.first(where: { $0.id == option.id })?.effects?.plan != nil {
            return MoneyHint(kind: .daily, text: UIKey.daily(lang))
        }
        return MoneyHint(kind: .free, text: UIKey.free(lang))
    }

    private func reactionLine(_ run: RunState) -> FamilyLine? {
        guard let reaction, let voice = library?.voice else { return nil }
        let title = plain(reaction.title, reaction.vars)
        let label = plain(reaction.label, reaction.vars)
        var context = baseContext(run)
        context.day = reaction.day
        context.speaker = reaction.speaker
        context.choiceTitle = title
        context.choiceLabel = label
        context.hard = true
        return familyLine("reaction:\(run.seed):\(reaction.day):\(lang.rawValue):\(label)", kind: .reaction,
                          who: name(reaction.speaker),
                          fallback: voice.reaction(title: title, label: label, day: reaction.day, lang: lang),
                          context: context)
    }

    private func deltas(_ stats: Stats, spent: Double = 0, gained: Double = 0, debt: Double = 0) -> [Delta] {
        var out: [Delta] = []
        let cash = gained - spent
        if cash != 0 {
            out.append(Delta(icon: "cash", name: UIKey.wallet(lang), text: Format.money(cash, lang, signed: true), good: cash > 0))
        }
        for stat in STATS {
            let value = rounded(stats[stat])
            if value == 0 { continue }
            out.append(Delta(icon: stat.rawValue, name: statName(stat), text: Format.signed(value, lang), good: value > 0))
        }
        if debt != 0 {
            out.append(Delta(icon: "debt", name: UIKey.debt(lang), text: Format.money(debt, lang, signed: true), good: debt < 0))
        }
        return out
    }

    private func notePage(_ info: NoteInfo, _ run: RunState) -> NotePage {
        NotePage(
            title: plain(info.title, info.vars),
            choice: info.choice.map { plain($0, info.vars) },
            note: info.note.map { plain($0, info.vars) },
            deltas: deltas(info.deltas, spent: info.spent, gained: info.gained),
            button: run.phase == .ended ? UIKey.endEarly(lang) : UIKey.next(lang),
            reaction: reactionLine(run))
    }

    private func eveningPage(_ library: GameLibrary, _ run: RunState) -> EveningPage {
        let content = library.content
        let totals = ledgerTotals(run.ledger)
        let rows = run.ledger.enumerated().map { index, line in
            let tag: String?
            let kind: LedgerRow.Kind
            switch line.note {
            case .notebook: (tag, kind) = (UIKey.onTab(lang), .notebook)
            case .short: (tag, kind) = (UIKey.noMoney(lang), .short)
            case .deduction: (tag, kind) = (UIKey.deducted(lang), .deduction)
            case nil: (tag, kind) = (nil, line.amount < 0 ? .spend : .income)
            }
            return LedgerRow(id: index, label: plain(line.label), tag: tag,
                             amount: line.note == .short ? "—" : Format.money(line.amount, lang, signed: true), kind: kind)
        }
        var change = Stats()
        for stat in STATS { change[stat] = run.stats[stat] - run.dayStart.stats[stat] }
        let speaker = FamilyVoice.eveningSpeaker(day: run.day)
        let last = run.day >= content.config.month.days || run.endReason != nil
        var eveningContext = baseContext(run)
        eveningContext.events = todayEvents(run)
        var speakerContext = eveningContext
        speakerContext.speaker = speaker
        let key = "\(run.seed):\(run.day):\(lang.rawValue)"
        return EveningPage(
            title: dayTitle(content, run),
            income: "\(UIKey.todayIn(lang)) \(Format.money(totals.income, lang))",
            spent: "\(UIKey.todayOut(lang)) \(Format.money(totals.spent, lang))",
            rows: rows,
            deltas: deltas(change, debt: totalDebt(run) - run.dayStart.debt),
            moment: run.moment.map {
                familyLine("moment:" + key, kind: .moment, who: nil, fallback: plain($0), context: eveningContext)
            },
            reaction: reactionLine(run),
            line: familyLine("evening:" + key, kind: .evening, who: name(speaker),
                             fallback: library.voice.evening(speaker: speaker, day: run.day, lang: lang),
                             context: speakerContext),
            button: last ? UIKey.toPayday(lang) : UIKey.sleep(lang),
            reading: reading ? UIKey.readingRoom(lang) : nil)
    }

    /// The style used in the latest adapted week, or nil when adaptation never applied.
    func lastStyle(_ run: RunState) -> String? {
        run.styleByWeek.keys.max().flatMap { run.styleByWeek[$0] }
    }

    private func endingPage(_ library: GameLibrary, _ run: RunState) -> EndingPage? {
        let content = library.content
        guard let ending = content.endings.first(where: { $0.id == run.ending }) ?? content.endings.last else { return nil }
        let result = net(run)
        let debt = totalDebt(run)
        var rows = [
            SumRow(id: 0, label: UIKey.cash(lang), value: Format.money(run.money + run.savings, lang)),
            SumRow(id: 1, label: UIKey.owed(lang), value: Format.money(-debt, lang, signed: true)),
        ]
        if run.deductions > 0 {
            rows.append(SumRow(id: 2, label: UIKey.deducted(lang), value: Format.money(-run.deductions, lang, signed: true)))
        }
        if let ring = run.counters["assetSold"], ring != 0 {
            rows.append(SumRow(id: 3, label: UIKey.ring(lang), value: Format.money(-ring, lang, signed: true)))
        }
        let letterStats = STATS.map { stat in
            (key: stat.rawValue, name: statName(stat), value: rounded(run.stats[stat]), zeroed: run.zeroCount[stat] > 0)
        }
        let score = scoreRun(content, run)
        let scoreRows = score.parts.enumerated().map { index, part in
            let label: String
            switch part.key {
            case .money:
                label = UIKey.monthNet(lang)
            case .zero:
                label = UIKey.scoreZero(lang, ["stat": part.stat.map(statName) ?? "", "n": Format.num(part.hits ?? 0, lang)])
            case .health, .morale, .education:
                let stat = StatKey(rawValue: part.key.rawValue) ?? .health
                label = UIKey.scoreStat(lang, ["stat": statName(stat), "v": Format.num(part.value ?? 0, lang),
                                               "w": Format.num(content.config.score.stats[stat], lang)])
            }
            return SumRow(id: index, label: label, value: Format.signed(part.amount, lang), penalty: part.amount < 0)
        }
        var notes: [String] = []
        if score.tier == .rent { notes.append(UIKey.scoreRent(lang)) }
        if !score.ranked { notes.append(UIKey.scoreUnranked(lang)) }
        let style = lastStyle(run)
        var letterContext = baseContext(run)
        letterContext.money = rounded(result)
        letterContext.ending = run.ending
        letterContext.events = STATS.filter { run.zeroCount[$0] > 0 }
            .map { statName($0) + (lang == .ar ? " وصلت للصفر" : " hit zero") }
        let letter = familyLine(
            "letter:\(run.seed):\(lang.rawValue)", kind: .letter, who: nil,
            fallback: library.voice.letter(net: rounded(result), debt: rounded(debt), stats: letterStats,
                                           style: style, tone: ending.tone.rawValue, lang: lang),
            context: letterContext)
        return EndingPage(
            tone: ending.tone.rawValue,
            eyebrow: run.endReason == .rent ? UIKey.endEarly(lang) : UIKey.payday(lang),
            title: plain(ending.title),
            text: plain(ending.text),
            letter: letter,
            reading: style.flatMap { UIKey(rawValue: "style_\($0)") }.map { UIKey.readYou(lang, ["style": $0(lang)]) },
            net: Format.money(result, lang, signed: true),
            netNegative: result < 0,
            rows: rows,
            stats: statLines(run),
            scoreTotal: Format.signed(score.total, lang),
            scoreRows: scoreRows,
            scoreNotes: notes,
            rentUnpaid: score.tier == .rent,
            facts: pickFacts(content, seed: run.seed, count: 4).map {
                FactRow(id: $0.id, text: $0.text[lang], source: $0.source, url: URL(string: $0.url))
            },
            seedLine: UIKey.monthNo(lang, ["seed": String(run.seed)]),
            board: room.flatMap(board))
    }

    private func waitPage(_ room: RoomUI) -> WaitPage {
        let finished = room.phase == .finished
        let host = room.isHost && !finished
        let late = canPlayLate(room)
        let message: String = if room.gone { UIKey.roomNotFound(lang) }
            else if !room.joined { UIKey.connecting(lang) }
            else if late { UIKey.roomMovedOn(lang) }
            else if finished { UIKey.roomFinished(lang) }
            else if host { UIKey.youHost(lang) }
            else { UIKey.waitHost(lang) }
        let roster = room.players.sorted { $0.floor < $1.floor }.map {
            RosterRow(id: $0.id, name: $0.name, floor: UIKey.yourFloor(lang, ["n": Format.num($0.floor, lang)]),
                      isMe: $0.id == room.playerID, connected: $0.connected)
        }
        return WaitPage(
            code: room.code, name: room.name,
            floor: room.floor > 0 ? UIKey.yourFloor(lang, ["n": Format.num(room.floor, lang)]) : nil,
            roster: roster, count: UIKey.inRoom(lang, ["n": Format.num(room.players.count, lang)]),
            message: message, canStart: host && room.joined, busy: roomBusy,
            error: roomError?(lang), retry: roomError != nil && !room.joined, canPlay: late)
    }

    /// Live standings, in the server's order: only ranked players get a number.
    private func board(_ room: RoomUI) -> Board? {
        guard room.joined else { return nil }
        let finished = room.phase == .finished
        let final = finished && !room.stillPlaying
        var rank = 0
        let rows = room.standings.compactMap { id in room.players.first { $0.id == id } }.map { player in
            if player.ranked { rank += 1 }
            let rent = player.tier == "rent"
            var status = player.ended ? UIKey.hostDone(lang)
                : player.day > 0 ? UIKey.hostDay(lang, ["d": Format.num(player.day, lang)]) : UIKey.hostNotYet(lang)
            if rent { status += " · " + UIKey.hostRent(lang) }
            return BoardRow(
                id: player.id, rank: player.ranked ? Format.num(rank, lang) : "·", name: player.name, status: status,
                points: (player.total < 0 ? "\u{2212}" : "") + Format.num(abs(player.total), lang), isMe: player.id == room.playerID,
                ranked: player.ranked, rentUnpaid: player.ranked && rent,
                first: final && rank == 1 && player.ranked && !rent)
        }
        return Board(title: (final ? UIKey.roomBoardFinal : UIKey.roomBoard)(lang), rows: rows,
                     note: final ? nil : (finished ? UIKey.roomBoardOpen : UIKey.roomBoardWait)(lang))
    }

    /// The seeded shuffle of `pickFacts`, so a month number always shows the same facts.
    func pickFacts(_ content: Content, seed: Int, count: Int) -> [Fact] {
        var list = content.facts
        var a = UInt32(truncatingIfNeeded: seed)
        func random() -> Double {
            a = a &+ 0x6d2b79f5
            var x = (a ^ (a >> 15)) &* (1 | a)
            x = (x &+ ((x ^ (x >> 7)) &* (61 | x))) ^ x
            return Double(x ^ (x >> 14)) / 4_294_967_296
        }
        var i = list.count - 1
        while i > 0 {
            list.swapAt(i, Int(random() * Double(i + 1)))
            i -= 1
        }
        return Array(list.prefix(count))
    }

    func shareCard(_ content: Content, _ run: RunState) -> ShareCard {
        let ending = content.endings.first { $0.id == run.ending }
        var stats = statLines(run).map { ShareCard.Stat(icon: $0.icon, label: $0.name, value: Format.num($0.value, lang)) }
        stats.append(ShareCard.Stat(icon: "debt", label: UIKey.debt(lang), value: Format.money(totalDebt(run), lang)))
        return ShareCard(lang: lang, net: net(run), seed: run.seed, endingTitle: ending?.title[lang] ?? "", stats: stats)
    }
}
