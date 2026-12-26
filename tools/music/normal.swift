// 防线守卫 · D minor, 4/4. 50 bars at 125 BPM keep the existing 96 s loop.
// Encode the rendered PCM with afconvert -f m4af -d aac@48000 -c 2 -b 89000 -s 0 -q 127 normal.wav normal.m4a
// to stay under 1.1 MB without changing the other tracks' encoding settings.
func guardians() -> Piece {
    let bass = Part("synth bass", 38, -21.3, 0, 0.035, 35, 3150)
    let keys = Part("harpsichord", 6, -26.8, 0.32, 0.42, 165, 4800)
    let lead = Part("first strings", 48, -22.2, -0.08, 0.69, 165, 5600)
    let violin = Part("violin", 40, -31, 0.18, 0.87, 225, 3900)
    let cello = Part("cello", 42, -24.4, -0.28, 0.35, 77, 3900)
    let trem = Part("tremolo strings", 44, -27.2, 0.17, 0.66, 155, 4100)
    let kick = Part("kick", -1, -22.8, 0, 0.045, 40, 5300)
    let snare = Part("snare", -1, -27.8, -0.07, 0.37, 110, 6800)
    let hats = Part("metal", -1, -37.5, 0.25, 0.22, 760, 9000)
    let toms = Part("toms", -1, -28.2, -0.2, 0.25, 68, 6000)

    // Bass, secondary bass note, then four voices shared by the keys and inner strings.
    let dm = [38,45,50,53,57,62], bb = [34,41,50,53,58,62]
    let bbD = [38,41,50,53,58,62], gm = [31,38,50,55,58,62]
    let a7 = [33,40,49,52,55,57], halfDim = [40,46,50,52,55,58]
    let dmF = [41,45,50,53,57,62], ebD = [38,46,51,55,58,63]
    let aCs = [37,40,49,52,55,57], sus = [33,40,50,52,55,57]
    let harmony = [
        dm, bbD, ebD, dm,   dm, bb, gm, a7,
        dm, bb, gm, a7,     dm, gm, halfDim, a7,
        gm, dmF, halfDim, a7, dm, bb, gm, a7,
        dm, ebD, dm, aCs,   gm, bb, halfDim, a7,
        dm, bbD, ebD, dm,   gm, dmF, halfDim, a7,
        dm, ebD, dm, aCs,   bb, gm, halfDim, a7,
        sus, a7
    ]
    let melody = [
        // A. D drops to A, then C sharp pulls straight back to D.
        "62:3 57 61 62 65 64", "62:2 . 58 57:2 . 53",
        "55:2 58 62 63:3 67", "65:2 64 62 57:2 . 57",
        "62:3 57 61 62 69 65", "64 65 62:3 58 57 53",
        "55 57 58:2 62:2 58 55", "57:2 . 61 64:2 69 73",
        // A'. Short answers against the cello.
        "74:3 69 73 74 77 76", "74:2 . 70 69:2 . 65",
        "67:2 70 74 77:2 76 74", "73:2 69 67 65 64 62 61",
        "62:3 57 61 62 69 65", "67:3 62 66 67 70 69",
        "70:2 67 64 62:2 64 67", "69:2 64 61 57:2 . 61",
        // B. Longer bows above uninterrupted eighths.
        "62:4 67:3 65", "64 65 62:4 57:2",
        "58:3 64 67:3 64", "61:4 57:2 61 64",
        "69:4 65:3 64", "62:2 58:2 53 57 58 62",
        "67:3 65 62:2 58 55", "57:2 61 64 67:2 64 61",
        // C. D pedal under E flat, then a descending bass and rising sequence.
        "62 69 65 62 73 74 69 65", "63:2 67 70 75:2 74 70",
        "62 69 65 62 73 74 77 74", "76:2 73 69 67 69 73 76",
        "79:2 74 70 67 70 74 79", "77:2 74 70 65 70 74 77",
        "76:2 70 67 64 67 70 76", "73:2 76 79 81:2 76 73",
        // A''. The opening cell returns with an octave answer.
        "74:3 69 73 74 77 76", "74:2 . 70 69:2 65 62",
        "67:2 70 74 75:3 79", "77:2 76 74 69:2 . 69",
        "70:3 67 69 70 79 77", "76 77 74:3 69 74 77",
        "79:2 76 70 67:2 70 76", "73:3 76 81:2 79 76",
        // Closing pursuit. Two bars over A keep the cadence open across the seam.
        "65:2 62 57 53:2 57 62", "63:3 58 55:2 58 63",
        "65:2 62 57 61 62 65 69", "67:3 64 61:2 . 57",
        "70 74 77:2 74:2 70 65", "67 70 74:2 70:2 67 62",
        "64 67 70:2 76:2 74 70", "69:2 73 76 79:2 76 73",
        "74:3 69 76:2 74:2", "73:2 69 64 58:2 57 61"
    ]
    for (bar, chord) in harmony.enumerated() {
        let t = Double(bar * 4), section = bar / 8, j = bar % 8
        let lift = [0,2,1,4,4,1,2][section] + [3,-1,0,-2,2,0,2,1][j]
        lead.phrase(t, melody[bar], 80 + lift, section == 2 ? 0.98 : 0.88)

        // Short cello strokes against the bass. The tremolo swells toward each cadence.
        let strokes = section == 3 || section == 5 ? [0,1,3,4,5,6,7] : [0,3,4,6]
        for k in strokes {
            let voice = [2,2,2,4,2,2,3,2][k]
            cello.play(t + Double(k) / 2, chord[voice], 0.36, (k % 3 == 0 ? 85 : 67) + lift)
        }
        if section != 1 || j >= 4 {
            for n in [chord[3], chord[4]] {
                trem.play(t, n, 3.82, (section == 3 ? 68 : 56) + lift)
            }
        }
        let arp = [[2,4,3,5,2,4,5,3], [4,2,3,4,5,4,3,2], [2,3,4,5,4,3,2,4]][(section + bar) % 3]
        for k in 0..<8 {
            let b = t + Double(k) * 0.5
            let n = k == 6 ? chord[1] : chord[0]
            bass.play(b, n, k % 2 == 0 ? 0.38 : 0.31, [96,66,79,88,86,68,84,69][k] + lift)

            let rush = section == 3 || (section == 1 && k % 2 == 1) || k == 3 || (j >= 6 && k >= 4)
            let octave = section == 1 || section == 3 || j == 7 || k % 3 == 0 ? 12 : 0
            keys.play(b, chord[arp[k]] + octave, rush ? 0.19 : 0.37, (k % 3 == 0 ? 76 : 63) + lift)
            if rush {
                keys.play(b + 0.25, chord[arp[k] == 2 ? 3 : 2] + 12, 0.17, 59 + lift)
            }
            if k % 2 == 1 || section == 3 {
                hats.play(b, k == 7 && j == 3 ? 46 : 42, 0.19, (k % 2 == 1 ? 55 : 35) + lift)
            }
        }
        kick.play(t, 36, 0.52, 95 + lift)
        kick.play(t + 2, 36, 0.43, 85 + lift)
        kick.play(t + (bar % 2 == 0 ? 1.5 : 2.5), 36, 0.33, 72 + lift)
        snare.play(t + 1, 38, 0.34, 72 + lift)
        snare.play(t + 3, 38, 0.35, 81 + lift)
        if section == 3 || j == 6 {
            snare.play(t + 2.75, 38, 0.18, 49 + lift)
            kick.play(t + 3.5, 36, 0.32, 79 + lift)
        }
        if [0,16,24,32].contains(bar) { hats.play(t, 49, 1.15, 38 + lift) }
        if j % 2 == 0 {
            toms.play(t, 43, 0.65, 74 + lift)
            toms.play(t + 1.5, 45, 0.44, 62 + lift)
        }
        if j == 3 || j == 7 || bar == 49 {
            for k in (j == 3 ? 2 : 0)..<4 {
                toms.play(t + 3 + Double(k) * 0.25, [50,47,45,43][k], 0.23, 61 + k * 8)
            }
        }
    }
    violin.phrase(16, "74:3 69 73 74 81 77 76 77 74:3 70 69 65 67 69 70:2 74:2 70 67 69:4 .:4", 56)
    violin.phrase(64, "70:3 74 79:4 77:3 76 74:4 76:3 79 82:4 81:6 .:2", 62, 0.97)
    violin.phrase(80, "81:4 77:3 76 74:2 70:2 65 69 70 74 79:3 77 74:2 70 67 69:2 73 76 79:2 76 73", 62)
    violin.phrase(112, "82:4 79:4 81:4 77:4 79:4 76:4 73:2 76 79 81:2 79 76", 65)
    violin.phrase(128, "86:3 81 85 86 89 88 86:2 . 82 81:2 77 74 79:2 82 86 87:2 86 82 81:4 77:4", 55)
    violin.phrase(176, "82:3 81 77:4 79:3 77 74:4 76:3 74 70:4 73:6 .:2", 57, 0.97)
    return Piece(name: "normal", bpm: 125, beats: harmony.count * 4,
                 parts: [bass,keys,lead,violin,cello,trem,kick,snare,hats,toms],
                 room: 0.207, mixRMS: -17.8)
}
