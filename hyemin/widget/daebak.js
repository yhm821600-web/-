// DAEBAK_WIDGET — 대박이 아이폰 홈 화면 위젯 (Scriptable)
// 이 파일은 설치용 짧은 코드가 자동으로 받아서 실행해요. 고치면 모든 아이폰에 자동 반영돼요.
const WVER = '1.0';
const BASE = 'https://raw.githubusercontent.com/yhm821600-web/-/hyemin-updates/hyemin/widget/';
const fm = FileManager.local();
const DIR = fm.joinPath(fm.documentsDirectory(), 'daebak');
if (!fm.fileExists(DIR)) fm.createDirectory(DIR, true);
const P = n => fm.joinPath(DIR, n);
const readJ = (n, d) => { try { return JSON.parse(fm.readString(P(n))); } catch (e) { return d; } };
const writeJ = (n, v) => { try { fm.writeString(P(n), JSON.stringify(v)); } catch (e) { } };
const pick = a => a[Math.floor(Math.random() * a.length)];
const timeout = (pr, ms) => Promise.race([pr, new Promise(r => setTimeout(() => r(null), ms))]);
function setTimeout(fn, ms) { const t = new Timer(); t.timeInterval = ms; t.repeats = false; t.schedule(fn); return t; }

// ---------- 위치 ----------
async function getPlace() {
  const param = (args.widgetParameter || '').trim();
  const saved = readJ('place.json', { lat: 34.7604, lon: 127.6622, name: '여수' });
  if (param) {   // 위젯 편집에서 지역 이름을 적으면 그 지역으로
    const c = readJ('geo.json', {});
    if (c.q === param) return c.place;
    try {
      const j = await new Request('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ko&name=' + encodeURIComponent(param)).loadJSON();
      if (j.results && j.results.length) {
        const r = j.results[0], place = { lat: r.latitude, lon: r.longitude, name: r.name };
        writeJ('geo.json', { q: param, place }); return place;
      }
    } catch (e) { }
    return saved;
  }
  try {
    Location.setAccuracyToThreeKilometers();
    const loc = await timeout(Location.current(), 6000);
    if (loc) {
      let name = saved.name;
      try {
        const g = await timeout(Location.reverseGeocode(loc.latitude, loc.longitude, 'ko_KR'), 4000);
        if (g && g.length) name = g[0].locality || g[0].subAdministrativeArea || g[0].administrativeArea || name;
      } catch (e) { }
      const place = { lat: loc.latitude, lon: loc.longitude, name };
      writeJ('place.json', place); return place;
    }
  } catch (e) { }
  return saved;
}

// ---------- 날씨 (Open-Meteo, 키 필요 없음) ----------
const CODE = c => c >= 95 ? '천둥번개' : c >= 85 ? '눈' : c >= 80 ? '소나기' : c >= 71 ? '눈' : c >= 61 ? '비' : c >= 51 ? '이슬비' : c >= 45 ? '안개' : c === 3 ? '흐림' : c >= 1 ? '구름 조금' : '맑음';
const ICON = (c, day) => c >= 95 ? '⛈️' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? '❄️' : c >= 51 ? '🌧️' : c >= 45 ? '🌫️' : c === 3 ? '☁️' : c >= 1 ? (day ? '⛅' : '☁️') : (day ? '☀️' : '🌙');
async function getWeather(pl) {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + pl.lat + '&longitude=' + pl.lon +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,precipitation,rain,showers,snowfall' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=2&timezone=Asia%2FSeoul';
  try { const j = await new Request(url).loadJSON(); if (j.current) { writeJ('wx.json', j); return j; } } catch (e) { }
  return readJ('wx.json', null);
}
function effCode(c) {
  let code = c.weather_code;
  if (c.snowfall > 0) code = Math.max(code, 71);
  else if ((c.precipitation > 0 || c.rain > 0 || c.showers > 0) && code < 51) code = 61;
  return code;
}
function wxKind(c) {
  const code = effCode(c), t = c.temperature_2m, day = c.is_day === 1;
  return code >= 95 ? 'storm' : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? 'rain' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow'
    : code === 45 || code === 48 ? 'fog' : t <= 3 ? 'cold' : code === 3 ? 'cloud' : !day ? 'night' : t >= 28 ? 'hot' : 'clear';
}

// ---------- 대박이 모습·말 ----------
const ACTS = ['idle', 'dig', 'hammer', 'survey', 'inspect', 'barrow', 'radio'];
function pickAct(now) {
  const h = now.getHours();
  if (h >= 22 || h < 6) return 'sleep';
  return ACTS[Math.floor((now.getHours() * 60 + now.getMinutes()) / 15) % ACTS.length];
}
const ACT_SAY = {
  dig: ['삽질 중! 땅 파는 건 내가 최고!', '영차영차~ 터파기 중이에요'],
  hammer: ['뚝딱뚝딱! 튼튼하게 박는 중', '망치질 중이에요. 손 조심!'],
  survey: ['측량 중! 수평 OK~', '레벨 확인 중이에요'],
  inspect: ['안전점검 중! 체크 완료 ✔', '오늘 점검표 다 채웠어요'],
  barrow: ['흙 나르는 중~ 영차!', '외발수레 운전 중이에요'],
  radio: ['무전 중! 오버~', '현장 연락 중이에요. 오버!']
};
function sayLine(now, kind, act, cur, daily) {
  const h = now.getHours(), m = now.getMinutes(), hm = h * 100 + m;
  if (h >= 22 || h < 6) return pick(['쿨쿨… 내일 봐요 💤', '자는 중… 좋은 꿈 꾸세요', '오늘도 수고 많으셨어요. 푹 쉬어요']);
  if (hm >= 1120 && hm < 1230) return pick(['곧 점심시간! 오늘은 뭐 먹지? 🍚', '점심 맛있게 드세요! 국밥 어때요?', '배꼽시계 울려요~ 밥 먹으러 가요!']);
  if (hm >= 1630 && hm < 1800) return pick(['퇴근 준비! 공구 정리하고 가요 🧰', '오늘도 무사히! 퇴근길 조심해요', '퇴근 시간 다가와요~ 조금만 힘내요!']);
  if (h < 9) return pick(['좋은 아침! 오늘도 안전 제일! ⛑️', 'TBM 잊지 말아요! 좋은 아침~', '굿모닝! 안전모 턱끈 꽉!']);
  if (kind === 'rain' || kind === 'storm') return pick(['비 와요! 미끄럼 조심하세요 ☔', '우산 챙겼어요? 작업 발판 미끄러워요', kind === 'storm' ? '천둥번개! 고소작업은 쉬어요' : '비 오는 날엔 전기 작업 조심!']);
  if (kind === 'snow') return '눈 와요! 결빙 구간 조심하세요 ❄️';
  if (kind === 'cold') return pick(['추워요! 따뜻하게 입어요 🧣', '한파 조심! 손 시리면 쉬어 가요']);
  if (kind === 'hot') return pick(['더워요! 물 자주 마셔요 💧', '폭염 조심! 그늘에서 쉬어 가요']);
  if (daily && daily.precipitation_probability_max && daily.precipitation_probability_max[0] >= 60) return '오늘 비 소식 있어요. 우산 챙겨요!';
  if (Math.random() < 0.5 && ACT_SAY[act]) return pick(ACT_SAY[act]);
  return pick(['오늘도 무재해! 화이팅 💪', '안전은 습관이에요 ⛑️', '잠깐 스트레칭 어때요?', '물 한 잔 마시고 해요~', '대박 나는 하루 되세요!', '정리정돈이 안전의 시작!']);
}

// ---------- 이미지 (한 번 받으면 저장해 두고 씀) ----------
async function dogImage(kind, act) {
  const name = kind + '-' + act + '.png', f = P('img-' + WVER + '-' + name);
  if (fm.fileExists(f)) return fm.readImage(f);
  try { const img = await new Request(BASE + 'img/' + name).loadImage(); fm.writeImage(f, img); return img; } catch (e) { }
  const any = fm.listContents(DIR).find(x => x.startsWith('img-'));
  return any ? fm.readImage(P(any)) : null;
}

const BG = {
  clear: ['#7FD0FF', '#2E8BE6'], hot: ['#FFC26B', '#FF7A45'], cloud: ['#A7B6C2', '#66798A'], fog: ['#C3CCD3', '#86959F'],
  rain: ['#6874C9', '#3A4656'], storm: ['#4E5D6B', '#1F2A33'], snow: ['#EAF4FF', '#A9D2F5'], cold: ['#9FDCFA', '#4AB3E8'], night: ['#2D3A8C', '#0E1636']
};

// ---------- 위젯 그리기 ----------
async function build(family) {
  const now = new Date();
  const pl = await getPlace();
  const w = await getWeather(pl);
  const cur = w ? w.current : null;
  const kind = cur ? wxKind(cur) : 'clear';
  const act = pickAct(now);
  const img = await dogImage(kind, act);
  const fg = kind === 'snow' ? new Color('#1F3550') : Color.white();
  const sub = kind === 'snow' ? new Color('#1F3550', 0.75) : new Color('#ffffff', 0.85);

  const wd = new ListWidget();
  const g = new LinearGradient(); g.colors = BG[kind].map(c => new Color(c)); g.locations = [0, 1];
  wd.backgroundGradient = g;
  wd.url = 'https://search.naver.com/search.naver?query=' + encodeURIComponent(pl.name + ' 날씨');
  const next = new Date(now.getTime() + 15 * 60000); wd.refreshAfterDate = next;

  const temp = cur ? Math.round(cur.temperature_2m) + '°' : '--';
  const icon = cur ? ICON(effCode(cur), cur.is_day === 1) : '';
  const desc = cur ? CODE(effCode(cur)) : '날씨 확인 중';
  const daily = w ? w.daily : null;
  const hi = daily ? Math.round(daily.temperature_2m_max[0]) : null, lo = daily ? Math.round(daily.temperature_2m_min[0]) : null;
  const pop = daily && daily.precipitation_probability_max ? daily.precipitation_probability_max[0] : null;
  const line = sayLine(now, kind, act, cur, daily);
  const T = (st, s, size, bold, col) => { const t = st.addText(s); t.font = bold ? Font.boldRoundedSystemFont(size) : Font.roundedSystemFont(size); t.textColor = col || fg; return t; };

  if (family === 'small') {
    wd.setPadding(10, 10, 8, 10);
    const top = wd.addStack(); top.centerAlignContent();
    T(top, icon + ' ' + temp, 17, true); top.addSpacer();
    const c = T(top, pl.name, 11, false, sub); c.lineLimit = 1;
    wd.addSpacer(2);
    const ir = wd.addStack(); ir.addSpacer();
    if (img) { const wi = ir.addImage(img); wi.imageSize = new Size(92, 92); }
    ir.addSpacer();
    wd.addSpacer(2);
    const l = T(wd, line, 11, true); l.lineLimit = 2; l.minimumScaleFactor = 0.7; l.centerAlignText();
    return wd;
  }

  wd.setPadding(12, 10, 12, 14);
  const row = wd.addStack(); row.centerAlignContent();
  if (img) { const wi = row.addImage(img); wi.imageSize = family === 'large' ? new Size(150, 150) : new Size(130, 130); }
  row.addSpacer(8);
  const col = row.addStack(); col.layoutVertically();
  const h = col.addStack(); h.centerAlignContent();
  T(h, '대박이', 13, true, sub); h.addSpacer(6); const pn = T(h, '📍' + pl.name, 12, false, sub); pn.lineLimit = 1; h.addSpacer();
  const tt = col.addStack(); tt.bottomAlignContent();
  T(tt, temp, 34, true); tt.addSpacer(6);
  const dd = tt.addStack(); dd.layoutVertically(); T(dd, icon + ' ' + desc, 14, true);
  if (hi !== null) T(dd, '최고 ' + hi + '° 최저 ' + lo + '°' + (pop !== null ? ' · 비 ' + pop + '%' : ''), 11, false, sub);
  col.addSpacer(6);
  const bub = col.addStack(); bub.backgroundColor = new Color('#ffffff', kind === 'snow' ? 0.6 : 0.22); bub.cornerRadius = 12; bub.setPadding(6, 9, 6, 9);
  const bl = T(bub, line, 13, true); bl.lineLimit = 2; bl.minimumScaleFactor = 0.75;
  col.addSpacer(4);
  const tm = col.addStack(); T(tm, '업데이트 ', 9, false, sub); const dt = tm.addDate(now); dt.applyTimeStyle(); dt.font = Font.systemFont(9); dt.textColor = sub;

  if (family === 'large' && w && w.hourly) {
    wd.addSpacer(10);
    const hr = wd.addStack(); hr.backgroundColor = new Color('#ffffff', kind === 'snow' ? 0.5 : 0.15); hr.cornerRadius = 14; hr.setPadding(8, 6, 8, 6);
    const times = w.hourly.time; let start = times.findIndex(t => new Date(t.replace(' ', 'T') + ':00+09:00') > now); if (start < 0) start = 0;
    for (let i = 0; i < 6; i++) {
      const k = start + i * 2; if (k >= times.length) break;
      const c = hr.addStack(); c.layoutVertically(); c.centerAlignContent();
      const hh = parseInt(times[k].slice(11, 13), 10);
      const a = T(c, (hh < 12 ? '오전 ' : '오후 ') + (hh % 12 || 12) + '시', 10, false, sub); a.centerAlignText();
      const b = T(c, ICON(w.hourly.weather_code[k], w.hourly.is_day[k] === 1), 18, false); b.centerAlignText();
      const d = T(c, Math.round(w.hourly.temperature_2m[k]) + '°', 13, true); d.centerAlignText();
      const pp = w.hourly.precipitation_probability ? w.hourly.precipitation_probability[k] : null;
      if (pp !== null && pp !== undefined) { const e = T(c, '💧' + pp + '%', 9, false, sub); e.centerAlignText(); }
      if (i < 5) hr.addSpacer();
    }
    wd.addSpacer();
    const tips = T(wd, '오늘의 안전: ' + pick(['작업 전 TBM 꼭 해요', '고소작업 땐 안전대 걸기', '중장비 근처 접근 금지', '개구부 덮개 확인', '전선 피복 상태 확인', '자재는 정리해서 적재']), 12, true, sub);
    tips.lineLimit = 1;
  }
  return wd;
}

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || 'small'));
} else {
  const a = new Alert();
  a.title = '대박이 위젯 ' + WVER;
  a.message = '홈 화면을 길게 누르고 + → Scriptable 위젯을 추가한 뒤, 위젯을 눌러 Script를 이 스크립트로 고르면 돼요.\n\n미리 볼 크기를 골라 주세요.';
  ['작게', '중간', '크게'].forEach(x => a.addAction(x)); a.addCancelAction('닫기');
  const r = await a.presentSheet();
  if (r >= 0) { const f = ['small', 'medium', 'large'][r]; const wd = await build(f); if (f === 'small') await wd.presentSmall(); else if (f === 'medium') await wd.presentMedium(); else await wd.presentLarge(); }
}
Script.complete();
