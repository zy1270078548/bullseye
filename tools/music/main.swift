// macOS, offline only. Run from the repository via tools/music/render.sh.
import AVFoundation
import Foundation

let rate = 48000
let format = AVAudioFormat(standardFormatWithSampleRate: Double(rate), channels: 2)!
let bank = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")

struct Note {
    let beat: Double
    let pitch: Int
    let length: Double
    let velocity: Int
}

final class Part {
    let name: String
    let program: Int   // zero-based General MIDI, -1 = standard percussion kit
    let level: Float   // reference level of the stronger 100 ms windows
    let pan: Float
    let send: Float
    let highPass: Float
    let lowPass: Float
    var notes = [Note]()

    init(_ name: String, _ program: Int, _ level: Float, _ pan: Float, _ send: Float,
         _ highPass: Float = 80, _ lowPass: Float = 11000) {
        self.name = name
        self.program = program
        self.level = level
        self.pan = pan
        self.send = send
        self.highPass = highPass
        self.lowPass = lowPass
    }

    func play(_ beat: Double, _ pitch: Int, _ length: Double, _ velocity: Int) {
        notes.append(Note(beat: beat, pitch: pitch, length: length, velocity: velocity))
    }

    // A number is a MIDI pitch, "." a rest, ":n" extends either to n eighth notes.
    func phrase(_ beat: Double, _ score: String, _ velocity: Int, _ gate: Double = 0.88) {
        var t = beat
        for token in score.split(separator: " ") {
            let fields = token.split(separator: ":")
            let length = fields.count == 2 ? Double(fields[1])! / 2 : 0.5
            if fields[0] != "." {
                let accent = (t - beat).truncatingRemainder(dividingBy: 1) == 0 ? 3 : -3
                play(t, Int(fields[0])!, length * gate, velocity + accent)
            }
            t += length
        }
    }
}

struct Piece {
    let name: String
    let bpm: Double
    let beats: Int
    let parts: [Part]
    let room: Float
    let mixRMS: Float
}

// One sampler per stem, with note boundaries scheduled on the PCM sample grid.
func render(_ p: Part, _ samplesPerBeat: Double, _ count: Int) throws -> [Float] {
    let engine = AVAudioEngine()
    let unit = AVAudioUnitSampler()
    engine.attach(unit)
    engine.connect(unit, to: engine.mainMixerNode, format: format)
    try unit.loadSoundBankInstrument(at: bank, program: UInt8(max(0, p.program)),
                                     bankMSB: p.program < 0 ? 120 : 121, bankLSB: 0)
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 2048)
    try engine.start()
    defer { engine.stop() }

    var events = [(frame: Int, note: UInt8, velocity: UInt8)]()
    for (i, n) in p.notes.enumerated() {
        // Fixed, small timing/velocity variations. Keep the percussion downbeats locked.
        let jitter = p.program < 0 ? 0 : Int(175 * sin(Double(i * 73 + p.program)))
        let start = Int((n.beat * samplesPerBeat).rounded()) + 2880 + jitter
        let end = start + Int(n.length * samplesPerBeat)
        let v = n.velocity + (i * 13 % 7) - 3
        events.append((start, UInt8(n.pitch), UInt8(v)))
        events.append((end, UInt8(n.pitch), 0))
    }
    events.sort { ($0.frame, $0.velocity) < ($1.frame, $1.velocity) }
    let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 2048)!
    var dry = [Float](repeating: 0, count: count)
    var pos = 0, index = 0
    var slow: Float = 0, fast: Float = 0
    let hp = 1 - exp(-2 * Float.pi * p.highPass / Float(rate))
    let lp = 1 - exp(-2 * Float.pi * p.lowPass / Float(rate))
    // Fold releases (including the last chord) into the beginning of the same period.
    let stop = count + 5 * rate
    while pos < stop {
        while index < events.count && events[index].frame == pos {
            let event = events[index]
            if event.velocity == 0 {
                unit.stopNote(event.note, onChannel: 0)
            } else {
                unit.startNote(event.note, withVelocity: event.velocity, onChannel: 0)
            }
            index += 1
        }
        let next = index < events.count ? events[index].frame : stop
        let frames = min(next - pos, 2048)
        let status = try engine.renderOffline(AVAudioFrameCount(frames), to: buf)
        precondition(status == .success)
        let ch = buf.floatChannelData!
        for i in 0..<frames {
            let x = (ch[0][i] + ch[1][i]) * 0.5
            slow += hp * (x - slow)
            fast += lp * (x - slow - fast)
            dry[(pos + i) % count] += fast
        }
        pos += frames
    }
    return dry
}

func rms(_ x: ArraySlice<Float>) -> Float {
    sqrt(x.reduce(0) { $0 + $1 * $1 } / Float(x.count))
}

func mix(_ piece: Piece) throws {
    let samplesPerBeat = 60 * Double(rate) / piece.bpm
    let count = Int((Double(piece.beats) * samplesPerBeat).rounded())
    let length = AVAudioFrameCount(count)
    let master = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: length)!
    master.frameLength = length
    let out = master.floatChannelData!
    let hall = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: length)!
    hall.frameLength = length
    let send = hall.floatChannelData!
    for c in 0..<2 {
        out[c].initialize(repeating: 0, count: count)
        send[c].initialize(repeating: 0, count: count)
    }
    for part in piece.parts {
        let x = try render(part, samplesPerBeat, count)
        let blocks = stride(from: 0, to: count, by: 4800).map {
            rms(x[$0..<min(count, $0 + 4800)])
        }.sorted()
        let active = blocks.filter { $0 > blocks.last! * 0.05 }
        let gain = pow(10, part.level / 20) / active[active.count * 4 / 5]
        print(piece.name, part.name, part.notes.count, "notes, trim", 20 * log10(gain))
        for c in 0..<2 {
            let pan = sqrt(1 + (c == 0 ? -part.pan : part.pan))
            let delay = c == 0 ? 1056 : 1296
            for i in 0..<count {
                let y = x[i] * gain * pan
                out[c][i] += y
                send[c][(i + delay) % count] += y * part.send
            }
        }
    }

    // A separate stereo hall return keeps drums clear. Wrap its decay, too.
    let engine = AVAudioEngine()
    let player = AVAudioPlayerNode()
    let room = AVAudioUnitReverb()
    room.loadFactoryPreset(piece.name == "menu" ? .largeHall : .mediumHall)
    room.wetDryMix = 100
    engine.attach(player)
    engine.attach(room)
    engine.connect(player, to: room, format: format)
    engine.connect(room, to: engine.mainMixerNode, format: format)
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 2048)
    player.scheduleBuffer(hall)
    try engine.start()
    player.play()
    let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 2048)!
    var wet = [[Float]](repeating: [Float](repeating: 0, count: count), count: 2)
    for pos in stride(from: 0, to: count + 7 * rate, by: 2048) {
        let status = try engine.renderOffline(2048, to: buf)
        precondition(status == .success)
        for c in 0..<2 {
            let input = buf.floatChannelData![c]
            for i in 0..<2048 { wet[c][(pos + i) % count] += input[i] }
        }
    }
    engine.stop()
    let dryRMS = rms(Array(UnsafeBufferPointer(start: out[0], count: count))[...])
    let wetGain = piece.room * dryRMS / rms(wet[0][...])
    var energy = 0.0
    for c in 0..<2 {
        for i in 0..<count {
            out[c][i] += wet[c][i] * wetGain
            energy += Double(out[c][i] * out[c][i])
        }
    }
    let gain = pow(10, piece.mixRMS / 20) / Float(sqrt(energy / (2 * Double(count))))
    // Stereo-linked envelope with a warm-up from the end of the loop, then a soft peak ceiling.
    var env: Float = 0
    for j in -rate..<count {
        let i = j < 0 ? count + j : j
        let peak = gain * max(abs(out[0][i]), abs(out[1][i]))
        env += (peak - env) * (peak > env ? 0.006 : 0.00016)
        if j < 0 { continue }
        let trim = gain * pow(min(1, 0.26 / max(env, 0.00001)), 0.44)
        for c in 0..<2 {
            let x = out[c][i] * trim
            out[c][i] = abs(x) <= 0.54 ? x : copysign(0.54 + 0.25 * tanh((abs(x) - 0.54) * 4), x)
        }
    }
    // Place the cut at the quietest stereo crossing just before the downbeat.
    // Keep the exact bar length. A sub-ms edge taper suppresses AAC boundary noise.
    var seam = 0, quiet = Float.infinity
    for offset in stride(from: -1440, through: 1440, by: 4) {
        var power: Float = 0
        for k in -24..<24 {
            let i = (offset + k + count) % count
            power += out[0][i] * out[0][i] + out[1][i] * out[1][i]
        }
        if power < quiet { seam = offset; quiet = power }
    }
    for c in 0..<2 {
        let samples = Array(UnsafeBufferPointer(start: out[c], count: count))
        for i in 0..<count { out[c][i] = samples[(i + seam + count) % count] }
        for i in 0..<36 {
            let w = 0.5 - 0.5 * cos(Float.pi * Float(i) / 36)
            out[c][i] *= w
            out[c][count - 1 - i] *= w
        }
    }
    let url = URL(fileURLWithPath: piece.name + ".wav")
    let settings = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Double(rate),
                                 channels: 2, interleaved: true)!.settings
    let file = try AVAudioFile(forWriting: url, settings: settings)
    try file.write(from: master)
}

for name in CommandLine.arguments.dropFirst() {
    switch name {
    case "menu": try mix(sanctuary())
    case "normal": try mix(guardians())
    case "boss": try mix(abyss())
    default: fatalError("Unknown arrangement: " + name)
    }
}
