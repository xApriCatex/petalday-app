// What iOS does with a waiting notice when the phone is in another time zone by the time it is due. The notice is made as the
// notifications package makes it (a calendar in the date, no time zone), stored, and read back by a second run of this program
// that is in another zone, the way iOS's own list outlives the app. Run by .github/workflows/zone-probe.yml.
//   zone-probe make <file> | zone-probe read <file> | zone-probe watch <seconds>
// watch: goes on running and says every few seconds which time zone it finds itself in, while the phone's is changed.
import Foundation
import UserNotifications

let mode = CommandLine.arguments[1], file = URL(fileURLWithPath: CommandLine.arguments[2])
let zone = TimeZone.current
let show = ISO8601DateFormatter()
show.timeZone = zone

if mode == "watch" {
  setvbuf(stdout, nil, _IOLBF, 0)
  var heard = 0
  NotificationCenter.default.addObserver(forName: .NSSystemTimeZoneDidChange, object: nil, queue: nil) { _ in heard += 1 }
  let end = Date().addingTimeInterval(Double(CommandLine.arguments[2])!)
  while Date() < end {
    var now = time(nil), local = tm()
    localtime_r(&now, &local)
    print("  watch: Foundation says \(TimeZone.current.identifier), its calendar \(Calendar.current.timeZone.identifier), localtime \(local.tm_gmtoff / 60) min, told \(heard) times")
    RunLoop.current.run(until: Date().addingTimeInterval(4))
  }
  exit(0)
}

func date(_ calendar: Bool, _ fixed: Bool, follows: TimeZone? = nil, year: Bool = true) -> DateComponents {
  var c = DateComponents()
  if calendar { c.calendar = Calendar(identifier: .iso8601) }
  if let follows { c.calendar?.timeZone = follows }
  if fixed { c.timeZone = zone }
  if year { c.year = 2027 }
  c.month = 2; c.day = 3; c.hour = 19; c.minute = 0
  return c
}

do {
  if mode == "make" {
    let all: [String: UNCalendarNotificationTrigger] = [
      "1 as the package makes it (calendar, no zone)": .init(dateMatching: date(true, false), repeats: false),
      "2 without a calendar": .init(dateMatching: date(false, false), repeats: false),
      "3 with the zone written down (must stay at the old moment)": .init(dateMatching: date(true, true), repeats: false),
      "4 its calendar told to follow the phone (autoupdatingCurrent)": .init(dateMatching: date(true, false, follows: .autoupdatingCurrent), repeats: false),
      "5 the same by the older name (NSTimeZone.local)": .init(dateMatching: date(true, false, follows: NSTimeZone.local), repeats: false),
      "6 without a calendar and without a year": .init(dateMatching: date(false, false, year: false), repeats: false),
    ]
    try NSKeyedArchiver.archivedData(withRootObject: all as NSDictionary, requiringSecureCoding: true).write(to: file)
  }
  let kinds: [AnyClass] = [NSDictionary.self, NSString.self, UNCalendarNotificationTrigger.self]
  let all = try NSKeyedUnarchiver.unarchivedObject(ofClasses: kinds, from: Data(contentsOf: file)) as! [String: UNCalendarNotificationTrigger]
  print("\(mode) in \(zone.identifier)")
  for (name, t) in all.sorted(by: { $0.key < $1.key }) {
    let c = t.dateComponents
    print("  \(name): due \(t.nextTriggerDate().map(show.string(from:)) ?? "never"); its calendar's zone: \(c.calendar?.timeZone.identifier ?? "-"), its own zone: \(c.timeZone?.identifier ?? "-")")
  }
} catch { print("FAILED: \(error)"); exit(1) }
