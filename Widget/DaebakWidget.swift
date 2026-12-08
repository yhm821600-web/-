import WidgetKit
import SwiftUI
import ActivityKit
import CoreLocation

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }
}

func skyGradient(_ kind: String) -> LinearGradient {
    let c = Daebak.colors(kind)
    return LinearGradient(colors: [Color(hex: c.0), Color(hex: c.1)], startPoint: .top, endPoint: .bottom)
}
func inkColor(_ kind: String) -> Color { kind == "snow" ? Color(hex: 0x1F3550) : .white }

extension View {
    @ViewBuilder func widgetBG(_ kind: String) -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) { skyGradient(kind) }
        } else {
            self.padding().background(skyGradient(kind))
        }
    }
}

@main
struct DaebakBundle: WidgetBundle {
    var body: some Widget {
        DaebakLiveActivity()
        DaebakHomeWidget()
    }
}

// ---------- 다이나믹 아일랜드 · 잠금화면 ----------
struct DaebakLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DaebakAttributes.self) { context in
            let s = context.state
            HStack(spacing: 12) {
                Image("sm_\(s.kind)_\(s.act)").resizable().scaledToFit().frame(width: 84, height: 84)
                VStack(alignment: .leading, spacing: 3) {
                    HStack {
                        Text("대박이").font(.caption.bold()).opacity(0.85)
                        Text("📍\(s.city)").font(.caption).opacity(0.85).lineLimit(1)
                        Spacer()
                        Text("\(s.icon) \(s.temp)°").font(.title3.bold())
                    }
                    Text(s.line).font(.callout.bold()).lineLimit(2).minimumScaleFactor(0.8)
                    Text("\(s.desc) · 최고 \(s.hi)° 최저 \(s.lo)° · 비 \(s.pop)%").font(.caption2).opacity(0.85).lineLimit(1)
                }
            }
            .foregroundColor(inkColor(s.kind))
            .padding(12)
            .background(skyGradient(s.kind))
            .activityBackgroundTint(Color(hex: Daebak.colors(s.kind).1))
            .activitySystemActionForegroundColor(inkColor(s.kind))
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image("sm_\(s.kind)_\(s.act)").resizable().scaledToFit().frame(width: 70, height: 70)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("\(s.icon) \(s.temp)°").font(.title2.bold())
                        Text("최고 \(s.hi)° 최저 \(s.lo)°").font(.caption2).foregroundColor(.gray)
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    Text("대박이 · \(s.city)").font(.caption.bold()).foregroundColor(Color(hex: 0xFFC72C)).lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(s.line).font(.callout.bold()).lineLimit(2).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                }
            } compactLeading: {
                Image(Daebak.faceName(kind: s.kind, act: s.act)).resizable().scaledToFit().frame(width: 26, height: 26)
            } compactTrailing: {
                Text("\(s.icon)\(s.temp)°").font(.caption.bold())
            } minimal: {
                Image(Daebak.faceName(kind: s.kind, act: s.act)).resizable().scaledToFit().frame(width: 22, height: 22)
            }
            .keylineTint(Color(hex: 0xFFC72C))
        }
    }
}

// ---------- 홈 화면 위젯 ----------
struct DaebakEntry: TimelineEntry {
    let date: Date
    let s: DaebakAttributes.ContentState
}

struct DaebakProvider: TimelineProvider {
    func placeholder(in context: Context) -> DaebakEntry {
        DaebakEntry(date: Date(), s: Daebak.state(Wx(), city: Daebak.defaultCity))
    }
    func getSnapshot(in context: Context, completion: @escaping (DaebakEntry) -> Void) {
        completion(placeholder(in: context))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DaebakEntry>) -> Void) {
        Task {
            let d = UserDefaults.standard
            var lat = d.object(forKey: "lat") as? Double ?? Daebak.defaultLat
            var lon = d.object(forKey: "lon") as? Double ?? Daebak.defaultLon
            var city = d.string(forKey: "city") ?? Daebak.defaultCity
            if let loc = CLLocationManager().location {
                lat = loc.coordinate.latitude; lon = loc.coordinate.longitude
                if let c = await Daebak.cityName(loc) { city = c }
                d.set(lat, forKey: "lat"); d.set(lon, forKey: "lon"); d.set(city, forKey: "city")
            }
            let w = await Daebak.fetch(lat: lat, lon: lon)
            let now = Date()
            let start = Date(timeIntervalSince1970: Double(Daebak.slot(now)) * 900)
            var entries: [DaebakEntry] = [DaebakEntry(date: now, s: Daebak.state(w, city: city, at: now))]
            for i in 1...4 {
                let t = start.addingTimeInterval(Double(i) * 900)
                entries.append(DaebakEntry(date: t, s: Daebak.state(w, city: city, at: t)))
            }
            completion(Timeline(entries: entries, policy: .after(start.addingTimeInterval(3600))))
        }
    }
}

struct DaebakHomeView: View {
    @Environment(\.widgetFamily) var family
    let e: DaebakEntry
    var body: some View {
        let s = e.s, ink = inkColor(s.kind)
        Group {
            if family == .systemSmall {
                VStack(spacing: 2) {
                    HStack {
                        Text("\(s.icon) \(s.temp)°").font(.headline.bold())
                        Spacer()
                        Text(s.city).font(.caption2).opacity(0.85).lineLimit(1)
                    }
                    Image("big_\(s.kind)_\(s.act)").resizable().scaledToFit()
                    Text(s.line).font(.caption2.bold()).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.7)
                }
            } else {
                HStack(spacing: 8) {
                    Image("big_\(s.kind)_\(s.act)").resizable().scaledToFit()
                        .frame(width: family == .systemLarge ? 150 : 125)
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text("대박이").font(.caption.bold()).opacity(0.85)
                            Text("📍\(s.city)").font(.caption).opacity(0.85).lineLimit(1)
                        }
                        HStack(alignment: .lastTextBaseline, spacing: 6) {
                            Text("\(s.temp)°").font(.system(size: 34, weight: .bold, design: .rounded))
                            VStack(alignment: .leading) {
                                Text("\(s.icon) \(s.desc)").font(.subheadline.bold())
                                Text("최고 \(s.hi)° 최저 \(s.lo)° · 비 \(s.pop)%").font(.caption2).opacity(0.85)
                            }
                        }
                        Text(s.line).font(.footnote.bold()).lineLimit(2).minimumScaleFactor(0.75)
                            .padding(.horizontal, 9).padding(.vertical, 6)
                            .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(s.kind == "snow" ? 0.6 : 0.22)))
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .foregroundColor(ink)
        .widgetURL(URL(string: "daebak://open"))
        .widgetBG(s.kind)
    }
}

struct DaebakHomeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DaebakHome", provider: DaebakProvider()) { e in
            DaebakHomeView(e: e)
        }
        .configurationDisplayName("대박이")
        .description("날씨 따라 모습이 바뀌는 안전모 대박이")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
