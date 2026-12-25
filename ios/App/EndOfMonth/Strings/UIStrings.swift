// Generated from src/ui/strings.ts (solo-play keys) and the inline strings of src/ui/app.ts.
// The keys after "New wording" are new in the iOS app.

enum UIKey: String, CaseIterable, Sendable {
    case title
    case tagline
    case intro
    case how
    case newMonth
    case `continue`
    case monthNo
    case dayOf
    case morning
    case wallet
    case breaking
    case letsGo
    case evening
    case sleep
    case payday
    case toPayday
    case nothingToday
    case onTab
    case noMoney
    case deducted
    case todayIn
    case todayOut
    case health
    case morale
    case education
    case debt
    case free
    case daily
    case hidden
    case next
    case needsBorrow
    case endEarly
    case monthNet
    case cash
    case owed
    case facts
    case source
    case share
    case shareLine
    case replay
    case again
    case menu
    case back
    case restart
    case quit
    case language
    case sound
    case creditsTitle
    case score
    case scoreStat
    case scoreZero
    case scoreTotal
    case scoreRent
    case scoreUnranked
    case family
    case aiTag
    case letterTitle
    case credits
    case peekHide
    case peekShow
    case style_saver
    case style_borrower
    case style_spender
    case style_balanced
    case readYou
    case joinTitle
    case joinHint
    case yourName
    case joinBtn
    case roomEyebrow
    case yourFloor
    case waitHost
    case readingRoom
    case roomFinished
    case inRoom
    case connecting
    case roomChip
    case roomNotFound
    case roomFull
    case roomStarted
    case roomNetwork
    case singlePlayer
    case multiplayer
    case upToPlayers
    case multiHint
    case roomCodeLabel
    case roomCodeBad
    case hostHere
    case roomOpenFailed
    case youHost
    case hostStartPhone
    case roomBoard
    case roomBoardFinal
    case roomBoardWait
    case you
    case hostDay
    case hostNotYet
    case hostDone
    case hostStopped
    case hostRent
    case hostOffline
    case hostPts
    case hostOpen
    case hostOpenFailed
    case hostIntro
    case hostScan
    case hostOrOpen
    case hostFamilies
    case hostWaiting
    case hostStart
    case hostFinish
    case hostSure
    case hostNewRoom
    case hostBadToken
    case hostMoveIn
    case hostStandings
    case hostFinal
    case hostTop
    case bigScreen
    case playSeed
    case bestMonth
    case ring
    case kind_shock
    case kind_good
    case kind_zero
    case kind_borrow
    case egp
    case cancel
    case done
    case gotIt
    case cost
    case gain
    case rises
    case falls
    case aLot
    case confirmRestart
    case confirmNew
    case confirmLose
    case leaveRoom
    case confirmLeave
    case confirmLeaveMsg
    case shareRoom
    case roomInvite
    case sharedMonth
    case sharedHint
    case sharedField
    case sharedBad
    case play
    case retry
    case liveLines
    case roomBoardOpen
    case roomMovedOn
    case playNow
    case liveLinesNote
}

enum UIStrings {
    static let table: [UIKey: (ar: String, en: String)] = [
        .title: ("آخر الشهر", "End of the Month"),
        .tagline: ("٣٠ يوم. مرتب واحد. وأسعار مابتستناش حد.", "30 days. One salary. Prices that wait for no one."),
        .intro: ("إنت مسؤول عن فلوس بيت محمود. محمود موظف إداري في شركة في مدينة نصر، والمرتب {salary} جنيه بينزل أول الشهر. في البيت حنان ويوسف ومريم وتيتة، والشقة إيجار قديم في شبرا. المطلوب: توصلوا للمرتب الجاي.", "You run the money for Mahmoud's household. Mahmoud is an admin assistant in Nasr City; his salary of {salary} pounds lands on the 1st. At home: Hanan, Youssef, Mariam and Teta, in an old-rent flat in Shubra. The job: make it to the next payday."),
        .how: ("كل يوم فيه قرار أو اتنين. كل اختيار بيوجع حاجة. الأسهم بتوري اللي باين، و«؟» معناها إن فيه حاجات هتبان بعدين.", "Every day brings a decision or two. Every choice hurts something. Arrows show what you can see; \"?\" means some effects show up later."),
        .newMonth: ("ابدأ شهر جديد", "Start a new month"),
        .continue: ("كمّل الشهر", "Continue the month"),
        .monthNo: ("شهر رقم {seed}", "Month #{seed}"),
        .dayOf: ("يوم {d} من {n}", "Day {d} of {n}"),
        .morning: ("صباح الخير", "Good morning"),
        .wallet: ("في المحفظة", "In the wallet"),
        .breaking: ("عاجل", "Breaking"),
        .letsGo: ("يلا بينا", "Let's go"),
        .evening: ("آخر اليوم", "End of the day"),
        .sleep: ("ننام", "Sleep"),
        .payday: ("المرتب نزل!", "Payday!"),
        .toPayday: ("يوم المرتب", "To payday"),
        .nothingToday: ("يوم هادي. محدش صرف حاجة غير الأساسيات.", "A quiet day. Nothing beyond the basics."),
        .onTab: ("على النوتة", "on the tab"),
        .noMoney: ("مفيش فلوس", "no money"),
        .deducted: ("هيتخصم", "Deducted"),
        .todayIn: ("دخل", "In"),
        .todayOut: ("خرج", "Out"),
        .health: ("الصحة", "Health"),
        .morale: ("المعنويات", "Morale"),
        .education: ("المذاكرة", "Schooling"),
        .debt: ("الديون", "Debt"),
        .free: ("ببلاش", "Free"),
        .daily: ("من النهارده كل يوم", "Every day from now"),
        .hidden: ("فيه حاجات مش باينة", "Some effects are hidden"),
        .next: ("كمّل", "Continue"),
        .needsBorrow: ("محتاج تستلف", "You would need to borrow"),
        .endEarly: ("الشهر خلص بدري", "The month ended early"),
        .monthNet: ("صافي الشهر", "The month's net"),
        .cash: ("في الإيد", "Cash"),
        .owed: ("عليك", "Owed"),
        .facts: ("أرقام حقيقية", "Real numbers"),
        .source: ("المصدر", "Source"),
        .share: ("شارك النتيجة", "Share your result"),
        .shareLine: ("خلّصت الشهر بـ {n} جنيه. تقدر تعمل أحسن؟", "I ended the month at {n} EGP. Could you do better?"),
        .replay: ("نفس الشهر تاني", "Replay this month"),
        .again: ("شهر جديد", "New month"),
        .menu: ("القايمة", "Menu"),
        .back: ("رجوع", "Back"),
        .restart: ("ابدأ الشهر من الأول", "Restart this month"),
        .quit: ("الشاشة الرئيسية", "Main screen"),
        .language: ("English", "عربي"),
        .sound: ("الصوت", "Sound"),
        .creditsTitle: ("الشكر والحقوق", "Credits"),
        .score: ("نقط الشهر", "Month score"),
        .scoreStat: ("{stat} {v} × {w}", "{stat} {v} × {w}"),
        .scoreZero: ("{stat} وصلت للصفر × {n}", "{stat} hit zero × {n}"),
        .scoreTotal: ("المجموع", "Total"),
        .scoreRent: ("الإيجار مندفعش: الشهر ده ترتيبه تحت أي شهر كمل للآخر.", "Rent went unpaid: this month ranks below every month that made it to payday."),
        .scoreUnranked: ("شهر متعدّل: النقط مش داخلة الترتيب.", "Tuned run: this score is not ranked."),
        .family: ("العيلة", "The family"),
        .aiTag: ("مكتوب بالذكاء الاصطناعي", "AI-written"),
        .letterTitle: ("جواب من البيت", "A letter from home"),
        .credits: ("عيلة خيالية. أسعار حقيقية من نوفمبر ٢٠٢٦.", "A fictional family. Real prices from November 2026."),
        .peekHide: ("شوف المشهد", "See the scene"),
        .peekShow: ("رجّع الكارت", "Back to the card"),
        .style_saver: ("بيحوّش", "a saver"),
        .style_borrower: ("بيستلف عشان يعدّي", "a borrower"),
        .style_spender: ("بيصرف على البيت", "a spender on the home"),
        .style_balanced: ("ماشي بالمعقول", "a balanced one"),
        .readYou: ("الشهر قرأك على إنك {style}", "The month read you as {style}"),
        .joinTitle: ("انضم للشهر", "Join the month"),
        .joinHint: ("كله بيلعب نفس الشهر بنفس المرتب ونفس المفاجآت. اكتب اسمك وادخل.", "Everyone plays the same month: same salary, same shocks. Type your name and come in."),
        .yourName: ("اسمك", "Your name"),
        .joinBtn: ("ادخل العمارة", "Join the building"),
        .roomEyebrow: ("أوضة {code}", "Room {code}"),
        .yourFloor: ("الدور {n}", "Floor {n}"),
        .waitHost: ("استنى اللي فاتح الأوضة يبدأ الشهر.", "Waiting for whoever opened the room to start the month."),
        .readingRoom: ("الشهر بيقرا الأوضة…", "The month is reading the room…"),
        .roomFinished: ("الشهر خلص في الأوضة دي. بص على الشاشة الكبيرة.", "This room has finished its month. Look at the big screen."),
        .inRoom: ("في الأوضة: {n}", "In the room: {n}"),
        .connecting: ("بنوصّل بالأوضة...", "Connecting to the room..."),
        .roomChip: ("أوضة {code} · الدور {floor}", "Room {code} · floor {floor}"),
        .roomNotFound: ("الأوضة دي مش موجودة أو خلص وقتها. اسأل المضيف على كود جديد.", "That room does not exist or has expired. Ask the host for a new code."),
        .roomFull: ("العمارة كاملة (٨ أدوار).", "The building is full (8 floors)."),
        .roomStarted: ("الشهر بدأ خلاص. تقدر تدخل بس لو كنت فيه قبل كده.", "The month has already started. Only players who were already in can rejoin."),
        .roomNetwork: ("مفيش اتصال بالسيرفر. جرب تاني.", "Cannot reach the server. Try again."),
        .singlePlayer: ("لعب فردي", "Single player"),
        .multiplayer: ("لعب جماعي", "Multiplayer"),
        .upToPlayers: ("لحد {n} لعيبة", "up to {n} players"),
        .multiHint: ("ادخل بكود الأوضة اللي على الشاشة الكبيرة، أو افتح أوضة من الجهاز ده.", "Join with the code on the big screen, or open a room from this device."),
        .roomCodeLabel: ("كود الأوضة (٤ حروف)", "Room code (4 letters)"),
        .roomCodeBad: ("الكود ٤ حروف إنجليزي، زي KQRT.", "The code is 4 letters, like KQRT."),
        .hostHere: ("افتح أوضة جديدة", "Open a new room"),
        .roomOpenFailed: ("مش قادرين نفتح أوضة دلوقتي. جرب تاني.", "Could not open a room right now. Try again."),
        .youHost: ("إنت فاتح الأوضة. قول لصحابك يفتحوا اللعبة، يدوسوا «لعب جماعي» ويكتبوا الكود ده:", "You opened this room. Tell your friends to open the game, tap Multiplayer and type this code:"),
        .hostStartPhone: ("ابدأ الشهر للكل", "Start the month for everyone"),
        .roomBoard: ("ترتيب الأوضة دلوقتي", "Room standings so far"),
        .roomBoardFinal: ("الترتيب النهائي للأوضة", "Final room standings"),
        .roomBoardWait: ("لسه فيه عيلات بتلعب. الترتيب بيتحدث لوحده.", "Some families are still playing. The board updates by itself."),
        .you: ("إنت", "you"),
        .hostDay: ("يوم {d}", "Day {d}"),
        .hostNotYet: ("لسه", "Not yet"),
        .hostDone: ("خلّص", "Done"),
        .hostStopped: ("وقف عند يوم {d}", "Stopped on day {d}"),
        .hostRent: ("الإيجار مندفعش", "Rent unpaid"),
        .hostOffline: ("مش متصل", "Offline"),
        .hostPts: ("نقطة", "pts"),
        .hostOpen: ("افتح أوضة", "Open a room"),
        .hostOpenFailed: ("مش قادرين نفتح أوضة دلوقتي. جرب تاني.", "Could not open a room right now. Try again."),
        .hostIntro: ("شاشة كبيرة للعمارة، وكل عيلة تلعب الشهر من موبايلها. نفس المرتب ونفس المفاجآت للكل.", "One big screen for the building; every family plays the month on a phone. Same salary, same shocks for all."),
        .hostScan: ("افتح اللعبة، دوس «لعب جماعي» واكتب الكود", "Open the game, tap Multiplayer and type the code"),
        .hostOrOpen: ("أو افتح", "or open"),
        .hostFamilies: ("العيلات في العمارة: {n} من {max}", "Families in the building: {n} of {max}"),
        .hostWaiting: ("العمارة فاضية. مستنيين أول عيلة…", "The building is empty. Waiting for the first family…"),
        .hostStart: ("يلا نبدأ الشهر", "Start the month"),
        .hostFinish: ("خلّص الشهر", "Finish now"),
        .hostSure: ("متأكد؟ دوس تاني", "Sure? Tap again"),
        .hostNewRoom: ("أوضة جديدة", "New room"),
        .hostBadToken: ("الجهاز ده مش هو اللي فتح الأوضة.", "This screen did not open the room."),
        .hostMoveIn: ("عيلة {name} سكنت الدور {n}", "{name}'s family moved into floor {n}"),
        .hostStandings: ("الترتيب", "Standings"),
        .hostFinal: ("الترتيب في آخر الشهر", "Standings at the end of the month"),
        .hostTop: ("الأول في العمارة", "Top of the building"),
        .bigScreen: ("اعرض الأوضة على شاشة كبيرة", "Show a room on a big screen"),
        .playSeed: ("العب الشهر اللي اتبعتلك", "Play the shared month"),
        .bestMonth: ("أحسن شهر ليك", "Your best month"),
        .ring: ("دبلة حنان", "Hanan's ring"),
        .kind_shock: ("مفاجأة", "Shock"),
        .kind_good: ("خبر حلو", "Good news"),
        .kind_zero: ("إنذار", "Warning"),
        .kind_borrow: ("سلف", "Borrowing"),
        .egp: ("ج", "EGP"),
        // New wording
        .cancel: ("إلغاء", "Cancel"),
        .done: ("تم", "Done"),
        .gotIt: ("فهمت", "Got it"),
        .cost: ("هتدفع", "You pay"),
        .gain: ("هتكسب", "You get"),
        .rises: ("هيزيد", "goes up"),
        .falls: ("هيقل", "goes down"),
        .aLot: ("كتير", "a lot"),
        .confirmRestart: ("تبدأ الشهر من الأول؟", "Restart this month?"),
        .confirmNew: ("تبدأ شهر جديد؟", "Start a new month?"),
        .confirmLose: ("الشهر اللي شغال دلوقتي هيتمسح.", "The month in progress will be lost."),
        .leaveRoom: ("اخرج من الأوضة", "Leave the room"),
        .confirmLeave: ("تخرج من الأوضة؟", "Leave the room?"),
        .confirmLeaveMsg: ("تقدر ترجع بنفس الكود.", "You can come back with the same code."),
        .shareRoom: ("ابعت الكود لصحابك", "Send the code to friends"),
        .roomInvite: ("تعالى العب آخر الشهر معايا. كود الأوضة: {code}", "Play End of the Month with me. Room code: {code}"),
        .sharedMonth: ("العب شهر صاحبك", "Play a shared month"),
        .sharedHint: ("اكتب رقم الشهر أو الزق لينك اللعبة.", "Type the month number or paste a game link."),
        .sharedField: ("رقم الشهر أو اللينك", "Month number or link"),
        .sharedBad: ("ده مش رقم شهر ولا لينك اللعبة.", "That is not a month number or a game link."),
        .play: ("العب", "Play"),
        .retry: ("جرب تاني", "Try again"),
        .liveLines: ("كلام العيلة المباشر", "Live family lines"),
        .roomBoardOpen: ("لسه فيه عيلات ما خلصتش شهرها.", "Some families have not finished their month."),
        .roomMovedOn: ("الأوضة كملت من غيرك. لسه تقدر تلعب شهرك.", "The room went ahead without you. You can still play your month."),
        .playNow: ("العب الشهر", "Play the month"),
        .liveLinesNote: ("أحداث اللعبة بتتبعت للسيرفر عشان يكتب الكلام ده.", "Game events are sent to the server to write these lines."),
    ]
}
