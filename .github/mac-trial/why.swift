// A trial only: asks an app to quit as macOS does when it signs out, with the reason and no sign-out.
import Foundation
func code(_ s: String) -> OSType { s.utf8.reduce(0) { $0 << 8 | OSType($1) } }
let event = NSAppleEventDescriptor(eventClass: code("aevt"), eventID: code("quit"), targetDescriptor: NSAppleEventDescriptor(processIdentifier: pid_t(CommandLine.arguments[1])!), returnID: -1, transactionID: 0)
event.setAttribute(CommandLine.arguments[3] == "type" ? NSAppleEventDescriptor(typeCode: code(CommandLine.arguments[2])) : NSAppleEventDescriptor(enumCode: code(CommandLine.arguments[2])), forKeyword: code("why?"))
let start = Date()
do { _ = try event.sendEvent(options: [.waitForReply], timeout: 30); print("  it said yes, or closed", terminator: "") } catch { print("  it said: \(error.localizedDescription)", terminator: "") }
print(String(format: " after %.1f s", Date().timeIntervalSince(start)))
