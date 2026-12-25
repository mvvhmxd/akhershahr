import simd

/// What each place is dressed with. Positions were measured on the scene models; things stay behind and
/// beside the subject, and the floor in front of the card is left clear.
extension Dresser {
    static func dressing(_ id: String) -> Dresser {
        var d = Dresser()
        switch id {
        case StageScene.apartmentID: d.flat()
        case "clinic": d.clinic()
        case "school": d.school()
        case "microbus": d.microbus()
        case "stairwell": d.stairwell()
        case "market": d.market()
        case "bills": d.bills()
        case "office": d.office()
        case "kiosk": d.kiosk()
        case "clothes": d.clothes()
        case "repair_shop": d.repairShop()
        case "bread_line": d.breadLine()
        case "gas_cart": d.gasCart()
        case "wedding": d.wedding()
        case "ahwa": d.ahwa()
        case "nile_felucca": d.nile()
        case "street_football": d.football()
        default: break
        }
        return d
    }

    private mutating func flat() {
        let back: Float = -2.6
        // Tea on a brass tray on the low table.
        tube(SIMD3(-0.45, 0.335, 0.3), 0.25, 0.018, "#b8913f", .metal, segments: 22)
        teaGlass(SIMD3(-0.57, 0.344, 0.37)); teaGlass(SIMD3(-0.34, 0.344, 0.4)); teaGlass(SIMD3(-0.3, 0.344, 0.22))
        pot(SIMD3(-0.52, 0.344, 0.2))
        // Cushions on the sofa and one by the rug.
        cushion(SIMD3(-2.74, 0.72, -1.15), "#2f6a7a", yaw: 1.4, roll: 0.15)
        cushion(SIMD3(-2.78, 0.72, 0.05), "#d9a53a", yaw: 1.75, roll: -0.18)
        // Photos, a clock and a shelf of jars on the back wall.
        frame(SIMD3(-2.1, 2.45, back + 0.03), 0.42, 0.32)
        frame(SIMD3(-1.99, 1.98, back + 0.03), 0.22, 0.28, sky: "#e8b98a", land: "#4a6a8a")
        frame(SIMD3(1.15, 2.05, back + 0.03), 0.3, 0.24, sky: "#c9dcea", land: "#b0905a")
        clock(SIMD3(-0.95, 2.68, back + 0.04))
        shelf(SIMD3(1.95, 1.72, back + 0.11), 0.85)
        jars(SIMD3(1.62, 1.74, back + 0.11), count: 4)
        books(SIMD3(2.22, 1.74, back + 0.11), count: 3)
        // Curtains tied back at the window.
        wire(SIMD3(-2.05, 2.48, back + 0.12), SIMD3(0.15, 2.48, back + 0.12), 0.016, "#7a5228", .wood)
        for (x, turn): (Float, Float) in [(-1.93, 1), (0.03, -1)] {
            for k in 0..<3 { tube(SIMD3(x + Float(k) * 0.075 * turn, 1.78, back + 0.1), 0.055, 1.38, k == 1 ? "#d8c49a" : "#c9b184", .fabric, top: 0.04, segments: 8) }
            box(SIMD3(x + 0.075 * turn, 1.5, back + 0.13), SIMD3(0.24, 0.05, 0.1), "#8a2f22", .fabric)
        }
        // By the TV: a plant, a school bag and a broom in the corner.
        plant(SIMD3(2.3, 0, -2.3), size: 0.9)
        bag(SIMD3(0.55, 0, -2.3), "#2f5f9a", yaw: 0.3)
        broom(SIMD3(-3.0, 0, -2.3), lean: 0.14)
        slippers(SIMD3(2.62, 0, 0.55), yaw: -1.2)
        slippers(SIMD3(2.72, 0, 1.5), yaw: -1.9, "#2f6a4a")
        // Power strip and its lead, and a switch plate.
        box(SIMD3(1.05, 0.62, -2.2), SIMD3(0.24, 0.04, 0.09), "#e8e4da")
        cable(SIMD3(1.0, 0.62, -2.2), SIMD3(0.75, 0.02, -2.45), sag: 0.03)
        box(SIMD3(2.35, 1.3, back + 0.02), SIMD3(0.1, 0.14, 0.025), "#efece2")
    }

    private mutating func clinic() {
        // Stock and a scale on the counter.
        boxes(SIMD3(-1.75, 1.03, -1.4), count: 5, size: SIMD3(0.13, 0.17, 0.09), ["#f4f1e8", "#3f9a8a", "#d9573f", "#f4f1e8", "#3f6fae"])
        bottles(SIMD3(1.0, 1.03, -1.45), count: 4, ["#6a3f22", "#f4f1e8", "#6a3f22", "#3f6fae"])
        box(SIMD3(2.0, 1.07, -1.42), SIMD3(0.3, 0.07, 0.22), "#dedbd2", .metal)
        tube(SIMD3(2.0, 1.12, -1.42), 0.11, 0.02, "#b9bcc0", .metal, segments: 16)
        // Stacked cartons, a water bottle stand and a plant at the sides.
        box(SIMD3(-3.45, 0.22, -2.45), SIMD3(0.6, 0.44, 0.5), "#b0844f", .fabric, yaw: 0.12)
        box(SIMD3(-3.4, 0.61, -2.45), SIMD3(0.48, 0.34, 0.42), "#c0955c", .fabric, yaw: -0.2)
        box(SIMD3(-3.4, 0.61, -2.23), SIMD3(0.2, 0.06, 0.008), "#2f7d4a", yaw: -0.2, bevel: 0)
        plant(SIMD3(3.45, 0, -2.45), size: 1.4)
        // A waiting bench.
        for x: Float in [-3.3, -2.75] { stool(SIMD3(x, 0, -0.65), seat: "#4a6a8a", height: 0.45) }
        sign("اغسل إيدك\nقبل الأكل", SIMD3(3.0, 2.55, -2.97), 0.8, 0.52, bg: "#e8f2ee", fg: "#1f5f4a", border: "#2f7d4a")
    }

    private mutating func school() {
        // Copybooks, pencils and bags at the desks.
        for (x, z): (Float, Float) in [(-2.3, -1.55), (-0.4, -1.55), (1.5, -1.55), (-2.3, -0.05), (-0.4, -0.05), (1.5, -0.05)] {
            papers(SIMD3(x - 0.3, 0.755, z), count: 2, yaw: 0.1)
            books(SIMD3(x + 0.32, 0.755, z - 0.04), count: 2, yaw: roll(-0.3, 0.3))
            wire(SIMD3(x - 0.1, 0.765, z + 0.1), SIMD3(x + 0.04, 0.765, z + 0.02), 0.007, "#e0a82c")
            if random.next() < 0.75 { bag(SIMD3(x + 0.88, 0, z + 0.05), ["#a8322a", "#2f5f9a", "#2f7d4a"][Int(random.next() * 3)], yaw: roll(-0.4, 0.4)) }
        }
        // The teacher's desk: a globe, chalk and a ruler.
        tube(SIMD3(2.95, 0.81, -2.45), 0.09, 0.03, "#7a5228", .wood)
        wire(SIMD3(2.95, 0.82, -2.45), SIMD3(2.95, 0.93, -2.45), 0.012, "#b9bcc0", .metal)
        ball(SIMD3(2.95, 1.05, -2.45), 0.14, "#3f7ab0")
        for (dx, dy): (Float, Float) in [(0.05, 0.04), (-0.07, -0.02), (0.02, -0.08)] { ball(SIMD3(2.95 + dx, 1.05 + dy, -2.34), 0.045, "#6a9a4a") }
        box(SIMD3(2.3, 0.83, -2.3), SIMD3(0.2, 0.07, 0.12), "#e9d9a8")
        for k in 0..<4 { wire(SIMD3(2.24 + Float(k) * 0.035, 0.87, -2.3), SIMD3(2.26 + Float(k) * 0.035, 0.93, -2.3), 0.01, k == 1 ? "#e8c43a" : "#f4f1e8") }
        box(SIMD3(-0.2, 1.09, -3.27), SIMD3(0.2, 0.05, 0.08), "#8a5f35", .wood)
        // Wall charts beside the blackboard.
        sign("أ ب ت ث\nج ح خ د", SIMD3(-2.75, 2.15, -3.36), 0.95, 0.7, bg: "#fdf6e3", fg: "#1f3d5c", border: "#c8402f")
        sign("١ ٢ ٣ ٤\n٥ ٦ ٧ ٨", SIMD3(3.1, 2.15, -3.36), 0.95, 0.7, bg: "#fdf6e3", fg: "#2f6b4f", border: "#2f5f9a")
        frame(SIMD3(-3.4, 2.95, -3.36), 0.5, 0.36)
        plant(SIMD3(-3.8, 0, -2.9), size: 1.2)
    }

    private mutating func microbus() {
        // Air conditioners, dishes, laundry and cables across the buildings behind the road.
        airConditioner(SIMD3(-6.3, 3.6, -5.22)); airConditioner(SIMD3(-2.6, 4.9, -5.42)); airConditioner(SIMD3(3.4, 3.9, -5.12))
        dish(SIMD3(-5.3, 4.9, -5.0)); dish(SIMD3(2.3, 5.6, -5.0), yaw: 0.6); dish(SIMD3(0.4, 4.3, -5.15), radius: 0.22)
        laundry(SIMD3(-3.9, 3.95, -5.2), SIMD3(-1.6, 3.95, -5.2), count: 5)
        laundry(SIMD3(4.4, 3.0, -4.95), SIMD3(6.6, 3.05, -4.95), count: 4)
        cable(SIMD3(-9, 4.6, -4.9), SIMD3(-1, 4.2, -5.2), sag: 0.5)
        cable(SIMD3(-1, 4.2, -5.2), SIMD3(8, 5.0, -4.9), sag: 0.6)
        cable(SIMD3(-7, 3.3, -5.1), SIMD3(2.5, 3.5, -5.2), sag: 0.45)
        brickPatch(SIMD3(-7.4, 1.0, -5.34), 1.1, 0.9)
        // By the stop: a bench, a sack, a crate of oranges and a bin.
        box(SIMD3(-4.35, 0.62, -2.6), SIMD3(1.0, 0.07, 0.34), "#8a5f35", .wood)
        for x: Float in [-4.75, -3.95] { box(SIMD3(x, 0.39, -2.6), SIMD3(0.07, 0.42, 0.3), "#3f3a36", .metal) }
        crate(SIMD3(-5.4, 0.16, -2.6), produce: "#e8862a")
        tube(SIMD3(-1.55, 0.5, -2.9), 0.19, 0.68, "#3f6a4a", .metal, top: 0.22, segments: 12)
        ball(SIMD3(-1.5, 0.86, -2.88), 0.1, "#e8e4da", squash: 0.7)
    }

    private mutating func stairwell() {
        // The door: mat, slippers, a bag of bread hung on the handle.
        box(SIMD3(-1.4, 0.012, -2.3), SIMD3(0.95, 0.02, 0.5), "#7a4a2e", .fabric)
        slippers(SIMD3(-0.62, 0.02, -2.3), yaw: 0.3)
        slippers(SIMD3(-2.15, 0.02, -2.45), yaw: -0.2, "#2f6a7a")
        // Meters, pipes and tangled cables.
        wallServices(x: -3.15, z: -2.8, top: 3.9)
        for k in 0..<3 {
            box(SIMD3(-2.75 + Float(k) * 0.27, 2.55, -2.74), SIMD3(0.22, 0.28, 0.08), "#c9c4b4", .metal)
            box(SIMD3(-2.75 + Float(k) * 0.27, 2.6, -2.695), SIMD3(0.12, 0.07, 0.008), "#1f3326", bevel: 0)
            wire(SIMD3(-2.75 + Float(k) * 0.27, 2.69, -2.75), SIMD3(-2.75 + Float(k) * 0.27, 3.0 + Float(k) * 0.05, -2.77), 0.01, "#1a171a")
            cable(SIMD3(-2.75 + Float(k) * 0.27, 3.0 + Float(k) * 0.05, -2.77), SIMD3(-3.15, 3.3 + Float(k) * 0.05, -2.77), sag: 0.03, radius: 0.01)
        }
        // Bucket, broom and plants by the stairs; a child's bicycle wheel under them.
        bucket(SIMD3(-3.05, 0, -2.0))
        broom(SIMD3(-3.3, 0, -1.55), lean: 0.1)
        plant(SIMD3(1.3, 0, -2.45), size: 1.1)
        bag(SIMD3(0.95, 0, -2.55), "#d8cdb4")
        clock(SIMD3(-0.2, 2.85, -2.77), radius: 0.14)
    }

    private mutating func market() {
        // Sacks of rice, lentils and beans, and crates stacked at the sides.
        sack(SIMD3(-2.45, 0.12, -0.55), filling: "#f0ead8"); sack(SIMD3(-2.85, 0.12, -0.85), filling: "#c9702c"); sack(SIMD3(-2.4, 0.12, -1.05), filling: "#7a4a2a")
        crate(SIMD3(-3.5, 0.12, -1.5), produce: "#d9372c", leaf: true)
        crate(SIMD3(-3.45, 0.42, -1.55), yaw: 0.14, produce: "#e8c43a")
        crate(SIMD3(3.35, 0.12, -1.95), produce: "#7a2f6a")
        crate(SIMD3(3.4, 0.42, -2.0), yaw: -0.18, produce: "#5a9a34")
        // A hanging scale, bunches of garlic and onions under the awning.
        wire(SIMD3(1.75, 2.72, -1.2), SIMD3(1.75, 2.3, -1.2), 0.008, "#55504c", .metal)
        tube(SIMD3(1.75, 2.19, -1.2), 0.13, 0.07, "#c9a14a", .metal, segments: 18, pitch: .pi / 2)
        tube(SIMD3(1.75, 2.19, -1.16), 0.095, 0.01, "#f4efe2", segments: 18, pitch: .pi / 2)
        wire(SIMD3(1.75, 2.19, -1.15), SIMD3(1.79, 2.25, -1.15), 0.007, "#a8322a")
        for x: Float in [1.66, 1.84] { wire(SIMD3(1.75, 2.12, -1.2), SIMD3(x, 1.9, -1.2), 0.005, "#55504c") }
        tube(SIMD3(1.75, 1.89, -1.2), 0.14, 0.03, "#b9bcc0", .metal, top: 0.17, segments: 16)
        heap(SIMD3(1.75, 1.93, -1.2), "#d9372c", count: 6, spread: SIMD2(0.07, 0.07), radius: 0.04)
        for (x, hex): (Float, String) in [(-1.85, "#ece2cc"), (-1.55, "#b8622c"), (-1.25, "#ece2cc")] {
            wire(SIMD3(x, 2.66, -1.22), SIMD3(x, 2.4, -1.22), 0.006, "#8a7a5a")
            for k in 0..<6 { ball(SIMD3(x + roll(-0.05, 0.05), 2.42 - Float(k) * 0.055, -1.22 + roll(-0.03, 0.03)), 0.045, hex) }
        }
        // A radio, egg trays and bottles of oil on the back shelf.
        for k in 0..<3 {
            box(SIMD3(-3.0, 1.0 + Float(k) * 0.07, -3.35), SIMD3(0.42, 0.045, 0.3), "#c9b891", .fabric)
            for i in 0..<4 { ball(SIMD3(-3.15 + Float(i) * 0.1, 1.04 + Float(k) * 0.07, -3.24), 0.038, "#f0dcc0") }
        }
        bottles(SIMD3(-2.3, 1.47, -3.3), count: 9, step: 0.12, ["#e0b52c", "#e0b52c", "#8a9a2c"])
        jars(SIMD3(0.9, 1.47, -3.3), count: 7, step: 0.19)
        sign("بلدي وطازة", SIMD3(-3.0, 2.05, -3.42), 1.1, 0.4, bg: "#2f7d4a", border: "#f4f1e8")
    }

    private mutating func bills() {
        // The kitchen counter: pan, kettle, glasses and a dish rack.
        pot(SIMD3(1.95, 0.91, -2.4))
        tube(SIMD3(2.65, 0.96, -2.45), 0.14, 0.1, "#8f9296", .metal, top: 0.17, segments: 16)
        wire(SIMD3(2.8, 0.99, -2.45), SIMD3(3.02, 1.02, -2.38), 0.018, "#222222")
        for k in 0..<3 { teaGlass(SIMD3(0.55 + Float(k) * 0.13, 0.91, -2.35)) }
        for k in 0..<5 { tube(SIMD3(3.2 + Float(k) * 0.06, 1.02, -2.5), 0.1, 0.015, "#eee9de", segments: 16, roll: .pi / 2) }
        // Shelf of jars and a clock above.
        shelf(SIMD3(1.9, 2.3, -2.68), 1.3)
        jars(SIMD3(1.4, 2.32, -2.68), count: 7)
        clock(SIMD3(0.55, 2.62, -2.76))
        // A small table with the bills and a notebook beside the calculator.
        box(SIMD3(-2.0, 0.66, -1.9), SIMD3(0.9, 0.05, 0.6), "#8a5f35", .wood)
        for x: Float in [-2.38, -1.62] { for z: Float in [-2.12, -1.68] { box(SIMD3(x, 0.33, z), SIMD3(0.06, 0.64, 0.06), "#7a5228", .wood) } }
        papers(SIMD3(-2.15, 0.69, -1.9), count: 5, yaw: 0.3)
        box(SIMD3(-1.75, 0.705, -1.82), SIMD3(0.13, 0.03, 0.19), "#35363a", yaw: -0.3)
        box(SIMD3(-1.765, 0.724, -1.865), SIMD3(0.09, 0.006, 0.045), "#9ab89a", yaw: -0.3, bevel: 0)
        teaGlass(SIMD3(-1.68, 0.69, -2.05))
        stool(SIMD3(-2.75, 0, -1.8))
        bucket(SIMD3(-3.2, 0, -2.35), "#c8402f")
        broom(SIMD3(-3.45, 0, -1.7), lean: 0.1)
    }

    private mutating func office() {
        // Files, a stamp, a phone and tea on the desk.
        for (x, n): (Float, Int) in [(-0.6, 7), (0.9, 5)] {
            for k in 0..<n { box(SIMD3(x + roll(-0.02, 0.02), 1.07 + Float(k) * 0.035, -1.95), SIMD3(0.34, 0.03, 0.26), ["#c9a46a", "#7a9ab0", "#b86a5a"][k % 3], .fabric, yaw: roll(-0.15, 0.15), bevel: 0.004) }
        }
        box(SIMD3(-0.15, 1.1, -1.4), SIMD3(0.16, 0.08, 0.14), "#222222")
        cable(SIMD3(-0.2, 1.17, -1.4), SIMD3(-0.08, 1.17, -1.4), sag: -0.05, radius: 0.025, "#222222")
        teaGlass(SIMD3(0.55, 1.05, -1.35))
        papers(SIMD3(0.1, 1.05, -1.5), count: 4, yaw: -0.2)
        // Cartons of old files and a water cooler.
        for (x, y): (Float, Float) in [(-3.3, 0.2), (-3.28, 0.58), (-2.75, 0.2)] {
            box(SIMD3(x, y, -2.5), SIMD3(0.5, 0.36, 0.45), "#b08a55", .fabric, yaw: roll(-0.15, 0.15))
            box(SIMD3(x, y + 0.02, -2.27), SIMD3(0.24, 0.11, 0.008), "#f4f1e8", yaw: 0, bevel: 0)
        }
        papers(SIMD3(-2.75, 0.39, -2.45), count: 6)
        frame(SIMD3(2.35, 2.55, -2.86), 0.55, 0.4)
        plant(SIMD3(3.4, 0, -2.4), size: 1.5)
        sign("من فضلك\nاستنى دورك", SIMD3(-2.05, 1.3, -2.66), 0.85, 0.42, bg: "#fdf6e3", fg: "#8a2f22", border: "#8a2f22")
    }

    private mutating func kiosk() {
        // Soda crates, an ice box, a newspaper stand and a bench.
        for k in 0..<2 {
            box(SIMD3(-2.75, 0.24 + Float(k) * 0.25, -0.75), SIMD3(0.55, 0.22, 0.38), k == 0 ? "#2f5f9a" : "#c8402f")
            bottles(SIMD3(-2.95, 0.22 + Float(k) * 0.25, -0.66), count: 5, step: 0.1)
        }
        box(SIMD3(2.55, 0.55, -0.9), SIMD3(0.9, 0.85, 0.6), "#e8ecef", .metal, bevel: 0.05)
        box(SIMD3(2.55, 1.0, -0.9), SIMD3(0.92, 0.06, 0.62), "#b9c4cc", .metal)
        bottles(SIMD3(2.25, 1.03, -0.9), count: 3, step: 0.16)
        box(SIMD3(2.55, 0.6, -0.59), SIMD3(0.6, 0.3, 0.01), "#2f7ab0", bevel: 0)
        stool(SIMD3(1.75, 0.12, -0.45))
        // Strings of crisp packets and sweets hanging at the sides.
        for x: Float in [-1.2, 0.98] {
            wire(SIMD3(x, 2.1, -0.7), SIMD3(x, 0.95, -0.7), 0.006, "#8a7a5a")
            for k in 0..<6 { box(SIMD3(x, 1.95 - Float(k) * 0.18, -0.68), SIMD3(0.15, 0.14, 0.04), ["#e8c43a", "#c8402f", "#2f7d4a", "#6a3f8a"][(k + (x > 0 ? 2 : 0)) % 4], yaw: roll(-0.3, 0.3), bevel: 0.015) }
        }
        wallServices(x: -4.2, z: -3.6, top: 3.4)
        airConditioner(SIMD3(3.6, 2.75, -3.4))
        cable(SIMD3(-7, 3.3, -3.4), SIMD3(0, 3.1, -3.4), sag: 0.35)
        cable(SIMD3(0, 3.1, -3.4), SIMD3(7, 3.45, -3.4), sag: 0.4)
        crate(SIMD3(-3.6, 0.12, -1.4), yaw: 0.2)
        sign("جرايد ومجلات", SIMD3(3.45, 1.75, -3.52), 1.1, 0.36, bg: "#1f3d5c", border: "#f4f1e8")
        for k in 0..<4 { papers(SIMD3(3.05 + Float(k) * 0.27, 0.12, -3.2), count: 3) }
    }

    private mutating func clothes() {
        // Folded shirts on the counter and shoe boxes on the shelves.
        for (x, n): (Float, Int) in [(-0.2, 4), (0.3, 3), (0.95, 5)] {
            for k in 0..<n { box(SIMD3(x, 1.0 + Float(k) * 0.045, -2.0), SIMD3(0.34, 0.038, 0.28), ["#3f6fae", "#f4f1e8", "#8a2f22", "#2f7d4a", "#d9a53a"][(k + n) % 5], .fabric, yaw: roll(-0.08, 0.08), bevel: 0.014) }
        }
        for y: Float in [1.37, 1.85] { boxes(SIMD3(1.78, y, -2.7), count: 5, size: SIMD3(0.27, 0.13, 0.26), ["#c9a46a", "#e8e4da", "#8a6a4a"]) }
        // A mirror, hat hooks and a rail of bags.
        box(SIMD3(-3.1, 1.35, -2.84), SIMD3(0.7, 1.9, 0.06), "#7a5228", .wood)
        box(SIMD3(-3.1, 1.35, -2.8), SIMD3(0.56, 1.74, 0.02), "#a9c2cc", .metal, bevel: 0)
        for (x, hex): (Float, String) in [(3.1, "#8a2f22"), (3.45, "#2f5f9a")] {
            bag(SIMD3(x, 2.15, -2.75), hex)
        }
        box(SIMD3(3.3, 2.5, -2.86), SIMD3(0.8, 0.05, 0.05), "#8f8a80", .metal)
        bag(SIMD3(-2.9, 0, -0.95), "#d8cdb4", yaw: 0.4)
        plant(SIMD3(3.5, 0, -2.3), size: 1.2)
        clock(SIMD3(2.3, 3.0, -2.86))
    }

    private mutating func repairShop() {
        // Tools hung on a board.
        box(SIMD3(-3.55, 1.75, -3.52), SIMD3(1.15, 0.95, 0.05), "#a87a46", .wood)
        for k in 0..<5 {
            let x = -3.98 + Float(k) * 0.215
            wire(SIMD3(x, 2.08, -3.47), SIMD3(x, 1.72, -3.47), 0.014, "#b9bcc0", .metal)
            box(SIMD3(x, 1.63, -3.47), SIMD3(0.05, 0.17, 0.035), ["#c8402f", "#e8c43a", "#2f5f9a"][k % 3])
        }
        for x: Float in [-3.85, -3.45, -3.1] {
            for i in 0..<12 {
                let a = Float(i) / 12 * 2 * .pi, b = Float(i + 1) / 12 * 2 * .pi
                wire(SIMD3(x + cos(a) * 0.13, 1.42 + sin(a) * 0.11, -3.46), SIMD3(x + cos(b) * 0.13, 1.42 + sin(b) * 0.11, -3.46), 0.012, x < -3.6 ? "#c8402f" : "#222222")
            }
        }
        // The bench: an opened radio, screws, a soldering iron on its stand.
        box(SIMD3(1.0, 1.12, -1.7), SIMD3(0.36, 0.2, 0.18), "#6b4a33", .wood)
        for x: Float in [0.91, 1.1] { tube(SIMD3(x, 1.12, -1.6), 0.055, 0.015, "#c9c4b4", .metal, segments: 14, pitch: .pi / 2) }
        wire(SIMD3(1.12, 1.22, -1.72), SIMD3(1.3, 1.55, -1.75), 0.006, "#b9bcc0", .metal)
        box(SIMD3(1.55, 1.035, -1.5), SIMD3(0.3, 0.012, 0.22), "#2f6a4a")
        for _ in 0..<12 { tube(SIMD3(1.55 + roll(-0.12, 0.12), 1.05, -1.5 + roll(-0.08, 0.08)), 0.012, 0.018, "#b9bcc0", .metal, segments: 6) }
        tube(SIMD3(2.05, 1.06, -1.5), 0.06, 0.06, "#3f3a36", .metal, top: 0.04)
        wire(SIMD3(2.05, 1.08, -1.5), SIMD3(2.2, 1.24, -1.45), 0.02, "#2f5f9a")
        cable(SIMD3(2.2, 1.24, -1.45), SIMD3(2.55, 1.0, -1.3), sag: 0.1)
        // A standing fan waiting for repair, cartons and cables overhead.
        tube(SIMD3(-2.85, 0.15, -1.2), 0.2, 0.04, "#e8e4da", .metal, segments: 16)
        wire(SIMD3(-2.85, 0.15, -1.2), SIMD3(-2.85, 1.1, -1.2), 0.022, "#c9c4b4", .metal)
        tube(SIMD3(-2.85, 1.25, -1.2), 0.24, 0.05, "#8f9296", .metal, segments: 18, pitch: .pi / 2)
        tube(SIMD3(-2.85, 1.25, -1.16), 0.07, 0.05, "#2f5f9a", segments: 12, pitch: .pi / 2)
        box(SIMD3(3.35, 0.34, -2.9), SIMD3(0.6, 0.44, 0.5), "#b0844f", .fabric, yaw: 0.2)
        box(SIMD3(3.3, 0.72, -2.9), SIMD3(0.45, 0.32, 0.4), "#5a5550", .metal, yaw: -0.1)
        cable(SIMD3(-7, 3.2, -3.4), SIMD3(-1.9, 3.35, -3.4), sag: 0.3)
        cable(SIMD3(1.9, 3.35, -3.4), SIMD3(7, 3.1, -3.4), sag: 0.3)
    }

    private mutating func breadLine() {
        // Bread on palm-frond racks.
        func loaf(_ d: inout Dresser, _ at: SIMD3<Float>) { d.tube(at, 0.13, 0.045, "#c99a55", .fabric, top: 0.1, segments: 12) }
        for x: Float in [-0.75, -0.4, 1.25, 1.6] {
            for k in 0..<4 { loaf(&self, SIMD3(x + roll(-0.02, 0.02), 0.99 + Float(k) * 0.045, -3.32)) }
        }
        for (x, y): (Float, Float) in [(3.45, 0.5), (3.45, 0.82)] {
            for k in 0..<9 { box(SIMD3(x - 0.36 + Float(k) * 0.09, y, -2.8), SIMD3(0.035, 0.035, 0.6), "#c9a06a", .wood) }
            for z: Float in [-3.1, -2.5] { box(SIMD3(x, y, z), SIMD3(0.82, 0.045, 0.04), "#a87a46", .wood) }
            for k in 0..<3 { loaf(&self, SIMD3(x - 0.25 + Float(k) * 0.25, y + 0.045, -2.75)) }
        }
        for x: Float in [3.08, 3.82] { box(SIMD3(x, 0.45, -2.8), SIMD3(0.05, 0.75, 0.05), "#a87a46", .wood) }
        // Sacks of flour, a bucket and a fire shovel; a rail for the queue.
        sack(SIMD3(-2.6, 0.12, -2.95), "#e6e0d0"); sack(SIMD3(-3.0, 0.12, -2.75), "#e6e0d0"); sack(SIMD3(2.6, 0.12, -3.05), "#d8cdb4")
        bucket(SIMD3(-2.15, 0.12, -3.0), "#8f9296")
        for x: Float in [-2.2, -1.35, 1.9, 2.75] { tube(SIMD3(x, 0.55, -1.75), 0.025, 0.86, "#3f6a4a", .metal, segments: 8) }
        for (a, b): (Float, Float) in [(-2.2, -1.35), (1.9, 2.75)] { wire(SIMD3(a, 0.95, -1.75), SIMD3(b, 0.95, -1.75), 0.022, "#3f6a4a", .metal) }
        wallServices(x: -4.6, z: -3.6, top: 3.4)
        airConditioner(SIMD3(4.3, 2.7, -3.4))
        cable(SIMD3(-7, 3.6, -3.4), SIMD3(7, 3.55, -3.4), sag: 0.25)
    }

    private mutating func gasCart() {
        let wall: Float = -3.6
        // Spare cylinders, a wrench, crates and a plant along the pavement.
        for (x, z): (Float, Float) in [(2.75, -2.85), (3.15, -2.65)] {
            tube(SIMD3(x, 0.44, z), 0.17, 0.56, "#2f5f9a", .metal, segments: 14)
            ball(SIMD3(x, 0.72, z), 0.17, "#2f5f9a", .metal, squash: 0.45)
            tube(SIMD3(x, 0.83, z), 0.08, 0.1, "#274e80", .metal, segments: 12)
        }
        crate(SIMD3(-3.55, 0.12, -2.9), yaw: 0.1)
        crate(SIMD3(-3.5, 0.42, -2.9), yaw: -0.15, produce: "#e8862a")
        plant(SIMD3(-1.0, 0.12, -3.3), size: 1.3)
        bucket(SIMD3(1.45, 0.12, -3.25))
        brickPatch(SIMD3(3.0, 0.3, wall + 0.03), 1.0, 0.8); brickPatch(SIMD3(4.9, 1.6, wall + 0.03), 0.9, 0.7)
        // The wall: a meter box, pipes, air conditioners, a balcony line of washing and cables.
        wallServices(x: -2.55, z: wall, top: 3.4)
        airConditioner(SIMD3(3.7, 2.6, wall + 0.17))
        laundry(SIMD3(-1.4, 2.95, wall + 0.25), SIMD3(1.1, 2.95, wall + 0.25), count: 5)
        cable(SIMD3(-7, 3.45, wall + 0.2), SIMD3(7, 3.4, wall + 0.2), sag: 0.3)
        sign("ممنوع رمي الزبالة", SIMD3(2.2, 1.75, wall + 0.04), 1.3, 0.34, bg: "#e9e2d0", fg: "#8a2f22", border: "#8a2f22")
    }

    private mutating func wedding() {
        // Balloons either side of the stage, flower stands and bunting.
        for side: Float in [-1, 1] {
            for (dx, dy, hex): (Float, Float, String) in [(0, 2.05, "#e8475a"), (0.28, 1.8, "#f4f1e8"), (-0.24, 1.72, "#e8c43a"), (0.1, 1.5, "#6a9ae0")] {
                let at = SIMD3(side * 3.0 + dx, dy, -3.2 + dx * 0.3)
                ball(at, 0.17, hex, .metal, squash: 1.18)
                wire(at - SIMD3(0, 0.2, 0), SIMD3(side * 3.0, 0.75, -3.2), 0.004, "#e8e2d4")
            }
            tube(SIMD3(side * 3.0, 0.38, -3.2), 0.06, 0.74, "#c9a14a", .metal)
            tube(SIMD3(side * 1.55, 0.55, -2.35), 0.05, 0.4, "#e9e2d0", top: 0.13, segments: 12)
            for _ in 0..<12 {
                ball(SIMD3(side * 1.55 + roll(-0.13, 0.13), 0.8 + roll(0, 0.14), -2.35 + roll(-0.1, 0.1)), 0.055, ["#e8475a", "#f4f1e8", "#e87aa0"][Int(random.next() * 3)])
            }
        }
        bunting(SIMD3(-6, 3.55, -2.6), SIMD3(-0.2, 3.3, -2.6), count: 20)
        bunting(SIMD3(0.2, 3.3, -2.6), SIMD3(6, 3.55, -2.6), count: 20)
        // A drum, and soda on a side table.
        tube(SIMD3(-2.6, 0.3, -1.6), 0.19, 0.5, "#8a2f22", .wood, top: 0.24, segments: 14)
        tube(SIMD3(-2.6, 0.56, -1.6), 0.25, 0.04, "#efe6d0", .fabric, segments: 16)
        bottles(SIMD3(3.25, 0.78, -1.9), count: 6, step: 0.13)
    }

    private mutating func ahwa() {
        // Glasses of tea and a backgammon board on the tables, shishas beside them.
        backgammon(SIMD3(-1.2, 0.885, -1.52), yaw: 0.25)
        teaGlass(SIMD3(-0.9, 0.885, -1.38)); teaGlass(SIMD3(1.45, 0.885, -1.2)); teaGlass(SIMD3(1.8, 0.885, -1.42))
        shisha(SIMD3(-2.35, 0.13, -1.0))
        shisha(SIMD3(2.55, 0.13, -1.05))
        // The counter: coffee pots, more glasses, jars of herbs.
        pot(SIMD3(-1.7, 1.17, -3.1), "#c9a14a")
        for k in 0..<5 { teaGlass(SIMD3(-1.25 + Float(k) * 0.14, 1.17, -3.02)) }
        jars(SIMD3(-0.45, 1.17, -3.15), count: 4)
        // A radio on a shelf, frames, a fan and a menu board.
        shelf(SIMD3(-3.35, 2.55, -3.48), 0.8)
        box(SIMD3(-3.35, 2.72, -3.46), SIMD3(0.46, 0.27, 0.16), "#7a3a22", .wood, bevel: 0.05)
        tube(SIMD3(-3.46, 2.72, -3.37), 0.085, 0.012, "#c9b48a", .fabric, segments: 16, pitch: .pi / 2)
        frame(SIMD3(3.0, 2.45, -3.55), 0.6, 0.44)
        frame(SIMD3(3.62, 2.2, -3.55), 0.34, 0.42, sky: "#e8b98a", land: "#3f6a8a")
        sign("شاي · قهوة\nينسون · كركديه", SIMD3(3.4, 1.55, -3.52), 1.25, 0.6, bg: "#2f4a3a", fg: "#f4efe2", border: "#8a5f35")
        plant(SIMD3(-3.9, 0.12, -2.8), size: 1.4)
        cable(SIMD3(-7, 3.35, -3.45), SIMD3(-1.9, 3.3, -3.45), sag: 0.2)
    }

    private mutating func nile() {
        // A corn seller's grill, a bench, lamp posts and ropes along the bank.
        box(SIMD3(-3.0, 0.82, -0.55), SIMD3(0.8, 0.12, 0.45), "#3f3a36", .metal)
        for x: Float in [-3.33, -2.67] { wire(SIMD3(x, 0.78, -0.55), SIMD3(x, 0.4, -0.55), 0.025, "#3f3a36", .metal) }
        for k in 0..<6 {
            let x = -3.28 + Float(k) * 0.11
            tube(SIMD3(x, 0.92, -0.55), 0.04, 0.28, "#e0b52c", top: 0.02, segments: 8, pitch: .pi / 2)
            ball(SIMD3(x, 0.89, -0.5), 0.018, "#ff7a2a")
        }
        sign("درة مشوي", SIMD3(-3.0, 0.62, -0.3), 0.62, 0.2, bg: "#8a2f22", border: "#f4f1e8")
        for x: Float in [-4.6, 4.3] {
            tube(SIMD3(x, 1.5, -0.95), 0.04, 2.2, "#2a3438", .metal, segments: 8)
            ball(SIMD3(x, 2.68, -0.95), 0.12, "#ffe2a0")
            tube(SIMD3(x, 2.83, -0.95), 0.16, 0.07, "#2a3438", .metal, top: 0.04, segments: 10)
        }
        stool(SIMD3(1.35, 0.4, -0.35))
        teaGlass(SIMD3(1.35, 0.85, -0.35))
        for k in 0..<10 {
            let a = Float(k) / 10 * 2 * .pi, b = Float(k + 1) / 10 * 2 * .pi
            wire(SIMD3(3.45 + cos(a) * 0.17, 0.68 + sin(a) * 0.17, -0.95), SIMD3(3.45 + cos(b) * 0.17, 0.68 + sin(b) * 0.17, -0.95), 0.045, k % 2 == 0 ? "#e8572a" : "#f4f1e8")
        }
        plant(SIMD3(3.9, 0.4, -0.6), size: 1.2)
    }

    private mutating func football() {
        let wall: Float = -5.45
        brickPatch(SIMD3(-1.1, 2.6, wall + 0.02), 1.0, 0.9); brickPatch(SIMD3(1.7, 0.1, wall + 0.02), 1.1, 0.7)
        // Dishes, air conditioners and a shuttered window on the walls of the alley.
        airConditioner(SIMD3(2.5, 2.55, wall + 0.17))
        dish(SIMD3(-2.6, 3.0, wall + 0.3))
        wallServices(x: 3.15, z: wall, top: 4.2)
        for x: Float in [2.3, -2.9] {
            box(SIMD3(x, 1.65, wall + 0.04), SIMD3(0.8, 0.9, 0.06), "#2a2228")
            for side: Float in [-1, 1] { box(SIMD3(x + side * 0.62, 1.65, wall + 0.06), SIMD3(0.4, 0.94, 0.05), "#2f6b4f", .wood) }
        }
        // School bags for goalposts, water bottles, a second ball and crates to sit on.
        bag(SIMD3(-2.35, 0, -2.6), "#2f5f9a", yaw: 0.5); bag(SIMD3(-2.65, 0, -2.45), "#a8322a", yaw: -0.3)
        bottles(SIMD3(-2.1, 0, -2.35), count: 2, step: 0.12, ["#6aaad8"])
        ball(SIMD3(1.9, 0.11, -3.6), 0.11, "#e8862a")
        crate(SIMD3(2.8, 0, -3.2), yaw: 0.4)
        plant(SIMD3(-3.1, 0, -4.6), size: 1.3)
    }
}
