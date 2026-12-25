import SwiftUI
import UserNotifications

// A bare test app, never part of Petalday: does this simulated iPhone take a notice for later, from any app at all?
// Quiet (provisional) permission needs no window, and is refused and taken as full permission is. Run by takes_notices.sh.
func say(_ s: String) { print("NOTICE \(s)"); fflush(stdout) }

func ask() async {
  let center = UNUserNotificationCenter.current()
  say("asking")  // the phone's notice service can be minutes in answering this after its very first start
  do { _ = try await center.requestAuthorization(options: [.alert, .sound, .provisional]) } catch { say("REFUSED at the permission: \(error)"); exit(0) }
  say("allowed: \(await center.notificationSettings().authorizationStatus.rawValue)")
  let content = UNMutableNotificationContent()
  content.title = "Test"
  let later = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: Date().addingTimeInterval(86400))
  let one = UNNotificationRequest(identifier: "test", content: content, trigger: UNCalendarNotificationTrigger(dateMatching: later, repeats: false))
  do { try await center.add(one) } catch { say("REFUSED: \(error)"); exit(0) }
  let waiting = await center.pendingNotificationRequests().count
  say(waiting == 1 ? "TAKEN" : "REFUSED: said to be taken, but \(waiting) waiting")
  center.removeAllPendingNotificationRequests()
  exit(0)
}

@main struct Notices: App {
  var body: some Scene { WindowGroup { Text("notices").task { await ask() } } }
}
