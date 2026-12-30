// A trial only: finds words on the screen, and clicks them as a person would.
// press PICTURE PATTERN [last] : prints what it found; exits 3 if it isn't there.
import AppKit
import Vision

let args = CommandLine.arguments
let picture = NSImage(contentsOfFile: args[1])!
let image = picture.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: image).perform([request])
let size = CGDisplayBounds(CGMainDisplayID()).size
var found: [(String, CGPoint)] = []
var all: [String] = []
for seen in request.results ?? [] {
  guard let text = seen.topCandidates(1).first else { continue }
  all.append(text.string)
  guard let range = text.string.range(of: args[2], options: [.regularExpression, .caseInsensitive]) else { continue }
  let box = (try? text.boundingBox(for: range))??.boundingBox ?? seen.boundingBox
  let at = CGPoint(x: box.midX * size.width, y: (1 - box.midY) * size.height)
  if at.y < 60 { continue }  // the Mac's own menus, and the window's title
  found.append((text.string, at))
}
if args.count > 3 && args[3] == "read" { print(all.joined(separator: " | ")); exit(0) }
found.sort { $0.1.y < $1.1.y }
guard let hit = args.count > 3 && args[3] == "last" ? found.last : found.first else {
  print("NOT THERE: \(args[2])"); exit(3)
}
for (type, wait) in [(CGEventType.mouseMoved, 200_000), (.leftMouseDown, 80_000), (.leftMouseUp, 0)] {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: hit.1, mouseButton: .left)?.post(tap: .cghidEventTap)
  usleep(useconds_t(wait))
}
print("pressed \"\(hit.0)\" at \(Int(hit.1.x)),\(Int(hit.1.y))")
