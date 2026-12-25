import SwiftUI
import UserNotifications

// A bare test app, never part of Petalday, that sets one notice for AT (hour:minute) today, made in the way KIND names, or with LOOK
// says what became of it. Quiet (provisional) permission needs no window. Run by notice-shapes.sh.
func say(_ s: String) { print("NOTICE \(s)"); fflush(stdout) }

func made(_ kind: String, _ at: [Int]) -> DateComponents {
  let day = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: Date())
  var c = DateComponents()
  switch kind {
  case "package": c.calendar = Calendar(identifier: .iso8601)  // as expo-notifications makes it
  case "follow": c.calendar = Calendar(identifier: .iso8601); c.calendar?.timeZone = TimeZone.autoupdatingCurrent
  case "own":  // the same day by whatever calendar this phone uses, and no calendar named
    var g = Calendar(identifier: .gregorian); g.timeZone = TimeZone.current
    let noon = g.date(from: DateComponents(year: day.year, month: day.month, day: day.day, hour: 12))!
    let own = Calendar.current.dateComponents([.era, .year, .month, .day], from: noon)
    return DateComponents(era: own.era, year: own.year, month: own.month, day: own.day, hour: at[0], minute: at[1])
  default: break  // "bare": no calendar at all
  }
  c.year = day.year; c.month = day.month; c.day = day.day; c.hour = at[0]; c.minute = at[1]
  return c
}

func run() async {
  let center = UNUserNotificationCenter.current(), env = ProcessInfo.processInfo.environment
  if env["LOOK"] != nil {
    let came = await center.deliveredNotifications(), waiting = await center.pendingNotificationRequests()
    let next = waiting.compactMap { ($0.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate()?.timeIntervalSinceNow }.map { Int($0 / 60) }
    say("\(came.count) came, \(waiting.count) waiting, minutes to go: \(next)")
    exit(0)
  }
  center.removeAllPendingNotificationRequests(); center.removeAllDeliveredNotifications()
  do { _ = try await center.requestAuthorization(options: [.alert, .sound, .provisional]) } catch { say("not allowed: \(error)"); exit(0) }
  let content = UNMutableNotificationContent()
  content.title = "Test"
  let when = made(env["KIND"] ?? "bare", env["AT"]!.split(separator: ":").map { Int($0)! })
  let one = UNNotificationRequest(identifier: "test", content: content, trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false))
  do { try await center.add(one) } catch { say("refused: \(error)"); exit(0) }
  say("\(await center.pendingNotificationRequests().count) waiting")
  exit(0)
}

@main struct Shapes: App {
  var body: some Scene { WindowGroup { Text("shapes").task { await run() } } }
}
