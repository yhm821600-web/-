import Foundation
import ActivityKit
import CoreLocation

// 다이나믹 아일랜드·잠금화면에 보내는 대박이 상태
struct DaebakAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var kind: String      // clear, hot, cloud, fog, rain, storm, snow, cold, night
        var act: String       // idle, dig, hammer, survey, inspect, barrow, radio, sleep
        var temp: Int
        var icon: String
        var desc: String
        var line: String
        var city: String
        var hi: Int
        var lo: Int
        var pop: Int
    }
    var name: String
}

struct Wx {
    var kind = "clear"
    var temp = 0
    var icon = "☀️"
    var desc = "맑음"
    var hi = 0
    var lo = 0
    var pop = 0
    var ok = false
}

private struct OMResp: Decodable {
    struct Cur: Decodable {
        let temperature_2m: Double
        let weather_code: Int
        let is_day: Int
        let precipitation: Double?
        let rain: Double?
        let showers: Double?
        let snowfall: Double?
    }
    struct Daily: Decodable {
        let temperature_2m_max: [Double?]
        let temperature_2m_min: [Double?]
        let precipitation_probability_max: [Double?]?
    }
    let current: Cur
    let daily: Daily?
}

enum Daebak {
    static let acts = ["idle", "dig", "hammer", "survey", "inspect", "barrow", "radio"]
    static let defaultLat = 34.7604, defaultLon = 127.6622, defaultCity = "여수"

    static func slot(_ d: Date) -> Int { Int(d.timeIntervalSince1970 / 900) }

    static func act(at d: Date) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        let h = c.hour ?? 12, m = c.minute ?? 0
        if h >= 22 || h < 6 { return "sleep" }
        return acts[((h * 60 + m) / 15) % acts.count]
    }

    static func desc(_ c: Int) -> String {
        c >= 95 ? "천둥번개" : c >= 85 ? "눈" : c >= 80 ? "소나기" : c >= 71 ? "눈" : c >= 61 ? "비" : c >= 51 ? "이슬비" : c >= 45 ? "안개" : c == 3 ? "흐림" : c >= 1 ? "구름 조금" : "맑음"
    }
    static func icon(_ c: Int, day: Bool) -> String {
        if c >= 95 { return "⛈️" }
        if (c >= 71 && c <= 77) || c == 85 || c == 86 { return "❄️" }
        if c >= 51 { return "🌧️" }
        if c >= 45 { return "🌫️" }
        if c == 3 { return "☁️" }
        if c >= 1 { return day ? "⛅" : "☁️" }
        return day ? "☀️" : "🌙"
    }
    static func kind(code: Int, temp: Double, day: Bool) -> String {
        if code >= 95 { return "storm" }
        if (code >= 51 && code <= 67) || (code >= 80 && code <= 82) { return "rain" }
        if (code >= 71 && code <= 77) || code == 85 || code == 86 { return "snow" }
        if code == 45 || code == 48 { return "fog" }
        if temp <= 3 { return "cold" }
        if code == 3 { return "cloud" }
        if !day { return "night" }
        if temp >= 28 { return "hot" }
        return "clear"
    }

    static func fetch(lat: Double, lon: Double) async -> Wx {
        let s = "https://api.open-meteo.com/v1/forecast?latitude=\(lat)&longitude=\(lon)&current=temperature_2m,weather_code,is_day,precipitation,rain,showers,snowfall&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=Asia%2FSeoul"
        guard let url = URL(string: s) else { return Wx() }
        do {
            let (data, _) = try await URLSession.shared.data(from: url)
            let r = try JSONDecoder().decode(OMResp.self, from: data)
            let c = r.current
            var code = c.weather_code
            if (c.snowfall ?? 0) > 0 { code = max(code, 71) }
            else if ((c.precipitation ?? 0) > 0 || (c.rain ?? 0) > 0 || (c.showers ?? 0) > 0) && code < 51 { code = 61 }
            let day = c.is_day == 1
            var w = Wx()
            w.kind = kind(code: code, temp: c.temperature_2m, day: day)
            w.temp = Int(c.temperature_2m.rounded())
            w.icon = icon(code, day: day)
            w.desc = desc(code)
            if let d = r.daily {
                w.hi = Int((d.temperature_2m_max.first ?? nil)?.rounded() ?? c.temperature_2m)
                w.lo = Int((d.temperature_2m_min.first ?? nil)?.rounded() ?? c.temperature_2m)
                w.pop = Int((d.precipitation_probability_max?.first ?? nil) ?? 0)
            }
            w.ok = true
            return w
        } catch {
            return Wx()
        }
    }

    static func cityName(_ loc: CLLocation) async -> String? {
        await withCheckedContinuation { cont in
            CLGeocoder().reverseGeocodeLocation(loc, preferredLocale: Locale(identifier: "ko_KR")) { marks, _ in
                let p = marks?.first
                cont.resume(returning: p?.locality ?? p?.subAdministrativeArea ?? p?.administrativeArea)
            }
        }
    }

    private static func pick(_ a: [String], _ seed: Int) -> String { a[abs(seed) % a.count] }

    static let actSay: [String: [String]] = [
        "dig": ["삽질 중! 땅 파는 건 내가 최고!", "영차영차~ 터파기 중이에요"],
        "hammer": ["뚝딱뚝딱! 튼튼하게 박는 중", "망치질 중이에요. 손 조심!"],
        "survey": ["측량 중! 수평 OK~", "레벨 확인 중이에요"],
        "inspect": ["안전점검 중! 체크 완료 ✔", "오늘 점검표 다 채웠어요"],
        "barrow": ["흙 나르는 중~ 영차!", "외발수레 운전 중이에요"],
        "radio": ["무전 중! 오버~", "현장 연락 중이에요. 오버!"]
    ]

    static func line(at d: Date, kind: String, act: String, pop: Int) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        let h = c.hour ?? 12, hm = h * 100 + (c.minute ?? 0), s = slot(d)
        if h >= 22 || h < 6 { return pick(["쿨쿨… 내일 봐요 💤", "자는 중… 좋은 꿈 꾸세요", "오늘도 수고 많으셨어요"], s) }
        if hm >= 1120 && hm < 1230 { return pick(["곧 점심시간! 오늘은 뭐 먹지? 🍚", "점심 맛있게 드세요!", "배꼽시계 울려요~ 밥 먹으러 가요!"], s) }
        if hm >= 1630 && hm < 1800 { return pick(["퇴근 준비! 공구 정리하고 가요 🧰", "오늘도 무사히! 퇴근길 조심해요", "퇴근 시간 다가와요~ 조금만 힘내요!"], s) }
        if h < 9 { return pick(["좋은 아침! 오늘도 안전 제일! ⛑️", "TBM 잊지 말아요! 좋은 아침~", "굿모닝! 안전모 턱끈 꽉!"], s) }
        if kind == "rain" || kind == "storm" { return pick(["비 와요! 미끄럼 조심하세요 ☔", "우산 챙겼어요? 발판 미끄러워요", kind == "storm" ? "천둥번개! 고소작업은 쉬어요" : "비 오는 날엔 전기 작업 조심!"], s) }
        if kind == "snow" { return "눈 와요! 결빙 구간 조심하세요 ❄️" }
        if kind == "cold" { return pick(["추워요! 따뜻하게 입어요 🧣", "한파 조심! 손 시리면 쉬어 가요"], s) }
        if kind == "hot" { return pick(["더워요! 물 자주 마셔요 💧", "폭염 조심! 그늘에서 쉬어 가요"], s) }
        if pop >= 60 { return "오늘 비 소식 있어요. 우산 챙겨요!" }
        if s % 2 == 0, let a = actSay[act] { return pick(a, s / 2) }
        return pick(["오늘도 무재해! 화이팅 💪", "안전은 습관이에요 ⛑️", "잠깐 스트레칭 어때요?", "물 한 잔 마시고 해요~", "대박 나는 하루 되세요!", "정리정돈이 안전의 시작!"], s)
    }

    static func state(_ w: Wx, city: String, at d: Date = Date()) -> DaebakAttributes.ContentState {
        let a = act(at: d)
        return .init(kind: w.kind, act: a, temp: w.temp, icon: w.ok ? w.icon : "", desc: w.ok ? w.desc : "날씨 확인 중",
                     line: line(at: d, kind: w.kind, act: a, pop: w.pop), city: city, hi: w.hi, lo: w.lo, pop: w.pop)
    }

    static func faceName(kind: String, act: String) -> String {
        if act == "sleep" { return "face_sleep" }
        switch kind {
        case "rain", "storm": return "face_rain"
        case "hot": return "face_hot"
        case "cold", "snow": return "face_cold"
        default: return "face_normal"
        }
    }

    // 배경 색 (위쪽, 아래쪽)
    static func colors(_ kind: String) -> (UInt32, UInt32) {
        switch kind {
        case "hot": return (0xFFC26B, 0xFF7A45)
        case "cloud": return (0xA7B6C2, 0x66798A)
        case "fog": return (0xC3CCD3, 0x86959F)
        case "rain": return (0x6874C9, 0x3A4656)
        case "storm": return (0x4E5D6B, 0x1F2A33)
        case "snow": return (0xEAF4FF, 0xA9D2F5)
        case "cold": return (0x9FDCFA, 0x4AB3E8)
        case "night": return (0x2D3A8C, 0x0E1636)
        default: return (0x7FD0FF, 0x2E8BE6)
        }
    }
}
