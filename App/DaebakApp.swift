import SwiftUI
import ActivityKit
import CoreLocation
import BackgroundTasks
import UserNotifications
import WidgetKit

let bgID = "com.daebak.refresh"

final class Model: NSObject, ObservableObject, CLLocationManagerDelegate {
    static let shared = Model()

    @Published var state: DaebakAttributes.ContentState = Daebak.state(Wx(), city: Daebak.defaultCity)
    @Published var running = false
    @Published var message = ""

    private let lm = CLLocationManager()
    private var locWait: CheckedContinuation<CLLocation?, Never>?
    private var tick: Timer?

    override init() {
        super.init()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyThreeKilometers
    }

    // ---- 위치 ----
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        locWait?.resume(returning: locations.last); locWait = nil
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        locWait?.resume(returning: nil); locWait = nil
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways {
            Task { await self.refresh() }
        }
    }
    private func currentLocation() async -> CLLocation? {
        if lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization(); return nil }
        guard lm.authorizationStatus == .authorizedWhenInUse || lm.authorizationStatus == .authorizedAlways else { return nil }
        if locWait != nil { return lm.location }
        return await withCheckedContinuation { (c: CheckedContinuation<CLLocation?, Never>) in
            DispatchQueue.main.async {
                self.locWait = c
                self.lm.requestLocation()
                DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
                    if let w = self.locWait { self.locWait = nil; w.resume(returning: self.lm.location) }
                }
            }
        }
    }

    // ---- 날씨 받고 섬 갱신 ----
    func refresh() async {
        let d = UserDefaults.standard
        var lat = d.object(forKey: "lat") as? Double ?? Daebak.defaultLat
        var lon = d.object(forKey: "lon") as? Double ?? Daebak.defaultLon
        var city = d.string(forKey: "city") ?? Daebak.defaultCity
        if let loc = await currentLocation() {
            lat = loc.coordinate.latitude; lon = loc.coordinate.longitude
            if let c = await Daebak.cityName(loc) { city = c }
            d.set(lat, forKey: "lat"); d.set(lon, forKey: "lon"); d.set(city, forKey: "city")
        }
        let w = await Daebak.fetch(lat: lat, lon: lon)
        if w.ok { d.set(w.kind, forKey: "kind"); d.set(w.temp, forKey: "temp") }
        let s = Daebak.state(w, city: city)
        await MainActor.run { self.state = s }
        await push(s)
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func push(_ s: DaebakAttributes.ContentState) async {
        let content = ActivityContent(state: s, staleDate: Date().addingTimeInterval(40 * 60))
        for a in Activity<DaebakAttributes>.activities { await a.update(content) }
        let on = !Activity<DaebakAttributes>.activities.isEmpty
        await MainActor.run { self.running = on }
    }

    func start() {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            message = "설정 → 대박이 → '실시간 현황'을 켜 주세요."
            return
        }
        if !Activity<DaebakAttributes>.activities.isEmpty { running = true; return }
        do {
            _ = try Activity.request(attributes: DaebakAttributes(name: "대박이"),
                                     content: ActivityContent(state: state, staleDate: Date().addingTimeInterval(40 * 60)),
                                     pushType: nil)
            running = true
            message = "다이나믹 아일랜드에 대박이가 떴어요! (최대 8시간)"
        } catch {
            message = "섬에 띄우지 못했어요: \(error.localizedDescription)"
        }
    }

    func stop() {
        Task {
            for a in Activity<DaebakAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            await MainActor.run { self.running = false; self.message = "대박이를 섬에서 내렸어요." }
        }
    }

    // 앱이 열려 있는 동안 15분마다 모습 바꾸기
    func startTicking() {
        tick?.invalidate()
        tick = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            if Daebak.act(at: Date()) != self.state.act { Task { await self.refresh() } }
        }
    }

    // ---- 백그라운드 갱신 ----
    static func scheduleBG() {
        let r = BGAppRefreshTaskRequest(identifier: bgID)
        r.earliestBeginDate = Date().addingTimeInterval(15 * 60)
        try? BGTaskScheduler.shared.submit(r)
    }
    static func handleBG(_ task: BGAppRefreshTask) {
        scheduleBG()
        let t = Task { await Model.shared.refresh(); task.setTaskCompleted(success: true) }
        task.expirationHandler = { t.cancel() }
    }

    // ---- 평일 아침 알림: 눌러서 앱을 열면 섬에 다시 떠요 ----
    func setupMorning() {
        let c = UNUserNotificationCenter.current()
        c.requestAuthorization(options: [.alert, .sound]) { ok, _ in
            guard ok else { return }
            c.removePendingNotificationRequests(withIdentifiers: (2...6).map { "morning\($0)" })
            for wd in 2...6 {
                var dc = DateComponents(); dc.weekday = wd; dc.hour = 7; dc.minute = 20
                let n = UNMutableNotificationContent()
                n.title = "대박이 출근 준비 완료! ⛑️"
                n.body = "눌러서 대박이를 다이나믹 아일랜드에 띄워요."
                c.add(UNNotificationRequest(identifier: "morning\(wd)", content: n, trigger: UNCalendarNotificationTrigger(dateMatching: dc, repeats: true)))
            }
        }
    }
}

@main
struct DaebakApp: App {
    @StateObject private var m = Model.shared
    @Environment(\.scenePhase) private var phase

    init() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: bgID, using: nil) { task in
            if let t = task as? BGAppRefreshTask { Model.handleBG(t) } else { task.setTaskCompleted(success: false) }
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView().environmentObject(m)
                .onAppear {
                    m.setupMorning()
                    m.startTicking()
                    Task { await m.refresh(); await MainActor.run { m.start() } }
                }
                .onOpenURL { _ in m.start() }
        }
        .onChange(of: phase) { p in
            if p == .active { Task { await m.refresh(); await MainActor.run { m.start() } } }
            if p == .background { Model.scheduleBG() }
        }
    }
}

struct ContentView: View {
    @EnvironmentObject var m: Model
    var body: some View {
        let s = m.state
        let c = Daebak.colors(s.kind)
        let ink: Color = s.kind == "snow" ? Color(red: 0.12, green: 0.2, blue: 0.31) : .white
        ZStack {
            LinearGradient(colors: [hex(c.0), hex(c.1)], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
            VStack(spacing: 14) {
                HStack {
                    Text("📍 \(s.city)").font(.headline)
                    Spacer()
                    Text("\(s.icon) \(s.temp)°").font(.system(size: 30, weight: .bold, design: .rounded))
                }
                Image("big_\(s.kind)_\(s.act)").resizable().scaledToFit().frame(maxHeight: 300)
                Text(s.line).font(.title3.bold()).multilineTextAlignment(.center)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: 16).fill(Color.white.opacity(0.22)))
                Text("\(s.desc) · 최고 \(s.hi)° 최저 \(s.lo)° · 비 \(s.pop)%").font(.subheadline).opacity(0.9)
                Spacer()
                Button(action: { m.running ? m.stop() : m.start() }) {
                    Text(m.running ? "섬에서 내리기" : "다이나믹 아일랜드에 띄우기")
                        .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 16)
                        .background(RoundedRectangle(cornerRadius: 16).fill(Color(red: 1, green: 0.78, blue: 0.17)))
                        .foregroundColor(.black)
                }
                Button(action: { Task { await m.refresh() } }) {
                    Text("날씨 새로고침").font(.subheadline.bold()).padding(.vertical, 8)
                }
                if !m.message.isEmpty { Text(m.message).font(.footnote).multilineTextAlignment(.center).opacity(0.9) }
            }
            .padding(22)
            .foregroundColor(ink)
        }
    }
    func hex(_ v: UInt32) -> Color {
        Color(.sRGB, red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255, opacity: 1)
    }
}
