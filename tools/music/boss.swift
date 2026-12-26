// 深渊领主 · 4/4 with a 3+3+2 accent. The temple's E natural turns to E flat.
// Brass calls, a half-time choral answer, then a double-time string ascent.
func abyss() -> Piece {
    let pedal = Part("contrabass", 43, -23, 0.05, 0.16, 36, 3200)
    let cello = Part("cello", 42, -23.8, -0.25, 0.36, 82, 5100)
    let run = Part("racing strings", 48, -23.5, 0.30, 0.60, 215, 7600)
    let violins = Part("high strings", 40, -28.5, -0.32, 0.89, 290, 4400)
    let brass = Part("trombones", 57, -24.3, -0.15, 0.45, 57, 4600)
    let horns = Part("horns", 60, -24.6, 0.09, 0.6, 107, 4700)
    let choir = Part("choir", 52, -25.9, 0.2, 0.94, 170, 5300)
    let organ = Part("cathedral organ", 19, -26.0, -0.1, 0.72, 76, 3900)
    let timp = Part("timpani", 47, -21.8, 0, 0.35, 42, 4300)
    let drums = Part("war drums", -1, -24.3, 0, 0.27, 45, 7300)
    let metal = Part("cymbals", -1, -36.5, 0.22, 0.64, 670, 9200)
    let chords = [
        [38,45,50,53,57], [38,46,51,55,58], [34,41,50,53,58],
        [33,40,49,52,57], [31,38,50,55,58], [36,43,48,52,55],
        [39,46,51,55,58], [41,48,53,57,60], [33,40,50,52,57]
    ]
    let order = [0,1,2,3, 0,2,4,3, 7,5,2,3, 4,6,2,8, 0,1,4,3, 2,5,0,3, 0,6,2,3]
    let calls = [
        "62:3 57 63 65:2 62", "58:4 55:2 58:2", "53 58 62:2 65:3 62", "61:5 . 57 61",
        "62:2 . 69 65:2 62:2", "70:3 69 65:2 62 58", "55:2 58 62 67:2 65 63", "64:3 61 57:2 .:2",
        "65:4 60:2 65 69", "67:4 64:3 .", "62:3 58 53:2 58:2", "61:5 . 64:2",
        "67:3 65 62:2 58:2", "63:4 58 55 58 63", "65:3 62 58:2 53:2", "52:3 57 62:4",
        "62 62 . 69 65 62 63 65", "67:2 63 58 55:2 58 63", "67:3 70 69 67 65 63", "64:2 . 61 57:3 .",
        "58:2 62 65 70:3 69", "67:2 64 60 64:2 67 72", "69:3 65 62 65 69 74", "73:4 69:2 .:2",
        "62:3 57 63 65 69:2", "70 67 63:2 58:3 55", "53:2 58:2 62:2 65:2", "64:3 61 57:2 .:2"
    ]
    for (bar,index) in order.enumerated() {
        let t = Double(4 * bar), c = chords[index]
        let hush = (8..<16).contains(bar)
        let lift = [4,1,-4,-1,4,6,5][bar/4] + [3,-2,1,-1][bar%4]
        let turn = bar % 4 == 3
        horns.phrase(t, calls[bar], (hush ? 57 : 79) + lift, hush ? 0.97 : 0.86)
        if !hush || bar == 15 {
            brass.play(t, c[2], turn ? 1.84 : 1.25, 85 + lift)
            brass.play(t, c[0], 1.14, 78 + lift)
            brass.play(t + 1.5, c[1], 0.38, 68 + lift)
            brass.play(t + 2, c[3], turn ? 0.67 : 1.36, 75 + lift)
            if !turn { brass.play(t + 3.5, c[2], 0.35, 64 + lift) }
        }
        let roots = hush ? [0,4] : [0,3,4,6]
        for j in roots {
            let time = t + Double(j) / 2
            pedal.play(time, j == 3 ? c[1] : c[0], hush ? 1.86 : (j == 0 ? 1.21 : 0.46), 79 + lift)
            if j == 0 || j == 4 || bar % 4 == 0 {
                timp.play(time, j == 4 ? c[1] : c[0], 0.85, (j == 0 ? 96 : 77) + lift)
            }
        }
        for k in 0..<8 {
            let b = t + Double(k) / 2
            let tone = c[[2,1,2,3,2,1,4,3][k]]
            if !hush || k % 2 == 0 {
                cello.play(b, tone, hush ? 0.81 : 0.32, [86,64,69,80,72,61,78,66][k] + lift)
            }
            if !hush || bar >= 12 {
                let high = c[[2,4,3,2,3,4,2,3][k]] + 12
                let fast = (bar >= 16 && bar < 24) || (!hush && (k % 3 == 2 || k == 0 || k == 7))
                run.play(b, high, fast ? 0.19 : 0.37, (k % 3 == 0 ? 81 : 68) + lift)
                if fast { run.play(b + 0.25, c[k%3 == 0 ? 3 : 2]+12, 0.18, 56 + lift) }
            }
            if bar >= 16 && bar < 24 && k % 2 == 1 { metal.play(b,42,0.17,47) }
        }
        if hush || bar >= 20 || bar % 4 < 2 {
            for n in c[2...4] {
                choir.play(t + 0.04, n + 12, 3.73, (hush ? 81 : 57) + lift)
            }
        }
        if hush || bar % 4 == 0 || bar >= 22 {
            for n in [c[1],c[3],c[4]] { organ.play(t, n, turn ? 2.87 : 3.83, 64 + lift) }
        }
        if bar % 4 == 0 { metal.play(t, bar % 8 == 0 ? 49 : 51, 1.6, 78 + lift) }
        if hush {
            drums.play(t,36,0.7,82)
            drums.play(t+2,43,0.45,71)
        } else {
            for k in [0,3,6] {
                drums.play(t+0.5*Double(k),k == 3 ? 41 : 36,0.43, (k == 0 ? 101 : 82) + lift)
            }
            drums.play(t+2,36,0.37,85 + lift)
            drums.play(t+2,bar % 2 == 0 ? 43 : 40,0.41,77 + lift)
            if bar % 2 == 0 { drums.play(t+3.5,45,0.35,77) }
        }
        if turn {
            for k in 0..<4 {
                let beat = t + 3 + Double(k) * 0.25
                drums.play(beat, [47,45,43,41][k],0.23,63+7*k)
                if bar >= 15 { timp.play(beat, 45, 0.2, 60+8*k) }
            }
        }
    }
    violins.phrase(16, "74:6 .:2 77:4 74:4 79:4 77:2 75:2 76:5 .:3", 65, 0.98)
    violins.phrase(48, "70:3 74 79:4 75:5 74 70:2 65:3 70 74:4 76:6 .:2", 64, 0.99)
    violins.phrase(80, "77:4 82:3 81 79:4 76:2 79:2 81:3 77 74 77 81 86 85:6 .:2", 73, 0.97)
    violins.phrase(96, "81:4 77:2 74:2 75:5 79:3 77:3 74 70:2 77:2 76:4 73:2", 68)
    return Piece(name: "boss", bpm: 140, beats: 112,
                 parts: [pedal,cello,run,violins,brass,horns,choir,organ,timp,drums,metal],
                 room: 0.215, mixRMS: -17.1)
}
