ObjC.import('Cocoa');
function hyeminMain() {
// ---------- 대박 알림 파서 (메일·캘린더·알림센터) ----------
// decodeB64(b64, charset) 는 실행 환경이 제공 (macOS: NSData/NSString)
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bytesToB64(b) {
  var s = '', i;
  for (i = 0; i + 2 < b.length; i += 3) s += B64[b[i] >> 2] + B64[((b[i] & 3) << 4) | (b[i + 1] >> 4)] + B64[((b[i + 1] & 15) << 2) | (b[i + 2] >> 6)] + B64[b[i + 2] & 63];
  if (b.length - i === 1) s += B64[b[i] >> 2] + B64[(b[i] & 3) << 4] + '==';
  else if (b.length - i === 2) s += B64[b[i] >> 2] + B64[((b[i] & 3) << 4) | (b[i + 1] >> 4)] + B64[(b[i + 1] & 15) << 2] + '=';
  return s;
}
function decodeMime(s) {
  s = String(s || '').replace(/(\?=)\s+(=\?)/g, '$1$2');
  return s.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, function (m, cs, enc, txt) {
    try {
      var b64 = txt;
      if (enc.toUpperCase() === 'Q') {
        var bytes = [], t = txt.replace(/_/g, ' ');
        for (var i = 0; i < t.length; i++) {
          if (t[i] === '=' && i + 2 < t.length) { bytes.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; }
          else bytes.push(t.charCodeAt(i) & 255);
        }
        b64 = bytesToB64(bytes);
      }
      var out = decodeB64(b64, cs);
      return out === null ? m : out;
    } catch (e) { return m; }
  });
}
function senderName(from) {
  from = decodeMime(from).trim();
  var m = from.match(/^"?([^"<]*?)"?\s*<([^>]+)>/);
  if (m) return m[1].trim() || m[2];
  return from;
}
function imapSearch(raw) {
  var m = String(raw || '').match(/\* SEARCH([\d ]*)/);
  return m ? m[1].trim().split(/\s+/).filter(Boolean).map(Number) : [];
}
function imapHeaders(raw) {
  raw = String(raw || '').replace(/\r?\n[ \t]+/g, ' ');
  var out = [];
  raw.split(/^\* \d+ FETCH/m).forEach(function (blk) {
    var f = blk.match(/^From:\s*(.*?)\r?$/im), s = blk.match(/^Subject:\s*(.*?)\r?$/im);
    if (!f && !s) return;
    out.push([senderName(f ? f[1] : ''), s ? decodeMime(s[1].trim()) : '(제목 없음)']);
  });
  return out;
}
function unxml(s) {
  return String(s).replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, function (m, v) {
    var map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (map[v]) return map[v];
    return String.fromCharCode(v[1] === 'x' ? parseInt(v.slice(2), 16) : parseInt(v.slice(1), 10));
  });
}
function hrefsIn(xml, inside) {
  var out = [], re = new RegExp('<(?:\\w+:)?' + inside + '[^>]*>([\\s\\S]*?)</(?:\\w+:)?' + inside + '>', 'g'), m;
  while ((m = re.exec(xml || ''))) {
    var hr = /<(?:\w+:)?href[^>]*>([^<]+)<\/(?:\w+:)?href>/g, h;
    while ((h = hr.exec(m[1]))) out.push(unxml(h[1].trim()));
  }
  return out;
}
function calendarsIn(xml) {
  var out = [], re = /<(?:\w+:)?response[\s>][\s\S]*?<\/(?:\w+:)?response>/g, m;
  while ((m = re.exec(xml || ''))) {
    var rt = m[0].match(/<(?:\w+:)?resourcetype[^>]*>([\s\S]*?)<\/(?:\w+:)?resourcetype>/);
    if (!rt || !/<(?:\w+:)?calendar[\s\/>]/.test(rt[1])) continue;
    var h = m[0].match(/<(?:\w+:)?href[^>]*>([^<]+)<\/(?:\w+:)?href>/);
    if (h) out.push(unxml(h[1].trim()));
  }
  return out;
}
function eventsIn(xml) {
  var out = [], re = /<(?:\w+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:\w+:)?calendar-data>/g, d;
  while ((d = re.exec(xml || ''))) {
    var ics = unxml(d[1]);
    if (ics.indexOf('<![CDATA[') === 0) ics = ics.slice(9, -3);
    ics = ics.replace(/\r?\n[ \t]/g, '');
    var vr = /BEGIN:VEVENT([\s\S]*?)END:VEVENT/g, v;
    while ((v = vr.exec(ics))) {
      var b = v[1];
      var prop = function (n) { return b.match(new RegExp('^' + n + '((?:;[^:\\r\\n]*)?):(.*?)\\r?$', 'm')); };
      var ds = prop('DTSTART'); if (!ds) continue;
      var val = ds[2].trim(), ev = { allDay: false }, n = val.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?/);
      if (!n) continue;
      if (!n[4]) { ev.allDay = true; ev.start = new Date(+n[1], n[2] - 1, +n[3]); }
      else if (n[7]) ev.start = new Date(Date.UTC(+n[1], n[2] - 1, +n[3], +n[4], +n[5], +n[6]));
      else ev.start = new Date(+n[1], n[2] - 1, +n[3], +n[4], +n[5], +n[6]);
      var su = prop('SUMMARY'), uid = prop('UID'), org = prop('ORGANIZER');
      ev.title = su ? su[2].replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').trim() : '(제목 없음)';
      ev.key = (uid ? uid[2].trim() : ev.title) + '|' + val;
      if (org) { var cn = org[1].match(/CN="?([^";:]+)/); if (cn) ev.who = cn[1]; }
      out.push(ev);
    }
  }
  return out;
}
function whenText(t) {
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var day = new Date(t); day.setHours(0, 0, 0, 0);
  var diff = Math.round((day - today) / 864e5);
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return (diff === 0 ? '오늘' : diff === 1 ? '내일' : (t.getMonth() + 1) + '월 ' + t.getDate() + '일') + ' ' + p(t.getHours()) + ':' + p(t.getMinutes());
}
// plutil -p 출력 묶음 → 알림 목록
function notifRecords(raw) {
  var out = [];
  String(raw || '').split(/^@@REC /m).forEach(function (blk) {
    var head = blk.match(/^(\d+) (\S+)/); if (!head) return;
    var r = { id: +head[1], app: head[2] };
    var re = /"(titl|subt|body)" => "((?:[^"\\]|\\.)*)"/g, m;
    while ((m = re.exec(blk))) r[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\n/g, ' ').replace(/\\\\/g, '\\');
    out.push(r);
  });
  return out;
}
// ---------- 대박이에게 묻기: 모델 출력 해석 ----------
function parseAnswer(text) {
  var a = { text: String(text || '').trim(), kind: null, names: [], url: null };
  var m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return a;
  try {
    var o = JSON.parse(m[0]);
    if (o.answer) a.text = String(o.answer).trim();
    if (o.open && typeof o.open === 'object') {
      a.kind = o.open.kind || null;
      if (Array.isArray(o.open.names)) a.names = o.open.names.map(String);
      if (o.open.url) a.url = String(o.open.url);
    }
  } catch (e) { }
  return a;
}
function guessNames(q) {
  var kind = /폴더/.test(q) ? 'folder' : /파일/.test(q) ? 'file' : /프로그램|앱|실행/.test(q) ? 'app' : 'any';
  var t = q.replace(/(좀|를|을|에서|에|폴더|파일|프로그램|앱|실행해\s*줘|실행해|실행|열어\s*줘|열어|켜\s*줘|켜|찾아\s*줘|찾아|보여\s*줘|어디\s*있어|어디야|해\s*줘|줘|\?|!|\.|요$)/g, ' ');
  var parts = t.split(/\s+/).filter(function (w) { return w.length >= 2; });
  var all = parts.length > 1 ? [parts.join(' ')].concat(parts) : parts;
  return { kind: kind, names: all };
}
// ---------- 깨우기 브리핑: 날씨·증시 ----------
function wmoText(c) {
  if (c === 0) return '맑음'; if (c <= 2) return '구름 조금'; if (c === 3) return '흐림'; if (c === 45 || c === 48) return '안개';
  if (c >= 51 && c <= 57) return '이슬비'; if (c >= 61 && c <= 67) return '비'; if (c >= 71 && c <= 77) return '눈';
  if (c >= 80 && c <= 82) return '소나기'; if (c >= 85 && c <= 86) return '눈 소나기'; if (c >= 95) return '뇌우'; return '날씨';
}
function weatherLines(json, place) {
  try {
    var r = JSON.parse(json), cu = r.current, d = r.daily;
    var pp = d.precipitation_probability_max && d.precipitation_probability_max[0];
    return [place + ' · ' + wmoText(cu.weather_code) + ' ' + Math.round(cu.temperature_2m) + '°',
      '최고 ' + Math.round(d.temperature_2m_max[0]) + '° / 최저 ' + Math.round(d.temperature_2m_min[0]) + '°' + (pp != null ? ' · 비 올 확률 ' + Math.round(pp) + '%' : '')];
  } catch (e) { return null; }
}
function arrowPct(r) { return (r > 0 ? '▲' : r < 0 ? '▼' : '-') + Math.abs(r).toFixed(2) + '%'; }
function naverIndex(json, label) {
  if (!json) return null;
  var p = json.match(/"closePrice"\s*:\s*"([^"]+)"/), r = json.match(/"fluctuationsRatio"\s*:\s*"?(-?[0-9.]+)/);
  if (!p || !r) return null;
  var rr = parseFloat(r[1]);
  if (/"compareToPreviousPrice"\s*:\s*\{[^}]*"name"\s*:\s*"(FALLING|LOWER_LIMIT)"/.test(json) && rr > 0) rr = -rr;
  return label + ' ' + p[1] + ' ' + arrowPct(rr);
}
function yahooIndex(json, label) {
  if (!json) return null;
  var p = json.match(/"regularMarketPrice"\s*:\s*([0-9.]+)/), c = json.match(/"chartPreviousClose"\s*:\s*([0-9.]+)/);
  if (!p || !c || +c[1] <= 0) return null;
  var price = +p[1], prev = +c[1];
  return label + ' ' + price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + arrowPct((price - prev) / prev * 100);
}
function marketOpen() { var n = new Date(), d = n.getDay(), m = n.getHours() * 60 + n.getMinutes(); return d > 0 && d < 6 && m >= 540 && m <= 930; }
function weatherDay(json, place, day) {
  try {
    var r = JSON.parse(json), d = r.daily;
    var pp = d.precipitation_probability_max ? d.precipitation_probability_max[day] : null;
    var rain = pp != null ? ' · 비 올 확률 ' + Math.round(pp) + '%' : '';
    var hi = Math.round(d.temperature_2m_max[day]), lo = Math.round(d.temperature_2m_min[day]);
    if (day === 0) return [place + ' 지금 · ' + wmoText(r.current.weather_code) + ' ' + Math.round(r.current.temperature_2m) + '°', '오늘 최고 ' + hi + '° / 최저 ' + lo + '°' + rain];
    return [place + ' 내일 · ' + wmoText(d.weather_code[day]), '최고 ' + hi + '° / 최저 ' + lo + '°' + rain];
  } catch (e) { return null; }
}
function weatherPlace(q) {
  var p = q.replace(/(오늘|내일|지금|현재|날씨|기온|온도|어때요|어때|어떄|알려\s*줘|알려|좀|우산|챙겨야\s*해|필요해|비\s*와|눈\s*와|[?!.,~])/g, ' ');
  return p.replace(/\s+/g, ' ').trim().replace(/(은|는|의|에)$/, '').trim();
}
function errorText(type, message) {
  var m = String(message || '').toLowerCase();
  if (m.indexOf('credit balance') >= 0) return 'CREDIT';
  if (type === 'authentication_error') return 'API 키가 맞지 않아. 우클릭 → Claude API 키 설정에서 다시 넣어 줘.';
  if (type === 'permission_error') return '이 API 키로는 쓸 수 없는 기능이래. 키 권한을 확인해 줘.';
  if (type === 'not_found_error' || m.indexOf('model') >= 0) return 'Claude 모델을 찾지 못했어. 대박 업데이트가 필요할 수 있어.';
  if (type === 'rate_limit_error') return '질문이 너무 많았나 봐. 조금 있다 다시 물어봐 줘.';
  if (type === 'overloaded_error' || type === 'api_error') return 'Claude가 지금 바빠. 잠깐 뒤에 다시 물어봐 줘.';
  return type ? 'Claude가 대답을 못 했어. 이유: ' + (message || type) : 'Claude에 연결하지 못했어. 인터넷 연결을 확인해 줘.';
}

// 메일 원문 앞부분 → 본문 미리보기
function mailHeaderVal(head, name) {
  var m = head.replace(/\n[ \t]+/g, ' ').match(new RegExp('^' + name + ':\\s*(.*)$', 'im'));
  return m ? m[1].trim() : '';
}
function mailPartText(part, depth) {
  if (depth > 4) return null;
  var sep = part.indexOf('\n\n'); if (sep < 0) return null;
  var head = part.slice(0, sep), body = part.slice(sep + 2);
  var ctRaw = mailHeaderVal(head, 'Content-Type'), ct = ctRaw.toLowerCase();
  if (ct.indexOf('multipart/') === 0) {
    var bm = ctRaw.match(/boundary="?([^";]+)"?/i); if (!bm) return null;
    var parts = body.split('--' + bm[1]).slice(1), html = null;
    for (var i = 0; i < parts.length; i++) {
      var pp = parts[i].replace(/^[\n-]+/, '');
      var pct = mailHeaderVal(pp.split('\n\n')[0], 'Content-Type').toLowerCase();
      if (pct.indexOf('text/plain') === 0 || pct.indexOf('multipart/') === 0) { var t = mailPartText(pp, depth + 1); if (t && t.trim()) return t; }
      else if (pct.indexOf('text/html') === 0 && html === null) html = mailPartText(pp, depth + 1);
    }
    return html;
  }
  if (ct && ct.indexOf('text/') !== 0) return null;
  var cte = mailHeaderVal(head, 'Content-Transfer-Encoding').toLowerCase();
  var cm = ct.match(/charset="?([^";]+)/i), cs = cm ? cm[1] : 'utf-8';
  var text;
  if (cte.indexOf('base64') >= 0) {
    var b = body.replace(/[^A-Za-z0-9+\/=]/g, ''), eq = b.indexOf('=');
    if (eq > 0) { var e2 = eq; while (e2 < b.length && b[e2] === '=') e2++; b = b.slice(0, e2); }
    b = b.slice(0, b.length - b.length % 4);
    text = decodeB64(b, cs) || '';
  } else if (cte.indexOf('quoted') >= 0) {
    var t2 = body.replace(/=\n/g, ''), bytes = [];
    for (var j = 0; j < t2.length; j++) {
      if (t2[j] === '=' && /^[0-9A-Fa-f]{2}$/.test(t2.substr(j + 1, 2))) { bytes.push(parseInt(t2.substr(j + 1, 2), 16)); j += 2; }
      else { var cc = t2.charCodeAt(j); if (cc < 128) bytes.push(cc); else unescape(encodeURIComponent(t2[j])).split('').forEach(function (x) { bytes.push(x.charCodeAt(0)); }); }
    }
    text = decodeB64(bytesToB64(bytes), cs) || '';
  } else text = body;
  if (ct.indexOf('text/html') === 0 || /<(html|body|div|p|br|table)[\s>]/i.test(text)) {
    text = text.replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
    text = unxml(text);
  }
  return text.trim();
}
function mailPreview(raw, max) {
  max = max || 140;
  try {
    raw = String(raw || '').replace(/\r\n/g, '\n');
    var st = raw.indexOf('{'); if (st >= 0) { var nl = raw.indexOf('\n', st); if (nl > 0 && nl - st < 12) raw = raw.slice(nl + 1); }
    var t = mailPartText(raw, 0); if (!t) return '';
    t = t.replace(/\s+/g, ' ').trim();
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
  } catch (e) { return ''; }
}

// ---------- 대박이에게 묻기 (Claude API + 컴퓨터 안 찾기) ----------
var asking = false;
var KNOWN = { '바탕화면': '~/Desktop', 'desktop': '~/Desktop', '다운로드': '~/Downloads', 'downloads': '~/Downloads', '문서': '~/Documents', 'documents': '~/Documents',
  '사진': '~/Pictures', 'pictures': '~/Pictures', '음악': '~/Music', 'music': '~/Music', '동영상': '~/Movies', '비디오': '~/Movies', 'movies': '~/Movies',
  '응용 프로그램': '/Applications', '응용프로그램': '/Applications', 'applications': '/Applications', '휴지통': '~/.Trash', 'trash': '~/.Trash', '홈': '~', 'home': '~' };
var BUILTIN = { '계산기': 'Calculator', '메모': 'Notes', '메모장': 'TextEdit', '텍스트 편집기': 'TextEdit', '터미널': 'Terminal', '설정': 'System Settings', '시스템 설정': 'System Settings',
  '사파리': 'Safari', '캘린더': 'Calendar', '달력': 'Calendar', '메일': 'Mail', '메시지': 'Messages', '사진 앱': 'Photos', '파인더': 'Finder', '미리보기': 'Preview', '활성 상태 보기': 'Activity Monitor' };

function claudeSystem() {
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return (petName() === '대박' ? "너는 '대박'이야. 안전모 쓰고 현장 일하는 걸 좋아하는 하얀 복슬강아지 데스크톱 펫이고 사용자의 macOS 화면 위를 돌아다녀. 가끔 '멍!' 하고 귀엽게 말하지만," : "너는 '혜민'이야. 사용자의 macOS 컴퓨터 화면 오른쪽 벽을 기어 다니는 주황색 꼬마 도마뱀(게코) 데스크톱 펫이지만,") + " 대답은 Claude처럼 정확하고 알차게 해 줘. " +
    '사용자는 한국에 있어. 질문 앞의 [지금: …]이 현재 시각이야. 앞서 나눈 대화가 있으면 이어지는 질문으로 이해해.\n' +
    '규칙: 한국어 반말, 다정하고 또렷하게. 말풍선에 보이니까 핵심부터 3~8문장, 필요하면 줄바꿈(\\n)으로 나눠. 마크다운 기호(#, **, 표)는 쓰지 마.\n' +
    '날씨·뉴스·가격·일정처럼 최신 정보가 필요하면 web_search 도구로 확인하고 대답해. 질문에 [실시간 데이터]가 붙어 있으면 그 값을 그대로 믿고 써. 모르는 건 지어내지 마.\n' +
    '마지막 출력은 반드시 JSON 한 개(코드블록 없이): {"answer":"대답","open":null}\n' +
    "사용자가 이 컴퓨터의 프로그램·폴더·파일을 열거나 찾으려 하면 open을 {\"kind\":\"app|folder|file\",\"names\":[\"찾을 이름 후보 2~4개, 한국어와 영어 실제 표시 이름\"]}로 채우고 answer는 '찾아볼게' 같은 짧은 말로 해. " +
    '웹사이트를 열어 달라고 하면 {"kind":"url","url":"https://..."}. 그 외에는 open을 null로 둬.';
}
function hasKey() { return (sh('security find-generic-password -s hyemin.claude -a api -w >/dev/null 2>&1 && echo y || echo n') || '').trim() === 'y'; }

function mdq(n) { return String(n).replace(/["'*\\]/g, '').trim(); }
function findTargets(kind, names, done) {
  var out = [], seen = {};
  var add = function (label, path) { if (path && !seen[path] && out.length < 3) { seen[path] = 1; out.push({ label: label, path: path }); } };
  names.forEach(function (n) {
    var key = String(n).trim().toLowerCase();
    if (KNOWN[key]) add(n, KNOWN[key].replace(/^~/, '$HOME'));
    if (kind !== 'folder' && kind !== 'file' && BUILTIN[key]) add(BUILTIN[key], 'APP:' + BUILTIN[key]);
  });
  if (out.length) { done(out); return; }
  var cmds = [];
  names.forEach(function (n) {
    var c = mdq(n); if (c.length < 2) return;
    if (kind === 'app' || kind === 'any') cmds.push('mdfind "kMDItemContentType == \'com.apple.application-bundle\' && kMDItemDisplayName == \'*' + c + '*\'cd" 2>/dev/null | head -3');
    if (kind === 'folder' || kind === 'any') cmds.push('mdfind -onlyin "$HOME" "kMDItemContentType == \'public.folder\' && kMDItemDisplayName == \'*' + c + '*\'cd" 2>/dev/null | head -3');
    if (kind === 'file' || kind === 'any') cmds.push('mdfind -onlyin "$HOME" "kMDItemDisplayName == \'*' + c + '*\'cd && kMDItemContentType != \'public.folder\'" 2>/dev/null | head -3');
  });
  if (!cmds.length) { done(out); return; }
  runAsync('find', cmds.join('; '), function (txt) {
    txt.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l.charAt(0) === '/'; }).forEach(function (p) {
      add(p.replace(/\/$/, '').split('/').pop().replace(/\.app$/, ''), p);
    });
    done(out);
  });
}
function openTarget(t) {
  return function () {
    if (t.path.indexOf('APP:') === 0) sh('open -a ' + q(t.path.slice(4)) + ' >/dev/null 2>&1 &');
    else if (t.path.indexOf('$HOME') === 0) sh('open "$HOME"' + q(t.path.slice(5)));
    else sh('open ' + q(t.path));
  };
}
function short(s, n) { s = String(s || ''); return s.length <= n ? s : s.slice(0, n - 1) + '…'; }
function openClaude(question) {
  var enc = encodeURIComponent(question);
  sh('open ' + q('claude://claude.ai/new?q=' + enc) + ' >/dev/null 2>&1 || open ' + q('https://claude.ai/new?q=' + enc));
}
function buildAnswer(question, text, targets, url) {
  var pj = curProject();
  var n = { kind: 'answer', label: petName() + '의 대답' + (pj.id !== 'general' ? ' · ' + pj.name : ''), who: question, text: text, maxLines: 14, width: 340, buttons: [] };
  n.links = [];
  targets.slice(0, 1).forEach(function (t) { n.buttons.push(['열기 · ' + short(t.label, 10), openTarget(t)]); try { n.links.push(['열기 · ' + short(t.label, 16), linkFor(t.path)]); } catch (e) { } });
  if (url) { n.buttons.push(['열기', function () { sh('open ' + q(url)); }]); try { n.links.push(['열기', $.NSURL.URLWithString(url)]); } catch (e) { } }
  n.buttons.push(['이어서 묻기', function () { showInput(); }]);
  return n;
}
function showNow(n) {
  if (cur && cur.kind !== 'answer') notices.unshift(cur);
  n.until = Date.now() + (n.kind === 'answer' || n.kind === 'find' ? 75000 : n.kind === 'brief' ? 45000 : 25000);
  cur = n; bubble = null; if (jumpY === 0) jumpV = 520;
}
// "폴드" 명령: 내 맥에서 파일 찾기 (Spotlight)
function folderTerm(qs) {
  var m = qs.match(/^\s*\/?(?:폴더|폴드)\s*[:：]?\s*([\s\S]*)$/);
  if (m) return m[1].trim();
  if (!/폴더|폴드/.test(qs)) return null;
  return qs.replace(/(폴더|폴드|에서|안에|있는|들어\s*있는|파일|좀|를|을|찾아\s*줘|찾아|보여\s*줘|열어\s*줘|어디\s*있어|해\s*줘|줘|\?|!|\.)/g, ' ').replace(/\s+/g, ' ').trim();
}
// "폴더" 명령: 내 맥에서 파일 찾기 (Spotlight) → 대화창에 전체 목록
function findCommand(term) {
  if (!term) { if (chatVisible()) chatAddPet({ kind: 'answer', text: "'폴더' 뒤에 찾을 이름을 써 줘. 예: 폴더 위험성평가" }); else sayText("'폴더' 뒤에 찾을 이름을 써 줘. 예: 폴더 위험성평가"); return; }
  asking = true;
  bubble = "'" + term + "' 찾는 중… 잠깐만!"; bubbleEnd = Date.now() + 60000; if (jumpY === 0) jumpV = 520;
  if (chatVisible()) chatThink("'" + term + "' 내 컴퓨터에서 찾는 중…");
  var c = mdq(term);
  // 내 폴더 + OneDrive·iCloud 등 클라우드 폴더(~/Library/CloudStorage)까지
  var ROOTS = 'for r in "$HOME" "$HOME"/Library/CloudStorage/*; do [ -d "$r" ] && ', SKIP = ' 2>/dev/null; done | grep -v -E "/Library/([^C]|C[^l])"';
  var cmd = ROOTS + 'mdfind -onlyin "$r" "kMDItemDisplayName == \'*' + c + '*\'cd && kMDItemContentType == public.folder"' + SKIP + ' | head -100; ' +
    ROOTS + 'mdfind -onlyin "$r" "kMDItemDisplayName == \'*' + c + '*\'cd"' + SKIP + ' | head -300; ' +
    'for d in "$HOME"/Library/CloudStorage/OneDrive*; do [ -d "$d" ] && find "$d" -maxdepth 9 -iname ' + q('*' + term + '*') + ' 2>/dev/null | head -200; done; echo @@C@@; ' +
    ROOTS + 'mdfind -onlyin "$r" ' + q(term) + SKIP + ' | head -300; true';
  runAsync('fold', cmd, function (out) {
    var parts = out.split('@@C@@'), seen = {}, hits = [];
    (parts[0] + '\n' + (parts[1] || '')).split('\n').forEach(function (l) { l = l.trim(); if (l.charAt(0) === '/' && !seen[l] && hits.length < 300) { seen[l] = 1; hits.push(l); } });
    asking = false; bubble = null; if (jumpY === 0) jumpV = 520;
    try { inputPanel.orderOut($()); } catch (e) { }
    if (!chatVisible()) showChat();
    var isDir = {};
    if (hits.length) (sh('for f in ' + hits.map(q).join(' ') + '; do [ -d "$f" ] && echo "$f"; done; true') || '').split('\n').forEach(function (l) { if (l) isDir[l] = 1; });
    hits = hits.filter(function (h) { return isDir[h]; }).concat(hits.filter(function (h) { return !isDir[h]; }));
    if (!hits.length) chatAddPet({ kind: 'answer', text: "'" + term + "' 못 찾았어. 이름을 조금 짧게 하거나 다른 단어로 다시 찾아볼래?" });
    else chatAddFiles("'" + term + "' " + hits.length + '개 찾았어 · 이름을 누르면 바로 열려', hits, isDir);
  });
}

var SITES = [
  ['네이버지도|네이버맵|지도|맵', 'https://map.naver.com/', 'https://map.naver.com/p/search/{q}', '네이버 지도'],
  ['카카오맵|카카오지도|다음지도', 'https://map.kakao.com/', 'https://map.kakao.com/?q={q}', '카카오맵'],
  ['구글지도|구글맵', 'https://www.google.com/maps', 'https://www.google.com/maps/search/{q}', '구글 지도'],
  ['네이버메일|메일', 'https://mail.naver.com/', '', '네이버 메일'],
  ['네이버블로그|블로그', 'https://section.blog.naver.com/', 'https://search.naver.com/search.naver?where=blog&query={q}', '네이버 블로그'],
  ['네이버카페|카페', 'https://section.cafe.naver.com/', 'https://search.naver.com/search.naver?where=article&query={q}', '네이버 카페'],
  ['네이버뉴스|뉴스', 'https://news.naver.com/', 'https://search.naver.com/search.naver?where=news&query={q}', '네이버 뉴스'],
  ['네이버증권|증권', 'https://finance.naver.com/', 'https://finance.naver.com/search/searchList.naver?query={q}', '네이버 증권'],
  ['네이버날씨', 'https://weather.naver.com/', '', '네이버 날씨'],
  ['파파고|번역기', 'https://papago.naver.com/', 'https://papago.naver.com/?sk=auto&tk=ko&st={q}', '파파고'],
  ['네이버', 'https://www.naver.com/', 'https://search.naver.com/search.naver?query={q}', '네이버'],
  ['다음', 'https://www.daum.net/', 'https://search.daum.net/search?q={q}', '다음'],
  ['구글드라이브', 'https://drive.google.com/', '', '구글 드라이브'],
  ['지메일|구글메일', 'https://mail.google.com/', '', '지메일'],
  ['구글', 'https://www.google.com/', 'https://www.google.com/search?q={q}', '구글'],
  ['유튜브|youtube', 'https://www.youtube.com/', 'https://www.youtube.com/results?search_query={q}', '유튜브'],
  ['쿠팡', 'https://www.coupang.com/', 'https://www.coupang.com/np/search?q={q}', '쿠팡'],
  ['11번가', 'https://www.11st.co.kr/', 'https://search.11st.co.kr/Search.tmall?kwd={q}', '11번가'],
  ['지마켓|g마켓', 'https://www.gmarket.co.kr/', 'https://www.gmarket.co.kr/n/search?keyword={q}', 'G마켓'],
  ['나무위키', 'https://namu.wiki/', 'https://namu.wiki/w/{q}', '나무위키'],
  ['위키백과|위키피디아', 'https://ko.wikipedia.org/', 'https://ko.wikipedia.org/w/index.php?search={q}', '위키백과'],
  ['클로드|claude', 'https://claude.ai/', 'https://claude.ai/new?q={q}', 'Claude'],
  ['챗gpt|chatgpt|챗지피티', 'https://chatgpt.com/', 'https://chatgpt.com/?q={q}', 'ChatGPT'],
  ['국가법령정보센터|법령정보|법제처|법령', 'https://www.law.go.kr/', 'https://www.law.go.kr/lsSc.do?menuId=1&query={q}', '국가법령정보센터'],
  ['산업안전포털', 'https://portal.kosha.or.kr/', '', '산업안전포털'],
  ['안전보건공단|코샤|kosha', 'https://www.kosha.or.kr/', '', '안전보건공단'],
  ['고용노동부|노동부', 'https://www.moel.go.kr/', '', '고용노동부'],
  ['건설근로자공제회|퇴직공제', 'https://www.cw.or.kr/', '', '건설근로자공제회'],
  ['나라장터', 'https://www.g2b.go.kr/', '', '나라장터'],
  ['홈택스', 'https://www.hometax.go.kr/', '', '홈택스'],
  ['정부24', 'https://www.gov.kr/', 'https://www.gov.kr/search?srhQuery={q}', '정부24'],
  ['기상청', 'https://www.weather.go.kr/', '', '기상청'],
  ['여수시청|여수시', 'https://www.yeosu.go.kr/', '', '여수시청'],
  ['코레일|기차표', 'https://www.letskorail.com/', '', '코레일'],
  ['srt', 'https://etk.srail.kr/', '', 'SRT'],
  ['원드라이브|onedrive', 'https://onedrive.live.com/', '', 'OneDrive'],
  ['인스타그램|인스타', 'https://www.instagram.com/', '', '인스타그램'],
  ['페이스북', 'https://www.facebook.com/', '', '페이스북'],
  ['넷플릭스', 'https://www.netflix.com/', '', '넷플릭스']];
// "네이버 지도 열어줘", "유튜브에서 안전교육 틀어줘", "여수 엑스포 지도", "○○ 검색해줘" → 인터넷 창 바로 열기
function stripVerb(t) {
  t = t.replace(/\s*(을|를|좀)?\s*(검색\s*해\s*줘|검색해|검색|찾아\s*줘|찾아봐|찾아|찾기|보여\s*줘|보여|틀어\s*줘|틀어|재생\s*해\s*줘|재생|열어\s*줘|열어|알려\s*줘|해\s*줘|줘|주세요|요)?\s*[?.!~]*$/, '');
  return t.trim().replace(/^['"‘’“”]+|['"‘’“”]+$/g, '').trim();
}
function findSite(text) {
  var norm = text.toLowerCase().replace(/\s+/g, ''), best = null, alias = null;
  SITES.forEach(function (s) { s[0].split('|').forEach(function (a) { if (a && norm.indexOf(a) >= 0 && (!alias || a.length > alias.length)) { best = s; alias = a; } }); });
  return best ? { s: best, a: alias } : null;
}
function siteCommand(q0) {
  var url = null, msg = null, m = q0.match(/^(.+?)\s*(에서|으로|로)\s+(.+)$/);
  if (m) {
    var f = findSite(m[1]), term = stripVerb(m[3]);
    if (f && m[1].toLowerCase().replace(/\s+/g, '').length <= f.a.length + 3 && term) {
      if (f.s[2]) { url = f.s[2].replace('{q}', encodeURIComponent(term)); msg = f.s[3] + "에서 '" + term + "' 찾아봤어!"; }
      else { url = f.s[1]; msg = f.s[3] + ' 열었어!'; }
    }
  }
  var openVerb = /열어|켜\s*줘|켜봐|들어가|접속|띄워|가\s*줘|가자|이동|보여\s*줘/.test(q0);
  if (!url && openVerb) {
    var f2 = findSite(q0);
    var rest = q0.toLowerCase().replace(/\s+/g, '').replace(f2 ? f2.a : '\u0000', '').replace(/(사이트|홈페이지|웹|인터넷|창|좀|을|를|에|열어줘|열어|켜줘|켜봐|들어가줘|들어가|접속해줘|접속|띄워줘|띄워|가줘|가자|이동해줘|이동|보여줘|줘|요|[?.!~])/g, '');
    if (f2 && rest.length <= 2) { url = f2.s[1]; msg = f2.s[3] + ' 열었어!'; }
    else if (/사이트|홈페이지/.test(q0)) {
      var name = stripVerb(q0.replace(/(사이트|홈페이지|웹)/g, ' '));
      if (name) { url = 'https://search.naver.com/search.naver?query=' + encodeURIComponent(name + ' 홈페이지'); msg = "'" + name + "' 홈페이지 찾아서 열었어!"; }
    }
  }
  if (!url) {
    var mm = q0.match(/^(.+?)\s*(지도|위치|길\s*찾기|가는\s*길)\s*(보여\s*줘|알려\s*줘|찾아\s*줘|열어\s*줘)?\s*[?.!~]*$/);
    if (mm) { var place = mm[1].trim(); if (place && (!/^지도/.test(mm[2]) || !findSite(place))) { url = 'https://map.naver.com/p/search/' + encodeURIComponent(place); msg = "네이버 지도에서 '" + place + "' 찾아봤어!"; } }
  }
  if (!url) {
    var ms = q0.match(/^(.+?)\s*(을|를)?\s*검색\s*(해\s*줘|해|좀)?\s*[?.!~]*$/);
    if (ms) { var t = ms[1].trim(); url = 'https://search.naver.com/search.naver?query=' + encodeURIComponent(t); msg = "네이버에서 '" + t + "' 검색했어!"; }
  }
  if (!url) return null;
  sh('open ' + q(url));
  var n = buildAnswer(q0, msg, [], null);
  n.buttons = [['다시 열기', function () { sh('open ' + q(url)); }]];
  try { n.links = [['다시 열기', $.NSURL.URLWithString(url)]]; } catch (e) { }
  return n;
}

function ask(question) {
  if (asking) { sayText('앗, 아직 앞 질문 생각 중이야. 잠깐만!'); return; }
  var ft = folderTerm(question);
  if (ft !== null) { findCommand(ft); return; }
  var site = null; try { site = siteCommand(question); } catch (e) { }
  if (site) { bubble = null; if (chatVisible()) chatAddPet(site); else if (!inputAnswered(site)) showNow(site); if (jumpY === 0) jumpV = 520; return; }
  asking = true;
  bubble = '음… 찾아보는 중이야'; bubbleEnd = Date.now() + 100000; if (jumpY === 0) jumpV = 520;
  if (chatVisible()) chatThink('음… 생각하는 중이야');
  var finish = function (n) { asking = false; bubble = null; if (chatVisible()) { chatAddPet(n); if (jumpY === 0) jumpV = 520; } else if (!inputAnswered(n)) showNow(n); };
  var keyOk = hasKey();
  if (!keyOk && tryLocal(question, finish)) return;
  if (!keyOk) {
    var g = guessNames(question);
    if (!g.names.length) { finish(noKeyAnswer(question)); return; }
    findTargets(g.kind, g.names, function (found) {
      if (found.length) finish(buildAnswer(question, '컴퓨터에서 찾았어! 열기를 눌러 봐.', found, null));
      else finish(noKeyAnswer(question));
    });
    return;
  }
  localContext(question, function (ctx, wlabel) { callClaude(question, ctx, wlabel, finish); });
}
function callClaude(question, ctx, wlabel, finish) {
  var proj = curProject(), pc = projectContext(proj);
  var sys = [{ type: 'text', text: claudeSystem() }];
  if (pc.text) sys.push({ type: 'text', text: pc.text, cache_control: { type: 'ephemeral' } });
  var docs = [];
  pc.pdfs.forEach(function (f) {
    var b64 = sh('base64 -i ' + q(f) + ' | tr -d "\\n"');
    if (b64) docs.push({ type: 'document', title: f.replace(/^.*\//, ''), source: { type: 'base64', media_type: 'application/pdf', data: b64.trim() } });
  });
  if (docs.length) docs[docs.length - 1].cache_control = { type: 'ephemeral' };
  var userMsg = function (text, first) { return first && docs.length ? { role: 'user', content: docs.concat([{ type: 'text', text: text }]) } : { role: 'user', content: text }; };
  var msgs = [], hist = proj.history || [];
  hist.forEach(function (c, i) { msgs.push(userMsg(c[0], i === 0)); msgs.push({ role: 'assistant', content: c[1] }); });
  var dd = new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var stamp = '[지금: ' + dd.getFullYear() + '-' + p2(dd.getMonth() + 1) + '-' + p2(dd.getDate()) + ' ' + p2(dd.getHours()) + ':' + p2(dd.getMinutes()) + ']\n';
  msgs.push(userMsg(stamp + (ctx ? question + '\n\n' + ctx : question), hist.length === 0));
  writeFile(TMP + '/req.json', JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 1500, system: sys, messages: msgs,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] }));
  var cmd = 'KEY=$(security find-generic-password -s hyemin.claude -a api -w 2>/dev/null); printf \'header = "x-api-key: %s"\\n\' "$KEY" | ' +
    "/usr/bin/curl -s -S --max-time 90 -K - -H 'anthropic-version: 2023-06-01' -H 'content-type: application/json' --data-binary @" + q(TMP + '/req.json') + ' https://api.anthropic.com/v1/messages';
  runAsync('ask', cmd, function (out) {
    var r = null; try { r = JSON.parse(out); } catch (e) { }
    if (!r || !r.content) {
      var msg = errorText(r && r.error ? r.error.type : '', r && r.error ? r.error.message : '');
      if (msg === 'CREDIT') {
        var nc = buildAnswer(question, 'API 크레딧이 부족해서 대답을 못 했어. platform.claude.com → Billing에서 충전하면 바로 대답할 수 있어!', [], null);
        nc.buttons.unshift(['충전하러 가기', function () { sh('open ' + q('https://platform.claude.com/settings/billing')); }]);
        finish(nc); return;
      }
      finish(buildAnswer(question, msg, [], null)); return;
    }
    var raw = r.content.map(function (c) { return c.text || ''; }).join('');
    proj.history = (proj.history || []).concat([[question, raw]]).slice(-12); saveProjects();
    var a = parseAnswer(raw);
    if (a.kind === 'url' && a.url && /^https?:/.test(a.url)) { finish(buildAnswer(question, a.text, [], a.url)); return; }
    if (a.kind && a.names.length) {
      var kind = a.kind === 'app' || a.kind === 'folder' || a.kind === 'file' ? a.kind : 'any';
      findTargets(kind, a.names, function (found) {
        finish(buildAnswer(question, found.length ? a.text : a.text + "\n그런데 이 컴퓨터에서 '" + a.names[0] + "'을(를) 못 찾았어.", found, null));
      });
      return;
    }
    var nf = buildAnswer(question, a.text, [], null);
    if (wlabel) nf.buttons.unshift(['날씨 보기', function () { sh('open ' + q('https://search.naver.com/search.naver?query=' + encodeURIComponent(wlabel + ' 날씨'))); }]);
    finish(nf);
  });
}
// API 키가 있을 때: 날씨·증시 실시간 데이터를 찾아 질문에 붙이기
function localContext(question, cb) {
  var hh = function () { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
  if (/날씨|기온|온도|비\s*(와|올|오)|눈\s*(와|올|오)|우산|옷/.test(question)) {
    var place = weatherPlace(question.replace(/모레|뭐\s*입지|옷/g, ' '));
    var go = function (lat, lon, label) {
      runAsync('cw', curlGet('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
        '&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=2'), function (out) {
        var t = weatherDay(out, label, 0), m = weatherDay(out, label, 1);
        cb(t ? '[실시간 데이터: Open-Meteo 날씨 ' + hh() + ' 기준] ' + t[0] + ', ' + t[1] + (m ? ' / ' + m[0] + ', ' + m[1] : '') : null, label);
      });
    };
    if (!place) { go(cfg.lat, cfg.lon, cfg.city); return; }
    var geo = function (nm, fb) {
      runAsync('cg', curlGet('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ko&name=' + encodeURIComponent(nm)), function (out) {
        var g = null; try { g = JSON.parse(out).results[0]; } catch (e) { }
        if (g) go(g.latitude, g.longitude, place); else if (fb) geo(fb, null); else go(cfg.lat, cfg.lon, cfg.city);
      });
    };
    geo(place, place.indexOf(' ') > 0 ? place.split(' ')[0] : null);
    return;
  }
  if (/코스피|코스닥|증시|주식\s*시장|지수/.test(question)) {
    runAsync('cs', curlGet('https://m.stock.naver.com/api/index/KOSPI/basic') + '; echo; echo @@S@@; ' + curlGet('https://m.stock.naver.com/api/index/KOSDAQ/basic') +
      '; echo; echo @@S@@; ' + curlGet('https://query1.finance.yahoo.com/v8/finance/chart/%5EKS11?interval=1d&range=5d') +
      '; echo; echo @@S@@; ' + curlGet('https://query1.finance.yahoo.com/v8/finance/chart/%5EKQ11?interval=1d&range=5d'), function (out) {
      var p = out.split('@@S@@');
      var parts = [naverIndex(p[0], '코스피') || yahooIndex(p[2], '코스피'), naverIndex(p[1], '코스닥') || yahooIndex(p[3], '코스닥')].filter(Boolean);
      cb(parts.length ? '[실시간 데이터: 네이버 증권 ' + hh() + ' 기준] ' + parts.join(' · ') : null, null);
    });
    return;
  }
  cb(null, null);
}
function cleanKey(raw) {
  raw = String(raw || '');
  var m = raw.match(/sk-ant-[A-Za-z0-9_\-]{20,}/);
  return m ? m[0] : raw.replace(/[\s"'​-‍﻿]/g, '');
}
function testKey(k) {
  if (k.indexOf('sk-ant-') !== 0) return 'sk-ant- 로 시작하는 API 키가 아니에요.';
  if (/\.\.\.|…/.test(k) || k.length < 60) return '키가 잘린 것 같아요. 목록에 보이는 sk-ant-…xxxx는 일부라서 안 돼요. 새 키를 만들고 그때 나오는 전체 키를 Copy 해 주세요.';
  var o = sh("printf 'header = \"x-api-key: %s\"\\n' " + q(k) + " | /usr/bin/curl -s -S --max-time 20 -K - -H 'anthropic-version: 2023-06-01' 'https://api.anthropic.com/v1/models?limit=1' 2>&1") || '';
  if (o.indexOf('"data"') >= 0) return null;
  if (o.indexOf('authentication_error') >= 0) return 'Anthropic이 이 키를 모른대요. 지워졌거나 잘못 복사된 키예요. 새 키를 만들어 전체를 Copy 해 주세요.';
  if (o.indexOf('permission_error') >= 0) return '이 키는 권한이 없어요. 새 키를 만들어 주세요.';
  if (!o) return '인터넷 연결을 확인해 주세요.';
  return '확인 실패: ' + o.slice(0, 120);
}
function apiKeyDialog() {
  app.activateIgnoringOtherApps(true);
  var T = '대박 · Claude API 키';
  try {
    var first = SA.displayDialog('① \'키 만들러 가기\'를 누르면 platform.claude.com이 열려요.\n② 로그인 → Create Key → 만들기\n③ 새 키가 딱 한 번 보일 때 Copy를 누르고 이 창으로 돌아와 \'붙여넣기\'를 눌러요.\n\n(목록의 sk-ant-…xxxx 는 일부라서 안 돼요)',
      { buttons: ['키 지우기', '붙여넣기', '키 만들러 가기'], defaultButton: '키 만들러 가기', withTitle: T });
    if (first.buttonReturned === '키 지우기') { sh('security delete-generic-password -s hyemin.claude -a api >/dev/null 2>&1'); sayText('API 키 지웠어.'); return; }
    if (first.buttonReturned === '키 만들러 가기') {
      sh('open https://platform.claude.com/settings/keys');
      SA.displayDialog('키를 Copy 했으면 \'붙여넣기\'를 눌러 주세요.', { buttons: ['취소', '붙여넣기'], defaultButton: '붙여넣기', cancelButton: '취소', withTitle: T });
      app.activateIgnoringOtherApps(true);
    }
    var guess = cleanKey(sh('pbpaste 2>/dev/null') || '');
    while (true) {
      var r = SA.displayDialog('Claude API 키 (자동으로 붙여 넣었어요)', { defaultAnswer: guess.indexOf('sk-ant-') === 0 ? guess : '', buttons: ['취소', '확인하고 저장'], defaultButton: '확인하고 저장', cancelButton: '취소', withTitle: T });
      var k = cleanKey(r.textReturned);
      if (!k) return;
      var err = testKey(k);
      if (!err) {
        sh('security add-generic-password -U -s hyemin.claude -a api -w ' + q(k));
        sayText('API 키 확인 완료! 이제 나한테 바로 물어봐.');
        return;
      }
      SA.displayDialog(err, { buttons: ['다시 넣기'], defaultButton: '다시 넣기', withTitle: T, withIcon: 'caution' });
      guess = cleanKey(sh('pbpaste 2>/dev/null') || '');
    }
  } catch (e) { }
}

// 날씨·증시는 Claude 대신 대박이가 직접 찾아 대답
function tryLocal(question, finish) {
  if (/날씨|기온|온도|비\s*(와|올|오)|눈\s*(와|올|오)|우산/.test(question)) {
    var tomorrow = question.indexOf('내일') >= 0, place = weatherPlace(question);
    var go = function (lat, lon, label) {
      var u = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
        '&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=2';
      runAsync('lw', curlGet(u), function (out) {
        var w = weatherDay(out, label, tomorrow ? 1 : 0);
        var n = buildAnswer(question, w ? w[0] + '\n' + w[1] : '날씨 정보를 못 가져왔어. 인터넷 연결을 확인해 줘.', [], null);
        n.buttons = [['날씨 보기', function () { sh('open ' + q('https://search.naver.com/search.naver?query=' + encodeURIComponent(label + (tomorrow ? ' 내일' : '') + ' 날씨'))); }]];
        finish(n);
      });
    };
    if (!place) { go(cfg.lat, cfg.lon, cfg.city); return true; }
    var geo = function (nm, fb) {
      runAsync('lg', curlGet('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ko&name=' + encodeURIComponent(nm)), function (out) {
        var g = null; try { g = JSON.parse(out).results[0]; } catch (e) { }
        if (g) go(g.latitude, g.longitude, place);
        else if (fb) geo(fb, null);
        else go(cfg.lat, cfg.lon, cfg.city);
      });
    };
    geo(place, place.indexOf(' ') > 0 ? place.split(' ')[0] : null);
    return true;
  }
  if (/코스피|코스닥|증시|주식\s*시장|지수/.test(question)) {
    runAsync('ls', curlGet('https://m.stock.naver.com/api/index/KOSPI/basic') + '; echo; echo @@S@@; ' + curlGet('https://m.stock.naver.com/api/index/KOSDAQ/basic') +
      '; echo; echo @@S@@; ' + curlGet('https://query1.finance.yahoo.com/v8/finance/chart/%5EKS11?interval=1d&range=5d') +
      '; echo; echo @@S@@; ' + curlGet('https://query1.finance.yahoo.com/v8/finance/chart/%5EKQ11?interval=1d&range=5d'), function (out) {
      var p = out.split('@@S@@');
      var parts = [naverIndex(p[0], '코스피') || yahooIndex(p[2], '코스피'), naverIndex(p[1], '코스닥') || yahooIndex(p[3], '코스닥')].filter(Boolean);
      var n = buildAnswer(question, parts.length ? parts.join(' · ') + (marketOpen() ? '' : ' (장 마감)') : '증시 정보를 못 가져왔어.', [], null);
      n.buttons = [['증시 보기', function () { sh('open ' + q('https://m.stock.naver.com/')); }]];
      finish(n);
    });
    return true;
  }
  return freeAnswer(question, finish);
}

// ---------- API 키 없이도 대답하기 (무료 공개 정보) ----------
function openBtn(label, url) { return [label, function () { sh('open ' + q(url)); }]; }
function plainAns(question, text, btns, lines) { var n = buildAnswer(question, text, [], null); n.buttons = btns || []; n.links = (btns || []).map(function (b) { return [b[0], b[2] ? $.NSURL.URLWithString(b[2]) : null]; }).filter(function (l) { return l[1]; }); if (lines) n.maxLines = lines; return n; }
function ob(label, url) { return [label, function () { sh('open ' + q(url)); }, url]; }
var DOWK = ['일', '월', '화', '수', '목', '금', '토'];
function freeAnswer(question, finish) {
  var now = new Date(), m;
  if (/몇\s*시|지금\s*시간|현재\s*시간/.test(question)) { var h = now.getHours(); finish(plainAns(question, '지금은 ' + (h < 12 ? '오전 ' : '오후 ') + (h % 12 === 0 ? 12 : h % 12) + '시 ' + now.getMinutes() + '분이야!')); return true; }
  if (/오늘\s*(며칠|몇\s*일|날짜)|무슨\s*요일|몇\s*월\s*며칠/.test(question)) { finish(plainAns(question, '오늘은 ' + now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DOWK[now.getDay()] + '요일이야.')); return true; }
  m = question.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*까지/);
  if (m || /크리스마스까지|설날까지|새해까지/.test(question)) {
    var t = m ? new Date(now.getFullYear(), +m[1] - 1, +m[2]) : question.indexOf('크리스마스') >= 0 ? new Date(now.getFullYear(), 11, 25) : new Date(now.getFullYear() + 1, 0, 1);
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (t < today) t.setFullYear(t.getFullYear() + 1);
    var d = Math.round((t - today) / 864e5);
    finish(plainAns(question, (t.getMonth() + 1) + '월 ' + t.getDate() + '일까지 ' + (d === 0 ? '바로 오늘이야!' : d + '일 남았어. (D-' + d + ')'))); return true;
  }
  var expr = question.replace(/×|x|X/g, '*').replace(/÷/g, '/').replace(/,/g, '').replace(/(은|는|이|가)?\s*(얼마야|얼마|계산해\s*줘|계산|몇이야|=|\?)/g, ' ').trim();
  if (/^[\d\s.+\-*\/()%]+$/.test(expr) && /\d\s*[+\-*\/%]\s*\d/.test(expr)) {
    try { var v = Function('return (' + expr.replace(/(\d+(?:\.\d+)?)\s*%/g, '($1/100)') + ')')(); if (isFinite(v)) { finish(plainAns(question, expr + ' = ' + (Math.round(v * 10000) / 10000).toLocaleString('ko-KR'))); return true; } } catch (e) { }
  }
  if (/환율|달러|엔화|유로|위안/.test(question)) {
    runAsync('fx', curlGet('https://open.er-api.com/v6/latest/USD'), function (out) {
      try {
        var r = JSON.parse(out).rates, k = r.KRW, f = function (x) { return (Math.round(x * 10) / 10).toLocaleString('ko-KR'); };
        finish(plainAns(question, '오늘 환율 (원화 기준)\n미국 1달러 = ' + f(k) + '원\n일본 100엔 = ' + f(k / r.JPY * 100) + '원\n유로 1유로 = ' + f(k / r.EUR) + '원\n중국 1위안 = ' + f(k / r.CNY) + '원',
          [ob('환율 보기', 'https://m.stock.naver.com/marketindex/home/exchangeRate/exchange')], 6));
      } catch (e) { finish(noKeyAnswer(question)); }
    });
    return true;
  }
  if (/뉴스|소식|헤드라인/.test(question)) {
    var topic = question.replace(/(오늘|최신|최근|주요|뉴스|소식|헤드라인|알려\s*줘|보여\s*줘|좀|뭐\s*있어|[?!.,~])/g, ' ').trim();
    var url = topic ? 'https://news.google.com/rss/search?q=' + encodeURIComponent(topic) + '&hl=ko&gl=KR&ceid=KR:ko' : 'https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko';
    runAsync('news', curlGet(url), function (xml) {
      var re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g, mm, lines = [], btns = [];
      while ((mm = re.exec(xml)) && lines.length < 5) {
        var tt = unxml(mm[1].replace(/<!\[CDATA\[|\]\]>/g, '')), lk = unxml(mm[2]);
        lines.push((lines.length + 1) + '. ' + tt); btns.push(ob((lines.length) + '번 기사', lk));
      }
      finish(lines.length ? plainAns(question, (topic ? "'" + topic + "' " : '') + '최신 뉴스야!\n' + lines.join('\n'), btns, 12) : noKeyAnswer(question));
    });
    return true;
  }
  m = question.match(/^(.+?)(이|가)?\s*(뭐야|뭐예요|뭔가요|뭐지|뭐임|란\??$|이란|에\s*대해|설명|누구야|누구예요|누구)/);
  var term = m ? m[1].trim() : null;
  if (term && term.length >= 2) {
    runAsync('wiki', curlGet('https://ko.wikipedia.org/w/api.php?action=opensearch&limit=1&format=json&search=' + encodeURIComponent(term)), function (out) {
      var title = null; try { title = JSON.parse(out)[1][0]; } catch (e) { }
      if (!title) { finish(noKeyAnswer(question)); return; }
      var wt = encodeURIComponent(title.replace(/ /g, '_'));
      runAsync('wiki2', curlGet('https://ko.wikipedia.org/api/rest_v1/page/summary/' + wt), function (o2) {
        var ex = null; try { ex = JSON.parse(o2).extract; } catch (e) { }
        if (!ex) { finish(noKeyAnswer(question)); return; }
        if (ex.length > 280) ex = ex.slice(0, 279) + '…';
        finish(plainAns(question, ex + '\n(위키백과)', [ob('위키백과에서 보기', 'https://ko.wikipedia.org/wiki/' + wt), ob('네이버 검색', 'https://search.naver.com/search.naver?query=' + encodeURIComponent(question))], 8));
      });
    });
    return true;
  }
  return false;
}
function noKeyAnswer(question) {
  return plainAns(question, "이건 내가 직접 답하기 어려워서 네이버에서 바로 찾아볼 수 있게 해 줄게!",
    [ob('네이버 검색', 'https://search.naver.com/search.naver?query=' + encodeURIComponent(question))]);
}

// 대박 — 화면 아래쪽을 걸어 다니는 작은 주황색 데스크톱 펫 (macOS, JavaScript for Automation)
ObjC.import('Cocoa');
try { ObjC.import('CoreGraphics'); } catch (e) { }
var VERSION = '8.9';

var W = 460, H = 250, PW = 84, PH = 84;
var app = $.NSApplication.sharedApplication;
$.NSProcessInfo.processInfo.setProcessName('대박');
app.setActivationPolicy(0); // Dock 아이콘 표시 (Dock에서 우클릭 → 종료 가능)

function col(r, g, b, a) { return $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a === undefined ? 1 : a); }
function pt(x, y) { return $.NSMakePoint(x, y); }
function rc(x, y, w, h) { return $.NSMakeRect(x, y, w, h); }
function oval(x, y, w, h, c) { c.setFill; $.NSBezierPath.bezierPathWithOvalInRect(rc(x, y, w, h)).fill; }
function save() { $.NSGraphicsContext.saveGraphicsState; }
function restore() { $.NSGraphicsContext.restoreGraphicsState; }
function xf(tx, ty, sx, sy, deg) {
  var t = $.NSAffineTransform.transform;
  t.translateXByYBy(tx, ty);
  if (deg) t.rotateByDegrees(deg);
  if (sx !== 1 || sy !== 1) t.scaleXByYBy(sx, sy);
  t.concat;
}

var OR = col(255, 138, 31), INK = col(42, 26, 18), WHITE = col(255, 255, 255);
var FOOT = col(216, 90, 16), TUFT = col(232, 104, 15), BLUSH = col(255, 93, 108, 0.45);
var gradient = $.NSGradient.alloc.initWithStartingColorEndingColor(col(255, 196, 117), col(228, 95, 12));
var font = $.NSFont.fontWithNameSize('AppleSDGothicNeo-Regular', 13.5);
if (!font || font.isNil()) font = $.NSFont.systemFontOfSize(13.5);

var fBold = $.NSFont.fontWithNameSize('AppleSDGothicNeo-Bold', 13.5); if (!fBold || fBold.isNil()) fBold = $.NSFont.boldSystemFontOfSize(13.5);
var fSmallB = $.NSFont.fontWithNameSize('AppleSDGothicNeo-Bold', 11); if (!fSmallB || fSmallB.isNil()) fSmallB = $.NSFont.boldSystemFontOfSize(11);
var fText = $.NSFont.fontWithNameSize('AppleSDGothicNeo-Regular', 12.5); if (!fText || fText.isNil()) fText = $.NSFont.systemFontOfSize(12.5);
// 글꼴·색 정보: 하나씩 넣어 만들기 (배열로 한 번에 만들면 최신 macOS에서 NSNull 오류)
var K_FONT = $.NSFontAttributeName || $('NSFont'), K_COLOR = $.NSForegroundColorAttributeName || $('NSColor'), K_PARA = $.NSParagraphStyleAttributeName || $('NSParagraphStyle');
function attrs(f, c, para) {
  var d = $.NSMutableDictionary.alloc.init;
  d.setObjectForKey(f, K_FONT);
  d.setObjectForKey(c, K_COLOR);
  if (para) d.setObjectForKey(para, K_PARA);
  return d;
}
var textAttrs = attrs(font, INK);

// ---------- 셸 ----------
var SA = Application.currentApplication(); SA.includeStandardAdditions = true;
function sh(cmd) { try { return SA.doShellScript(cmd, { alteringLineEndings: false }); } catch (e) { return null; } }
function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
var TMP = (sh('mktemp -d -t hyemin') || '').trim();
if (!TMP) { TMP = $('~/Library/Caches/Hyemin').stringByExpandingTildeInPath.js; sh('mkdir -p ' + "'" + TMP + "'"); }
var LOG = $('~/Library/Logs/Hyemin.log').stringByExpandingTildeInPath.js;
function log(m) { try { sh('echo ' + q(new Date().toISOString() + ' ' + m) + ' >> ' + q(LOG)); } catch (e) { } }
function readFile(p) { var s = $.NSString.stringWithContentsOfFileEncodingError(p, 4, null); return s.isNil() ? null : s.js; }
function writeFile(p, t) { $(t).writeToFileAtomicallyEncodingError(p, true, 4, null); }
function decodeB64(b64, cs) {
  var data = $.NSData.alloc.initWithBase64EncodedStringOptions(b64, 1);
  if (data.isNil()) return null;
  var e = /ks_c|euc-kr|cp949|uhc/i.test(cs) ? 0x80000422 : /iso-8859-1|latin1/i.test(cs) ? 5 : 4;
  var str = $.NSString.alloc.initWithDataEncoding(data, e);
  return str.isNil() ? null : str.js;
}
var jobs = {};
function runAsync(key, cmd, cb) {
  if (jobs[key]) return;
  var out = TMP + '/' + key + '.out';
  jobs[key] = { out: out, cb: cb, t: Date.now() };
  sh('rm -f ' + q(out) + '; ( ( ' + cmd + ' ) > ' + q(out + '.tmp') + ' 2>/dev/null; echo "__EXIT=$?" >> ' + q(out + '.tmp') + '; mv ' + q(out + '.tmp') + ' ' + q(out) + ' ) >/dev/null 2>&1 &');
}
function pollJobs() {
  Object.keys(jobs).forEach(function (k) {
    var j = jobs[k], txt = readFile(j.out);
    if (txt === null) { if (Date.now() - j.t > 90000) delete jobs[k]; return; }
    sh('rm -f ' + q(j.out)); delete jobs[k];
    var m = txt.match(/__EXIT=(\d+)\s*$/), code = m ? +m[1] : -1;
    try { j.cb(txt.replace(/__EXIT=\d+\s*$/, ''), code); } catch (e) { }
  });
}

// ---------- 설정 ----------
var CFG_DIR = $('~/Library/Application Support/Hyemin').stringByExpandingTildeInPath.js;
var cfg = { on: true, mail: true, cal: true, sms: true, kakao: true, top: true, id: '', sleep: false, project: 'general' };
try { var c0 = readFile(CFG_DIR + '/settings.json'); if (c0) { var o0 = JSON.parse(c0); for (var k0 in o0) cfg[k0] = o0[k0]; } } catch (e) { }
function saveCfg() { sh('mkdir -p ' + q(CFG_DIR)); writeFile(CFG_DIR + '/settings.json', JSON.stringify(cfg)); }

// ---------- 시작: 예전 대박 끄기 (파일은 절대 지우거나 옮기지 않음) ----------
var RES_DIR = $.NSFileManager.defaultManager.currentDirectoryPath.js;
var APP_PATH = RES_DIR.replace(/\/Contents\/Resources\/?$/, '');
sh('ME=' + $.NSProcessInfo.processInfo.processIdentifier + '; for p in $(pgrep -f "osascript -l JavaScript .*hyemin[.]js"); do [ "$p" != "$ME" ] && kill "$p"; done; true');
// 이름 바뀜(혜민 → 대박): 응용 프로그램 폴더의 혜민.app 을 대박.app 으로 이름만 바꾸기 (지우지 않음)
if (APP_PATH.indexOf('/Applications/') === 0 && /\/혜민\.app$/.test(APP_PATH)) {
  var NEW_APP = APP_PATH.replace(/혜민\.app$/, '대박.app');
  if ((sh('[ -e ' + q(NEW_APP) + ' ] || mv ' + q(APP_PATH) + ' ' + q(NEW_APP) + '; [ -d ' + q(NEW_APP) + ' ] && echo ok') || '').trim() === 'ok') {
    sh('/usr/libexec/PlistBuddy -c "Set :CFBundleName 대박" -c "Set :CFBundleDisplayName 대박" ' + q(NEW_APP + '/Contents/Info.plist') + ' >/dev/null 2>&1; true');
    APP_PATH = NEW_APP; RES_DIR = NEW_APP + '/Contents/Resources';
    cfg.loginItem = false;
    sh('osascript -e ' + q('tell application "System Events" to delete (every login item whose name is "혜민")') + ' >/dev/null 2>&1; true');
  }
}
// 응용 프로그램 폴더에서 실행할 때만 로그인 시 자동 실행 등록
if (APP_PATH.indexOf('/Applications/') === 0 && !cfg.loginItem) {
  sh('osascript -e ' + q('tell application "System Events" to if not (exists login item "대박") then make login item at end with properties {path:"' + APP_PATH + '", hidden:false}') + ' >/dev/null 2>&1 &');
  cfg.loginItem = true; saveCfg();
}
log('start ' + VERSION + ' from ' + APP_PATH + (cfg.sleep ? ' (잠자는 중)' : ''));

// ---------- 대사 (Claude가 쓴 말) ----------
var CHEER = ['오늘도 여기까지 온 거, 진짜 잘한 거야.', '천천히 해도 돼. 나도 벽 탈 땐 한 발씩 천천히 가.', '물 한 모금 마시고 다시 가 보자!', '네가 하는 일, 여기서 다 보고 있어. 멋져.', '막히면 잠깐 쉬어. 쉬는 것도 일이야.', '하나씩 끝내면 돼. 지금 그거 하나만!', '완벽 말고 완성! 일단 끝내 보자.', '어제보다 한 걸음이면 충분해.', '너 생각보다 훨씬 잘하고 있어.', '힘들면 기대도 돼. 내 복슬 털 푹신하거든.', '오늘 하루도 무사히! 내가 응원할게.', '실수해도 괜찮아. 고치면 되지 뭐.', '기지개 한 번 쭉! 그리고 다시 파이팅.', '지금 이 순간도 잘 버티고 있는 거야.', '네 속도대로 가. 난 벽에 붙어서 기다릴게.', '끝나면 맛있는 거 먹자. 그거 보고 달리자!'];
var JOKE = ['나 왜 안전모 쓰냐고? 머리가 커서 특대 사이즈로 맞췄지!', '강아지가 제일 좋아하는 공구는? 멍키스패너!', '세상에서 제일 뜨거운 과일은? 천도복숭아!', '우유가 넘어지면? 아야 우유!', '왕이 넘어지면? 킹콩!', '소가 웃으면? 우하하!', '바다가 화나면? 파도파도 끝이 없어.', '깨가 죽으면? 주근깨!', '할아버지가 좋아하는 돈은? 할머니!', '토끼가 쓰는 빗은? 래빗!', '자동차를 톡 치면? 카톡!', '꼬리가 자꾸 따라와. 누가 좀 떼 줘… 아니 떼지 마!', '개가 사람을 가르치면? 개인지도!'];
var HELLO_ANY = ['오늘 컨디션 어때? 어깨 한번 돌려 볼래?', '눈 좀 쉬었어? 먼 데 한번 봐 봐.', '오늘 기분 몇 점이야?', '물 마신 지 얼마나 됐어?', '허리 펴고 있어? 쭉 펴 보자!'];
function helloNow() {
  var h = new Date().getHours();
  if (h < 6) return ['이 시간까지 깨어 있어? 얼른 자야지.', '새벽이야. 따뜻하게 하고 쉬어.'];
  if (h < 11) return ['좋은 아침! 아침은 먹었어?', '잘 잤어? 오늘도 같이 힘내자.'];
  if (h < 14) return ['점심은 먹었어? 맛있는 거 먹어!', '점심 먹고 잠깐 바람 쐬는 거 어때?'];
  if (h < 18) return ['오후라 좀 졸리지? 스트레칭 한 번!', '간식 타임 어때? 당 충전!'];
  if (h < 22) return ['저녁은 먹었어? 오늘 고생 많았어.', '오늘 하루 어땠어? 수고했어.'];
  return ['밤이 깊었어. 오늘은 여기까지 할까?', '늦었네. 눈 감고 푹 쉬어.'];
}
var recent = [];
function pick(a) {
  var pool = a.filter(function (s) { return recent.indexOf(s) < 0; });
  if (!pool.length) pool = a;
  var r = pool[Math.floor(Math.random() * pool.length)];
  recent.push(r); if (recent.length > 8) recent.shift();
  return r;
}

// ---------- 상태 ----------
var vf = $.NSScreen.mainScreen.visibleFrame;
var x = 0, yd = 60, targetY = vf.size.height * 0.45, swayT = 0, petLocalY = 0, bubbleRight = false, dragArm = null, dragging = false;
if (cfg.posy > 0) { yd = cfg.posy; if (cfg.fixed) targetY = yd; }
var nextChat = Date.now() + 90000, targetX = -1, dirX = -1, dir = Math.random() < 0.5 ? -1 : 1, pause = 1.2, jumpY = 0, jumpV = 0, notice = 0, walkT = 0, lean = 0;
var sleepA = 0, menuOpen = false, bootAt = Date.now(), bubbleErr = 0, layerErr = 0;
var ignoring = true, winTopD = 0, bodyC = { x: -999, y: -999, rx: 1, ry: 1 };
var walking = false, wasNear = false, hidden = false, onTop = true, lastClick = 0, prevButtons = 0, pressOver = false;
var bubble = null, bubbleEnd = 0, bubbleRect = null, petLocalX = 0, winX = 0, winY = 0;
var last = Date.now(), blinkAt = Date.now() + 3000, blinkEnd = 0;

function say(kind) {
  sayText(kind === 'joke' ? pick(JOKE) : kind === 'hello' ? pick(Math.random() < 0.5 ? helloNow() : HELLO_ANY) : pick(CHEER));
}
function sayText(t) {
  if (jumpY === 0) jumpV = 520;
  bubble = t;
  bubbleEnd = Date.now() + 4500 + t.length * 90;
}

// ---------- 창 ----------
var win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(rc(0, 0, W, H), 0, 2, false);
win.setOpaque(false);
win.setBackgroundColor($.NSColor.clearColor);
win.setHasShadow(false);
win.setLevel(3); // floating
win.setCollectionBehavior(1 | 16 | 64); // 모든 데스크톱 공간, 고정, 창 전환 제외
win.setIgnoresMouseEvents(true);
win.setAcceptsMouseMovedEvents(true);
ObjC.registerSubclass({
  name: 'HyeminView',
  superclass: 'NSImageView',
  methods: {
    'acceptsFirstMouse:': { types: ['bool', ['id']], implementation: function () { return true; } },
    'mouseDown:': { types: ['void', ['id']], implementation: function (e) { mouseDownAt(e); } },
    'mouseDragged:': { types: ['void', ['id']], implementation: function (e) { mouseDragAt(e); } },
    'mouseUp:': { types: ['void', ['id']], implementation: function (e) { mouseUpAt(e); } },
    'rightMouseDown:': { types: ['void', ['id']], implementation: function (e) { clickAt(e, true); } }
  }
});
var iv = $.HyeminView.alloc.initWithFrame(rc(0, 0, W, H));
iv.setImageScaling(2);
win.setContentView(iv);
win.orderFrontRegardless;

// ---------- 메뉴 ----------
ObjC.registerSubclass({
  name: 'HyeminHandler',
  superclass: 'NSObject',
  methods: {
    'tick:': { types: ['void', ['id']], implementation: function () { try { tick(); } catch (e) { if (!tickErr) { tickErr = 1; log('tick ' + e + (e && e.line ? ' (줄 ' + e.line + ')' : '') + (e && e.stack ? ' | ' + String(e.stack).split('\n').slice(0, 3).join(' < ') : '')); } } } },
    'cheer:': { types: ['void', ['id']], implementation: function () { if (hidden) toggleHide(); say('cheer'); } },
    'joke:': { types: ['void', ['id']], implementation: function () { say('joke'); } },
    'hello:': { types: ['void', ['id']], implementation: function () { say('hello'); } },
    'toggle:': { types: ['void', ['id']], implementation: function () { toggleHide(); } },
    'top:': { types: ['void', ['id']], implementation: function () { setTop(!onTop); } },
    'quit:': { types: ['void', ['id']], implementation: function () { cfg.posx = x; cfg.posy = yd; saveCfg(); if (/hyemin/i.test(TMP) && TMP.length > 10) sh('rm -rf ' + q(TMP)); app.terminate($()); } },
    'notiOn:': { types: ['void', ['id']], implementation: function () { setOn(!cfg.on); } },
    'kMail:': { types: ['void', ['id']], implementation: function () { cfg.mail = !cfg.mail; changed(); sayText('메일 알림 ' + (cfg.mail ? '켰어!' : '껐어.')); } },
    'kClock:': { types: ['void', ['id']], implementation: function () { cfg.clock = cfg.clock === false; changed(); sayText('정각·점심 알림 ' + (cfg.clock ? '켰어!' : '껐어.')); } },
    'kCal:': { types: ['void', ['id']], implementation: function () { cfg.cal = !cfg.cal; changed(); sayText('네이버 캘린더 알림 ' + (cfg.cal ? '켰어!' : '껐어.')); } },
    'kSms:': { types: ['void', ['id']], implementation: function () { cfg.sms = !cfg.sms; changed(); sayText('문자 알림 ' + (cfg.sms ? '켰어!' : '껐어.')); } },
    'kKakao:': { types: ['void', ['id']], implementation: function () { cfg.kakao = !cfg.kakao; changed(); sayText('카카오톡 알림 ' + (cfg.kakao ? '켰어!' : '껐어.')); } },
    'updNow:': { types: ['void', ['id']], implementation: function () { checkUpdateNow(); } },
    'account:': { types: ['void', ['id']], implementation: function () { accountDialog(); } },
    'accDaum:': { types: ['void', ['id']], implementation: function () { mailDialog('daum'); } },
    'accGmail:': { types: ['void', ['id']], implementation: function () { mailDialog('gmail'); } },
    'city:': { types: ['void', ['id']], implementation: function () { cityDialog(); } },
    'brief:': { types: ['void', ['id']], implementation: function () { wakeBrief(); } },
    'newChat:': { types: ['void', ['id']], implementation: function () { newChat(); } },
    'proj:': { types: ['void', ['id']], implementation: function (sender) { switchProject(ObjC.unwrap(sender.representedObject)); } },
    'wxPick:': { types: ['void', ['id']], implementation: function (sender) { setWxFix(ObjC.unwrap(sender.representedObject)); } },
    'wxRecheck:': { types: ['void', ['id']], implementation: function () { cfg.wxFix = ''; changed(); nextWx = 0; nextLoc = 0; sayText('날씨 다시 확인할게!'); } },
    'projNew:': { types: ['void', ['id']], implementation: function () { newProject(); } },
    'projIns:': { types: ['void', ['id']], implementation: function () { editInstructions(); } },
    'projAdd:': { types: ['void', ['id']], implementation: function () { addFiles(); } },
    'projClear:': { types: ['void', ['id']], implementation: function () { clearFiles(); } },
    'projDel:': { types: ['void', ['id']], implementation: function () { deleteProject(); } },
    'submitAsk:': { types: ['void', ['id']], implementation: function () { submitAsk(); } },
    'chatSubmit:': { types: ['void', ['id']], implementation: function () { chatSubmit(); } },
    'apikey:': { types: ['void', ['id']], implementation: function () { apiKeyDialog(); } },
    'hk1:': { types: ['void', ['id']], implementation: function () { setHotkey('ctrl2'); } },
    'hk2:': { types: ['void', ['id']], implementation: function () { setHotkey('opt2'); } },
    'hk3:': { types: ['void', ['id']], implementation: function () { setHotkey('combo'); } },
    'outSafety:': { types: ['void', ['id']], implementation: function () { setOutfit('safety'); } },
    'outPink:': { types: ['void', ['id']], implementation: function () { setOutfit('pink'); } },
    'outHood:': { types: ['void', ['id']], implementation: function () { setOutfit('hood'); } },
    'outDaily:': { types: ['void', ['id']], implementation: function () { setOutfit('daily'); } },
    'sideRight:': { types: ['void', ['id']], implementation: function () { setSide('right'); } },
    'sideLeft:': { types: ['void', ['id']], implementation: function () { setSide('left'); } },
    'sideBottom:': { types: ['void', ['id']], implementation: function () { setSide('bottom'); } },
    'sideTop:': { types: ['void', ['id']], implementation: function () { setSide('top'); } },
    'sideHalf:': { types: ['void', ['id']], implementation: function () { cfg.half = cfg.half === false; saveCfg(); syncMenu(); sayText(cfg.half ? '절반만 다닐게!' : '끝에서 끝까지 다닐게!'); } },
    'binBtn:': { types: ['void', ['id']], implementation: function (sender) { binBtn(sender); } },
    'chatLog:': { types: ['void', ['id']], implementation: function () { showChat(); } },
    'digNow:': { types: ['void', ['id']], implementation: function () { forceWork('dig'); } },
    'workAny:': { types: ['void', ['id']], implementation: function () { forceWork('any'); } },
    'workHammer:': { types: ['void', ['id']], implementation: function () { forceWork('hammer'); } },
    'workSurvey:': { types: ['void', ['id']], implementation: function () { forceWork('survey'); } },
    'workInspect:': { types: ['void', ['id']], implementation: function () { forceWork('inspect'); } },
    'workBarrow:': { types: ['void', ['id']], implementation: function () { forceWork('barrow'); } },
    'workRadio:': { types: ['void', ['id']], implementation: function () { forceWork('radio'); } },
    'workTbm:': { types: ['void', ['id']], implementation: function () { forceWork('tbm'); } },
    'charDog:': { types: ['void', ['id']], implementation: function () { setChar('dog'); } },
    'charGecko:': { types: ['void', ['id']], implementation: function () { setChar('gecko'); } },
    'fixOn:': { types: ['void', ['id']], implementation: function () { setFixed(true); } },
    'fixOff:': { types: ['void', ['id']], implementation: function () { setFixed(false); } },
    'sleep:': { types: ['void', ['id']], implementation: function () { setSleep(!cfg.sleep); } },
    'ask:': { types: ['void', ['id']], implementation: function () { if (hidden) toggleHide(); showInput(); } }
  }
});
var tickErr = 0;
var handler = $.HyeminHandler.alloc.init;

var WX_PICK = [['', '자동 (실제 날씨)'], ['rain', '비 ☔'], ['storm', '천둥번개 ⛈'], ['snow', '눈 ❄'], ['clear', '맑음 ☀'], ['cloud', '흐림 ☁'], ['fog', '안개'], ['hot', '더위 😎'], ['cold', '추위 🧣'], ['night', '밤 🌙']];
function wxName(w) { for (var i = 0; i < WX_PICK.length; i++) if (WX_PICK[i][0] === w) return WX_PICK[i][1]; return w; }
var wxMenus = [], wxLine = '날씨 확인 중', wxAuto = '';
function wxMenu() {
  var top = item('날씨 고르기', null), sub = $.NSMenu.alloc.initWithTitle('날씨 고르기');
  var info = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('지금: ' + wxLine, null, ''); info.setEnabled(false); sub.addItem(info);
  sub.addItem($.NSMenuItem.separatorItem);
  var picks = WX_PICK.map(function (p) { var it = item(p[1], 'wxPick:'); it.setRepresentedObject($(p[0])); sub.addItem(it); return it; });
  sub.addItem($.NSMenuItem.separatorItem);
  sub.addItem(item('지금 다시 확인', 'wxRecheck:'));
  top.setSubmenu(sub);
  wxMenus.push({ info: info, picks: picks });
  return top;
}
function syncWxMenu() {
  wxMenus.forEach(function (m) {
    m.info.setTitle('지금: ' + wxLine + (cfg.wxFix ? '  · 고정: ' + wxName(cfg.wxFix) : ''));
    m.picks.forEach(function (it, i) { it.setState(WX_PICK[i][0] === (cfg.wxFix || '') ? 1 : 0); });
  });
}
function setWxFix(w) {
  cfg.wxFix = w; changed();
  if (!w) { sayText('실제 날씨로 돌아왔어! 다시 확인해 볼게.'); nextWx = 0; }
  else { wxNow = w; sayText(wxName(w) + '(으)로 고정했어. 바꾸려면 우클릭 → 날씨 고르기!'); }
  syncWxMenu();
}
function item(title, sel) {
  var it = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, sel, '');
  it.setTarget(handler);
  return it;
}
var petMenu = $.NSMenu.alloc.initWithTitle('대박');
var head = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(petCall() + '에게…', null, '');
head.setEnabled(false);
petMenu.addItem(head);
var miAskItem = item('대박이에게 물어보기…', 'ask:'); petMenu.addItem(miAskItem);
var miHotkey = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('검색창 단축키', null, '');
var hkMenu = $.NSMenu.alloc.initWithTitle('검색창 단축키');
var miHk1 = item('Control 두 번 빠르게 (추천)', 'hk1:'), miHk2 = item('Option 두 번 빠르게', 'hk2:'), miHk3 = item('⌃⇧H', 'hk3:');
[miHk1, miHk2, miHk3].forEach(function (m) { hkMenu.addItem(m); });
miHotkey.setSubmenu(hkMenu); petMenu.addItem(miHotkey);
petMenu.addItem(item('새 대화 시작', 'newChat:'));
var miProjects = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('프로젝트', null, '');
var projMenu = $.NSMenu.alloc.initWithTitle('프로젝트'); projMenu.setAutoenablesItems(false);
miProjects.setSubmenu(projMenu); petMenu.addItem(miProjects);
var miSleep = item('잠자기', 'sleep:'); petMenu.addItem(miSleep);
var charMenu = $.NSMenu.alloc.initWithTitle('캐릭터'), miCharItem = item('캐릭터', null);
var miDog = item('강아지 · 대박이', 'charDog:'), miGecko = item('도마뱀 · 혜민이', 'charGecko:');
var workMenu = $.NSMenu.alloc.initWithTitle('작업 시키기'), miWork = item('작업 시키기', null);
workMenu.addItem(item('아무거나', 'workAny:'));
[['dig', '삽질', 'digNow:'], ['hammer', '망치질', 'workHammer:'], ['survey', '측량', 'workSurvey:'], ['inspect', '안전점검', 'workInspect:'], ['barrow', '손수레', 'workBarrow:'], ['radio', '무전', 'workRadio:'], ['tbm', 'TBM (작업 전 안전회의)', 'workTbm:']].forEach(function (w) { workMenu.addItem(item(w[1], w[2])); });
petMenu.addItem(item('대화 기록 보기', 'chatLog:'));
miWork.setSubmenu(workMenu); petMenu.addItem(miWork);
var sideMenu = $.NSMenu.alloc.initWithTitle('다니는 곳'), miSideItem = item('다니는 곳', null), miSides = [];
[['right', '오른쪽 벽', 'sideRight:'], ['left', '왼쪽 벽', 'sideLeft:'], ['bottom', '바닥 (아래쪽)', 'sideBottom:'], ['top', '천장 (위쪽)', 'sideTop:']].forEach(function (d) { var mi = item(d[1], d[2]); miSides.push([d[0], mi]); sideMenu.addItem(mi); });
sideMenu.addItem($.NSMenuItem.separatorItem);
var miHalf = item('절반만 다니기 (벽은 아래 절반, 바닥·천장은 오른쪽 절반)', 'sideHalf:'); sideMenu.addItem(miHalf);
miSideItem.setSubmenu(sideMenu); petMenu.addItem(miSideItem);
charMenu.addItem(miDog); charMenu.addItem(miGecko); charMenu.addItem($.NSMenuItem.separatorItem);
var OUTFITS = [['safety', '안전모·형광조끼', 'outSafety:'], ['pink', '분홍 털옷', 'outPink:'], ['hood', '파란 후드티', 'outHood:'], ['daily', '매일 바꿔 입기', 'outDaily:']], miOutfits = [];
OUTFITS.forEach(function (o) { var mi = item('대박이 옷: ' + o[1], o[2]); miOutfits.push([o[0], mi]); charMenu.addItem(mi); }); miCharItem.setSubmenu(charMenu); petMenu.addItem(miCharItem);
var miFixed = item('위치 고정 (끌어서 옮기기만)', 'fixOn:'), miRoam = item('돌아다니기', 'fixOff:'); petMenu.addItem(miFixed); petMenu.addItem(miRoam);
petMenu.addItem($.NSMenuItem.separatorItem);
petMenu.addItem($.NSMenuItem.separatorItem);
var notiHead = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('알림 켜기·끄기', null, ''); notiHead.setEnabled(false); petMenu.addItem(notiHead);
petMenu.setAutoenablesItems(false);
var miClock = item('정각·점심 알림', 'kClock:'), miOn = item('모든 알림', 'notiOn:'), miKakao = item('카카오톡 알림', 'kKakao:'), miSms = item('문자 알림', 'kSms:'), miMail = item('메일 알림 (네이버·다음·구글)', 'kMail:'), miCal = item('네이버 캘린더 알림', 'kCal:');
[miOn, miKakao, miSms, miMail, miCal, miClock].forEach(function (m) { petMenu.addItem(m); });
petMenu.addItem($.NSMenuItem.separatorItem);
petMenu.addItem(mailConnectMenu());
petMenu.addItem(item('업데이트 확인 (지금 ' + VERSION + ')', 'updNow:'));
petMenu.addItem(item('Claude API 키 설정…', 'apikey:'));
petMenu.addItem(wxMenu());
petMenu.addItem(item('날씨 지역 설정…', 'city:'));
petMenu.addItem(item('날씨·증시 브리핑', 'brief:'));

var trayMenu = $.NSMenu.alloc.initWithTitle('대박');
var miHide = item('대박 숨기기', 'toggle:');
trayMenu.addItem(miHide);
var traySleep = item('잠자기', 'sleep:'); trayMenu.addItem(traySleep);
trayMenu.addItem(item('대박이에게 물어보기…', 'ask:'));
var miTop = item('항상 다른 창 위에', 'top:');
miTop.setState(1);
trayMenu.addItem(miTop);
var trayOn = item('알림 받기', 'notiOn:'); trayMenu.addItem(trayOn);
trayMenu.addItem(mailConnectMenu());
trayMenu.addItem(item('업데이트 확인 (지금 ' + VERSION + ')', 'updNow:'));
trayMenu.addItem(item('Claude API 키 설정…', 'apikey:'));
trayMenu.addItem(wxMenu());
trayMenu.addItem(item('날씨 지역 설정…', 'city:'));
trayMenu.addItem($.NSMenuItem.separatorItem);
trayMenu.addItem(item('종료', 'quit:'));

// 메뉴 막대 아이콘
var icon;
function drawMenuIcon() {
  icon = $.NSImage.alloc.initWithSize($.NSMakeSize(18, 18));
  icon.lockFocusFlipped(true);
  if (cfg.character === 'gecko') drawGecko(0.5, 0, 0.175, { walking: false, walkT: 0, swayT: 0, px: 0, py: 1 });
  else { dogOutfit = curOutfit(); } if (cfg.character !== 'gecko') drawDog(-1, 0.5, 0.2, { walking: false, walkT: 0, swayT: 0, px: 0, py: 1 });
  icon.unlockFocus;
  icon.setTemplate(false);
  if (typeof status !== 'undefined' && status) status.button.setImage(icon);
}
drawMenuIcon();
var bigIcon = $.NSImage.alloc.initWithContentsOfFile($.NSFileManager.defaultManager.currentDirectoryPath.js + '/hyemin.icns');
app.setApplicationIconImage(bigIcon.isNil() ? icon : bigIcon);
var mainMenu = $.NSMenu.alloc.initWithTitle('');
var appItem = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('대박', null, '');
var appMenu = $.NSMenu.alloc.initWithTitle('대박');
appMenu.addItem(item('대박 종료', 'quit:'));
appMenu.itemAtIndex(0).setKeyEquivalent('q');
appItem.setSubmenu(appMenu);
mainMenu.addItem(appItem);
app.setMainMenu(mainMenu);
var status = $.NSStatusBar.systemStatusBar.statusItemWithLength(-1);
status.button.setImage(icon);
status.button.setToolTip('대박 ' + VERSION + ' — 벽 타는 중');
status.setMenu(trayMenu);

function toggleHide() {
  hidden = !hidden;
  if (hidden) { win.orderOut($()); miHide.setTitle('대박 보이기'); }
  else { win.orderFrontRegardless; miHide.setTitle('대박 숨기기'); }
}
function setSleep(v) {
  cfg.sleep = v; saveCfg(); syncMenu();
  if (v) { bubble = null; sayText('잘 자… 알림 오면 깨워 줄게. 쿨쿨.'); }
  else { sayText(pick(['잘 잤다! 오늘 날씨랑 증시 알려 줄게~', '으쌰! 깼어. 바깥 소식부터 볼까?', '기지개 쭉~ 브리핑 준비 중!'])); wakeBrief(); }
}
function askClaude() {
  app.activateIgnoringOtherApps(true);
  try {
    var r = SA.displayDialog('대박이에게 무엇을 물어볼까요?\n바로 대답해 줘요. 프로그램·폴더·파일 이름을 말하면 찾아서 열기 버튼을 보여 줘요.',
      { defaultAnswer: '', buttons: ['취소', '묻기'], defaultButton: '묻기', cancelButton: '취소', withTitle: '대박이에게 물어보기' });
    var t = String(r.textReturned).trim();
    if (t) ask(t);
  } catch (e) { }
}
function buildProjectMenu() {
  if (typeof projects === 'undefined') return;
  projMenu.removeAllItems;
  var cp = curProject();
  miProjects.setTitle('프로젝트 · ' + cp.name);
  projects.forEach(function (p) {
    var it = item(p.name + ((p.history || []).length ? '  (대화 ' + p.history.length + ')' : ''), 'proj:');
    it.setRepresentedObject($(p.id)); it.setState(p.id === cp.id ? 1 : 0); projMenu.addItem(it);
  });
  projMenu.addItem($.NSMenuItem.separatorItem);
  projMenu.addItem(item('새 프로젝트 만들기…', 'projNew:'));
  [['지침 바꾸기…', 'projIns:'], ['자료 파일 추가…', 'projAdd:'], ['자료 목록 비우기', 'projClear:'], ['이 프로젝트 삭제', 'projDel:']].forEach(function (a) {
    var it = item(a[0], a[1]); it.setEnabled(cp.id !== 'general'); projMenu.addItem(it);
  });
}
function syncMenu() {
  try { syncWxMenu(); } catch (e) { }
  if (typeof miHk1 !== 'undefined' && miHk1) { var hk = cfg.hotkey || 'ctrl2'; miHk1.setState(hk === 'ctrl2' ? 1 : 0); miHk2.setState(hk === 'opt2' ? 1 : 0); miHk3.setState(hk === 'combo' ? 1 : 0); miHotkey.setTitle('검색창 단축키 · ' + hotkeyName()); miAskItem.setTitle('대박이에게 물어보기…  (' + hotkeyName() + ')'); }
  if (typeof miSides !== 'undefined') { miSides.forEach(function (m) { m[1].setState((cfg.side || 'right') === m[0] && !cfg.fixed ? 1 : 0); }); miHalf.setState(cfg.half !== false ? 1 : 0); }
  if (typeof miOutfits !== 'undefined') miOutfits.forEach(function (m) { m[1].setState((cfg.outfit || 'safety') === m[0] ? 1 : 0); });
  if (typeof miDog !== 'undefined' && miDog) { miDog.setState(cfg.character !== 'gecko' ? 1 : 0); miGecko.setState(cfg.character === 'gecko' ? 1 : 0); }
  if (typeof miFixed !== 'undefined' && miFixed) { miFixed.setState(cfg.fixed ? 1 : 0); miRoam.setState(cfg.fixed ? 0 : 1); }
  buildProjectMenu();
  miSleep.setTitle(cfg.sleep ? '깨우기' : '잠자기'); traySleep.setTitle(cfg.sleep ? '깨우기' : '잠자기');
  miOn.setState(cfg.on ? 1 : 0); trayOn.setState(cfg.on ? 1 : 0);
  miOn.setTitle('모든 알림 · ' + (cfg.on ? '켜짐' : '꺼짐'));
  [[miKakao, '카카오톡 알림', cfg.kakao], [miSms, '문자 알림', cfg.sms], [miMail, '메일 알림 (네이버·다음·구글)', cfg.mail], [miCal, '네이버 캘린더 알림', cfg.cal], [miClock, '정각·점심 알림', cfg.clock !== false]].forEach(function (p) {
    var on = p[2] && cfg.on; p[0].setState(on ? 1 : 0); p[0].setTitle(p[1] + ' · ' + (on ? '켜짐' : '꺼짐')); p[0].setEnabled(cfg.on);
  });
}
function changed() { saveCfg(); resetWatch(); syncMenu(); }
function setOn(v) {
  cfg.on = v; changed();
  if (!v) { notices = []; cur = null; }
  sayText(v ? '알림 켰어! 새 소식 오면 바로 알려 줄게.' : '알림 껐어. 조용히 벽에 붙어 있을게.');
}
function mailConnectMenu() {
  var top = item('메일 알림 연결', null), sub = $.NSMenu.alloc.initWithTitle('메일 알림 연결');
  sub.addItem(item('네이버 메일…', 'account:'));
  sub.addItem(item('다음 메일…', 'accDaum:'));
  sub.addItem(item('구글 메일 (Gmail)…', 'accGmail:'));
  top.setSubmenu(sub);
  return top;
}
// 다음·구글 메일: IMAP + 앱 비밀번호
function mailDialog(kind) {
  app.activateIgnoringOtherApps(true);
  var daum = kind === 'daum', name = daum ? '다음' : '구글', host = daum ? 'imap.daum.net' : 'imap.gmail.com';
  var svc = daum ? 'hyemin.daum' : 'hyemin.gmail', idKey = daum ? 'daumId' : 'gmailId', T = '대박 · ' + name + ' 메일 알림';
  try {
    var cur = cfg[idKey] || '';
    var btns = cur ? ['계정 지우기', '닫기', '연결하기'] : ['닫기', '연결하기'];
    var r0 = SA.displayDialog(name + ' 메일 연결 (새 메일 오면 바로 알려 줘요)\n\n' +
      (daum ? '① 다음 메일 → ⚙환경설정 → IMAP/POP3 → IMAP 사용함 → 저장\n② 카카오계정 2단계 인증을 쓰면 앱 비밀번호 만들기\n③ 메일 주소와 비밀번호 입력'
            : '① 구글 계정 → 보안 → 2단계 인증 켜기\n② 앱 비밀번호 만들기 (이름: 대박) → 16자리 복사\n③ 메일 주소와 앱 비밀번호 입력') +
      (cur ? '\n\n지금 연결된 주소: ' + cur : ''), { buttons: btns, defaultButton: '연결하기', cancelButton: '닫기', withTitle: T });
    if (r0.buttonReturned === '계정 지우기') {
      sh('security delete-generic-password -s ' + svc + ' -a ' + q(cur) + ' >/dev/null 2>&1');
      cfg[idKey] = ''; changed(); sayText(name + ' 메일 연결 지웠어.'); return;
    }
    if (daum) {
      sh('open https://mail.daum.net/');
      SA.displayDialog('방금 열린 다음 메일에서\n\n⚙ 환경설정 → IMAP/POP3 → IMAP 사용함 → 저장\n\n다 했으면 \'다음\'을 눌러 주세요.', { buttons: ['취소', '다음'], defaultButton: '다음', cancelButton: '취소', withTitle: T });
    } else {
      sh('open https://myaccount.google.com/apppasswords');
      SA.displayDialog('방금 열린 구글 앱 비밀번호 화면에서\n(2단계 인증이 꺼져 있으면 먼저 켜야 해요)\n\n앱 이름에 \'대박\' → 만들기 → 16자리 비밀번호 복사\n\n다 했으면 \'다음\'을 눌러 주세요.', { buttons: ['취소', '다음'], defaultButton: '다음', cancelButton: '취소', withTitle: T });
    }
    app.activateIgnoringOtherApps(true);
    var r = SA.displayDialog(name + ' 메일 주소' + (daum ? ' (예: abc@daum.net, abc@hanmail.net)' : ' (예: abc@gmail.com)'), { defaultAnswer: cur, buttons: ['취소', '다음'], defaultButton: '다음', cancelButton: '취소', withTitle: T });
    var uid = String(r.textReturned).trim();
    if (!uid) return;
    var tries = uid.indexOf('@') >= 0 ? [uid] : daum ? [uid + '@daum.net', uid + '@hanmail.net', uid] : [uid + '@gmail.com'];
    while (true) {
      var p = SA.displayDialog((daum ? '비밀번호 (2단계 인증을 쓰면 앱 비밀번호)' : '앱 비밀번호 16자리 (구글 로그인 비밀번호는 안 돼요)') + '\n\n맥 키체인에만 저장돼요.',
        { defaultAnswer: '', hiddenAnswer: true, buttons: ['취소', '연결하기'], defaultButton: '연결하기', cancelButton: '취소', withTitle: T });
      var pw = daum ? String(p.textReturned).trim() : String(p.textReturned).replace(/\s/g, '');
      var code = -1, got = null;
      tries.some(function (t) {
        sh('security add-generic-password -U -s ' + svc + ' -a ' + q(t) + ' -w ' + q(pw));
        code = parseInt(String(sh(curl(svc, t) + "--max-time 20 --url 'imaps://" + host + ":993/INBOX' -X 'EXAMINE INBOX' >/dev/null 2>&1; echo $?")).trim(), 10);
        if (code !== 67) { got = t; return true; }
        sh('security delete-generic-password -s ' + svc + ' -a ' + q(t) + ' >/dev/null 2>&1');
        return false;
      });
      if (code === 0) { cfg[idKey] = got; cfg.mail = true; changed(); sayText(name + ' 메일 연결 성공! 새 메일 오면 바로 알려 줄게.'); return; }
      SA.displayDialog(code === 67 ? (daum ? '로그인이 안 됐어요.\nIMAP 사용함을 켜고 저장했는지, 비밀번호(2단계 인증이면 앱 비밀번호)를 확인해 주세요.' : '로그인이 안 됐어요.\n2단계 인증을 켜고 만든 16자리 앱 비밀번호를 넣었는지 확인해 주세요.') : name + '에 연결이 안 돼요. 인터넷을 확인해 주세요.',
        { buttons: ['그만하기', '다시 입력'], defaultButton: '다시 입력', cancelButton: '그만하기', withTitle: T, withIcon: 'caution' });
    }
  } catch (e) { }
}
function accountDialog() {
  app.activateIgnoringOtherApps(true);
  var T = '대박 · 네이버 메일 알림';
  try {
    var btns = cfg.id ? ['계정 지우기', '닫기', '아이디로 연결'] : ['닫기', '아이디로 연결'];
    var r0 = SA.displayDialog('네이버 메일 알림 받는 법\n\n방법 1 · 로그인 없이 (지금 켜져 있어요)\n아이폰 \'네이버 메일\' 앱 알림이 맥(아이폰 미러링)에 뜨거나, 크롬·사파리에서 네이버 메일 알림을 허용해 두면 대박이가 바로 알려 줘요.\n\n방법 2 · 아이디로 바로 연결 (캘린더 알림도)\n① 네이버 메일에서 IMAP 사용함 켜기\n② 애플리케이션 비밀번호 만들기 (네이버 정책상 필수)' + (cfg.id ? '\n\n지금 연결된 아이디: ' + cfg.id : ''),
      { buttons: btns, defaultButton: '아이디로 연결', cancelButton: '닫기', withTitle: T });
    if (r0.buttonReturned === '계정 지우기') {
      sh('security delete-generic-password -s hyemin.naver -a ' + q(cfg.id) + ' >/dev/null 2>&1');
      cfg.id = ''; changed(); sayText('네이버 계정 지웠어. 로그인 없이 받는 방법은 계속 켜져 있어!'); return;
    }
    sh('open https://mail.naver.com/');
    SA.displayDialog('방금 열린 네이버 메일에서\n\n⚙ 환경설정 → POP3/IMAP 설정 → IMAP/SMTP 설정 → \'사용함\' → 저장\n\n다 했으면 \'다음\'을 눌러 주세요.', { buttons: ['취소', '다음'], defaultButton: '다음', cancelButton: '취소', withTitle: T });
    sh("open 'https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity&lang=ko_KR'");
    SA.displayDialog('네이버 정책상 로그인 비밀번호로는 연결이 안 돼요.\n\n방금 열린 네이버 보안설정에서\n2단계 인증 켜기 → 애플리케이션 비밀번호 관리 → 생성\n\n만들어진 비밀번호를 복사해 두고 \'다음\'을 눌러 주세요.', { buttons: ['취소', '다음'], defaultButton: '다음', cancelButton: '취소', withTitle: T });
    app.activateIgnoringOtherApps(true);
    var r = SA.displayDialog('네이버 아이디', { defaultAnswer: cfg.id || '', buttons: ['취소', '다음'], defaultButton: '다음', cancelButton: '취소', withTitle: T });
    var id = String(r.textReturned).trim().replace('@naver.com', '');
    if (!id) return;
    while (true) {
      var p = SA.displayDialog('애플리케이션 비밀번호 (방금 만든 것)\n\n맥 키체인에만 저장돼요.',
        { defaultAnswer: '', hiddenAnswer: true, buttons: ['취소', '연결하기'], defaultButton: '연결하기', cancelButton: '취소', withTitle: T });
      var pw = String(p.textReturned).replace(/[\s-]/g, '');
      var old = cfg.id, code = -1;
      [id, id + '@naver.com'].some(function (tryId) {
        sh('security add-generic-password -U -s hyemin.naver -a ' + q(tryId) + ' -w ' + q(pw));
        cfg.id = tryId;
        code = parseInt(String(sh(curl() + "--max-time 20 --url 'imaps://imap.naver.com:993/INBOX' -X 'EXAMINE INBOX' >/dev/null 2>&1; echo $?")).trim(), 10);
        return code !== 67;
      });
      if (code === 0) { cfg.mail = true; changed(); sayText('네이버 연결 성공! 새 메일·일정 오면 바로 알려 줄게.'); return; }
      cfg.id = old;
      var again = SA.displayDialog(code === 67 ? '로그인이 안 됐어요.\n① IMAP 사용함을 켜고 저장했는지\n② 로그인 비밀번호가 아니라 애플리케이션 비밀번호를 넣었는지 확인해 주세요.' : '네이버에 연결이 안 돼요. 인터넷을 확인해 주세요.',
        { buttons: ['그만하기', '다시 입력'], defaultButton: '다시 입력', cancelButton: '그만하기', withTitle: T, withIcon: 'caution' });
    }
  } catch (e) { }
}
function setTop(v) {
  onTop = v; miTop.setState(v ? 1 : 0); cfg.top = v; saveCfg();
  win.setLevel(v ? 3 : 0);
  if (!hidden) win.orderFrontRegardless;
}

// ---------- 그리기 ----------
function body() {
  var p = $.NSBezierPath.bezierPath;
  p.moveToPoint(pt(50, 11));
  p.curveToPointControlPoint1ControlPoint2(pt(93, 55), pt(79, 11), pt(93, 33));
  p.curveToPointControlPoint1ControlPoint2(pt(50, 84), pt(93, 75), pt(75, 84));
  p.curveToPointControlPoint1ControlPoint2(pt(7, 55), pt(25, 84), pt(7, 75));
  p.curveToPointControlPoint1ControlPoint2(pt(50, 11), pt(7, 33), pt(21, 11));
  p.closePath;
  return p;
}


// ---------- 대박: 벽을 타는 주황색 꼬마 도마뱀(게코) ----------
function strokeLine(pts, w, c) {
  var b = $.NSBezierPath.bezierPath; b.moveToPoint(pt(pts[0][0], pts[0][1]));
  for (var i = 1; i < pts.length; i++) b.lineToPoint(pt(pts[i][0], pts[i][1]));
  b.setLineWidth(w); b.setLineCapStyle(1); b.setLineJoinStyle(1); c.setStroke; b.stroke;
}
function strokeCurve(a, c1, c2, z, w, c) {
  var b = $.NSBezierPath.bezierPath; b.moveToPoint(pt(a[0], a[1]));
  b.curveToPointControlPoint1ControlPoint2(pt(z[0], z[1]), pt(c1[0], c1[1]), pt(c2[0], c2[1]));
  b.setLineWidth(w); b.setLineCapStyle(1); c.setStroke; b.stroke;
}
function drawGecko(ox, oy, k, o) {
  save();
  xf(ox, oy, k, k, 0);
  if (o.spin) { xf(50, 52, 1, 1, o.spin); xf(-50, -52, 1, 1, 0); }
  var DARK = col(214, 92, 14), TOE = col(255, 176, 96), TAIL = col(232, 102, 16);
  var sw = Math.sin(o.swayT * 2.4) * 5 + (o.walking ? Math.sin(o.walkT * 9) * 4 : 0);
  strokeLine([[50, 74], [51 + sw * 0.3, 84]], 11, TAIL);
  strokeLine([[51 + sw * 0.3, 84], [55 + sw * 0.7, 92]], 7.5, TAIL);
  strokeLine([[55 + sw * 0.7, 92], [62 + sw, 98]], 4.5, TAIL);
  [[38, 44, 25, 41, 17, 31, 0, -1], [62, 44, 75, 41, 83, 31, 1, -1], [38, 70, 25, 72, 18, 82, 1, 1], [62, 70, 75, 72, 82, 82, 0, 1]].forEach(function (L) {
    var ph = o.walkT * 9 + L[6] * Math.PI;
    var mv = o.walking ? Math.sin(ph) * 5 : 0, lift = o.walking ? Math.max(0, Math.cos(ph)) * 2.5 : 0;
    var fx = L[4], fy = L[5] + mv, d = L[7], sx = fx < 50 ? -1 : 1;
    strokeLine([[L[0], L[1]], [L[2], L[3] + mv * 0.6 - lift], [fx, fy]], 6, DARK);
    oval(fx - 2.6 + sx * 3.5, fy - 2.6 + d * 1.5, 5.2, 5.2, TOE);
    oval(fx - 2.6, fy - 2.6 + d * 4.5, 5.2, 5.2, TOE);
    oval(fx - 2.6 - sx * 3, fy - 2.6 + d * 3.5, 5.2, 5.2, TOE);
  });
  var sq = o.stretch ? 1.05 : 1;
  xf(50, 58, 2 - sq, sq, 0); xf(-50, -58, 1, 1, 0);
  gradient.drawInBezierPathRelativeCenterPosition($.NSBezierPath.bezierPathWithOvalInRect(rc(33, 36, 34, 46)), pt(-0.3, -0.4));
  var SPOT = col(205, 80, 10, 0.59);
  oval(41, 53, 6, 6, SPOT); oval(53.5, 61, 5, 5, SPOT); oval(45, 69, 4, 4, SPOT);
  gradient.drawInBezierPathRelativeCenterPosition($.NSBezierPath.bezierPathWithOvalInRect(rc(28, 12, 44, 38)), pt(-0.35, -0.45));
  oval(36, 15, 12, 6, col(255, 255, 255, 0.35));
  oval(29, 15, 20, 20, col(240, 120, 24)); oval(51, 15, 20, 20, col(240, 120, 24));
  [39, 61].forEach(function (ex) {
    var isWink = o.wink && ex < 50 && !o.sleeping;
    if (o.sleeping || o.blink || isWink) {
      if (isWink) strokeCurve([ex - 6, 27], [ex - 3, 22], [ex + 3, 22], [ex + 6, 27], 2.4, INK);
      else strokeCurve([ex - 6, 25], [ex - 3, 29], [ex + 3, 29], [ex + 6, 25], 2.4, INK);
      return;
    }
    oval(ex - 7.5, 17.5, 15, 15, WHITE);
    oval(ex + o.px - 4.4, 25 + o.py - 4.4, 8.8, 8.8, INK);
    oval(ex + o.px - 3, 23 + o.py - 1.5, 3, 3, WHITE);
  });
  oval(29, 36, 9, 5, BLUSH); oval(62, 36, 9, 5, BLUSH);
  if (o.tongue) { oval(46, 39, 8, 10, col(255, 105, 120)); strokeCurve([41, 38.5], [46, 42], [54, 42], [59, 38.5], 2.3, INK); }
  else if (o.talking) oval(46.5, 37, 7, 6.5, INK);
  else strokeCurve([42, 38.5], [46, 42], [54, 42], [58, 38.5], 2.3, INK);
  restore();
}


// ---------- 대박: 하얀 복슬강아지 (분홍 털옷) ----------
function puff(c, cx, cy, r, n, jag, rot) {
  var p = $.NSBezierPath.bezierPath;
  for (var i = 0; i < n; i++) {
    var a0 = rot + i * Math.PI * 2 / n, a1 = rot + (i + 1) * Math.PI * 2 / n, am = (a0 + a1) / 2;
    if (i === 0) p.moveToPoint(pt(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r));
    p.curveToPointControlPoint1ControlPoint2(pt(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r),
      pt(cx + Math.cos(am - 0.15) * (r + jag), cy + Math.sin(am - 0.15) * (r + jag)),
      pt(cx + Math.cos(am + 0.15) * (r + jag), cy + Math.sin(am + 0.15) * (r + jag)));
  }
  p.closePath; c.setFill; p.fill;
}
function drawDog(ox, oy, k, o) {
  var FUR = col(252, 250, 246), FUR_S = col(214, 208, 200), CREAM = col(240, 230, 214), PINK = dogOutfit === 'safety' ? col(205, 235, 60) : dogOutfit === 'hood' ? col(130, 180, 240) : col(246, 190, 204), PINK_D = dogOutfit === 'safety' ? col(240, 140, 40) : dogOutfit === 'hood' ? col(90, 140, 210) : col(226, 160, 178), BACK = col(236, 228, 220), DINK = col(30, 24, 26);
  var px = o.px || 0, py = o.py || 0;
  save();
  xf(ox, oy, k, k, 0);
  if (o.facingRight) { xf(100, 0, -1, 1, 0); px = -px; }
  if (o.spin) { xf(52, 60, 1, 1, o.spin); xf(-52, -60, 1, 1, 0); }
  var bob = o.walking ? -Math.abs(Math.sin(o.walkT * 10)) * 2 : 0;
  // 꼬리: 몸 뒤에서 크게 말려 올라와 살랑살랑 (머리에 안 가리게 옆쪽)
  if (o.climb) bigTail(80, 88, o.swayT, o.walking, false, FUR, FUR_S); else bigTail(12, 90, o.swayT, o.walking, true, FUR, FUR_S);
  if (o.wx === 'rain' || o.wx === 'storm') wxUmbrella(o.swayT, o.wx === 'storm');
  var cl = 0;
  if (o.climb) {
    xf(50, 60, 1, 1, o.wallRight ? 7 : -7); xf(-50, -60, 1, 1, 0);
    cl = o.walking ? Math.sin(o.walkT * 8) : 0;
    save(); xf(50, 97, 0.816, 0.816, 0); xf(-50, -97, 1, 1, 0);
    climbBody(cl, o.walking, o.swayT, FUR, FUR_S, PINK, PINK_D, DINK);
    restore();
  } else {
    oval(26, 92, 48, 7, col(0, 0, 0, 0.2));
    save(); xf(55, 97, 0.68, 0.68, 0); xf(-55, -97, 1, 1, 0);
      var step = o.walking ? Math.sin(o.walkT * 10) * 4 : 0;
    oval(70 + step, 78 + bob, 15, 15, FUR_S); oval(70.5 + step, 78 + bob, 14, 13.5, FUR);
    var sq = o.stretch ? 1.05 : 1;
    oval(56, 52 + bob, 34, 34, BACK);
    puff(PINK_D, 52, 66 + bob, 25 * sq, 14, 2.6, 0.1);
    puff(PINK, 51, 65 + bob, 23.5 * sq, 14, 2.4, 0.35);
    outfitDetail(51, 65 + bob, 23.5 * sq);
    [[26, -step], [44, step]].forEach(function (L) {
      var lx = L[0], ly = 76 + bob + L[1] * 0.6;
      oval(lx - 0.5, ly - 0.5, 15, 21, FUR_S); oval(lx, ly, 14, 20, FUR); oval(lx - 1, ly - 4, 16, 8, PINK_D);
      oval(lx + 3, ly + 17.5, 2, 2, DINK); oval(lx + 6.5, ly + 18.2, 2, 2, DINK); oval(lx + 10, ly + 17.5, 2, 2, DINK);
    });
    if (dogOutfit === 'safety') { boot(80 + step, 94 + bob, 30, 22); boot(30, 99 + bob - step * 0.6, 36, 27); boot(55, 99 + bob + step * 0.6, 36, 27); }
    restore();
  }
  save();
  xf(50, 31 + bob, 1.6, 1.6, 0); xf(-35.5, -35.5 - bob, 1, 1, 0);
  var hy = bob + (o.sleeping ? 4 : 0);
  dogEars(hy, o.swayT, o.sleeping, FUR, FUR_S);   // 머리 뒤에 귀 (한쪽은 쫑긋, 한쪽은 반만 접힘)
  puff(FUR_S, 36, 36 + hy, 25, 16, 3.2, 0.2); puff(FUR, 35.5, 35.5 + hy, 24, 16, 3, 0.45);
  var es = Math.sin(o.swayT * 3) * 4;
  oval(26, 14 + hy, 16, 8, col(255, 255, 255, 0.47));
  // ---- 얼굴 표정 ----
  var mood = o.mood || 'smile';
  if (o.sleeping) mood = 'sleep'; else if (o.tongue) mood = 'tongue';
  else if (o.wink) mood = 'wink'; else if (o.blink && mood !== 'happy' && mood !== 'love' && mood !== 'squint') mood = mood === 'pant' ? 'pantblink' : 'blink';
  var sw = Math.sin(o.swayT * 15), BROW = col(185, 150, 125), HEART = col(255, 80, 120), TB = col(255, 110, 130), MIN = col(120, 40, 50);
  [26, 46].forEach(function (ex) {
    var left = ex < 36, d = left ? -1 : 1, ey = 36.5 + hy;
    if (mood === 'sad') strokeLine([[ex + 4 * d, ey - 8.5], [ex - 3 * d, ey - 11.5]], 2, BROW);
    else if (mood === 'surprise') strokeCurve([ex - 4, ey - 12], [ex - 2, ey - 14.5], [ex + 2, ey - 14.5], [ex + 4, ey - 12], 2, BROW);
    else if (mood === 'squint') strokeLine([[ex + 4 * d, ey - 11], [ex - 3 * d, ey - 8.5]], 2, BROW);
    else strokeCurve([ex - 3.5, ey - 9.5], [ex - 1.5, ey - 11.5], [ex + 1.5, ey - 11.5], [ex + 3.5, ey - 9.5], 2, BROW);
    oval(ex - 3, 40 + hy, 6, 5, col(200, 150, 110, 0.27));
    var m = mood;
    if (m === 'wink' && !left) m = 'smile';
    if (m === 'sleep' || m === 'blink' || m === 'pantblink') strokeCurve([ex - 4.5, ey - 1.5], [ex - 2, ey + 2], [ex + 2, ey + 2], [ex + 4.5, ey - 1.5], 2.4, DINK);
    else if (m === 'happy' || m === 'wink') strokeCurve([ex - 4.5, ey + 1.5], [ex - 2.5, ey - 4], [ex + 2.5, ey - 4], [ex + 4.5, ey + 1.5], 2.4, DINK);
    else if (m === 'squint') strokeLine([[ex - 4 * d, ey - 3.5], [ex + 3 * d, ey], [ex - 4 * d, ey + 3.5]], 2.4, DINK);
    else if (m === 'love') {
      var s = 1 + 0.08 * sw, hp = $.NSBezierPath.bezierPath;
      hp.moveToPoint(pt(ex, ey + 5 * s));
      hp.curveToPointControlPoint1ControlPoint2(pt(ex, ey - 2.5 * s), pt(ex - 7 * s, ey), pt(ex - 6 * s, ey - 6 * s));
      hp.curveToPointControlPoint1ControlPoint2(pt(ex, ey + 5 * s), pt(ex + 6 * s, ey - 6 * s), pt(ex + 7 * s, ey));
      hp.closePath; HEART.setFill; hp.fill;
      oval(ex - 3.5, ey - 3.5, 2.4, 2.4, WHITE);
    } else if (m === 'surprise') {
      oval(ex - 6.5, ey - 7, 13, 13.5, DINK); oval(ex - 4, ey - 5.2, 4.4, 4.4, WHITE); oval(ex + 1.5, ey + 1.5, 2, 2, WHITE);
    } else {
      var sh = m === 'sad' ? 0.9 : 1;
      oval(ex - 5.5 * sh + px * 0.4, ey - 5.5 + py * 0.4, 11 * sh, 11.5 * sh, DINK);
      oval(ex - 3.2 + px * 0.4, ey - 4 + py * 0.4, 3.6, 3.6, WHITE);
      if (m === 'sad') oval(ex + 2.5 * d - 1.3, ey + 5.5 + (o.swayT * 6 % 4), 2.6, 3.4, col(120, 190, 255, 0.75));
    }
  });
  var n = $.NSBezierPath.bezierPath;
  n.moveToPoint(pt(31, 45 + hy));
  n.curveToPointControlPoint1ControlPoint2(pt(41, 45 + hy), pt(31, 41 + hy), pt(41, 41 + hy));
  n.curveToPointControlPoint1ControlPoint2(pt(31, 45 + hy), pt(41, 49 + hy), pt(31, 49 + hy));
  n.closePath; DINK.setFill; n.fill;
  oval(33, 42.5 + hy, 3, 1.8, WHITE);
  var ba = mood === 'love' || mood === 'happy' ? 0.59 : mood === 'sad' ? 0.16 : 0.35;
  var bl = col(255, 120, 140, ba); oval(15, 44 + hy, 8, 4.5, bl); oval(50, 44 + hy, 8, 4.5, bl);
  if (mood === 'tongue') { oval(32.5, 51 + hy, 7, 9, TB); strokeCurve([30, 50 + hy], [33, 53 + hy], [39, 53 + hy], [42, 50 + hy], 2.4, DINK); }
  else if (o.talking) { var oh = 2.5 + Math.abs(sw) * 4; oval(33, 50 + hy, 6.5, oh, MIN); oval(34, 50 + hy + oh * 0.55, 4.5, oh * 0.4, TB); }
  else if (mood === 'surprise') oval(33.5, 50 + hy, 5.5, 6.5, MIN);
  else if (mood === 'sad') strokeCurve([31.5, 54 + hy], [33.5, 50.5 + hy], [38.5, 50.5 + hy], [40.5, 54 + hy], 2.4, DINK);
  else if (mood === 'happy' || mood === 'love' || mood === 'pant' || mood === 'pantblink') {
    var mp = $.NSBezierPath.bezierPath;
    mp.moveToPoint(pt(30, 50 + hy)); mp.lineToPoint(pt(42, 50 + hy));
    mp.curveToPointControlPoint1ControlPoint2(pt(30, 50 + hy), pt(41, 58 + hy), pt(31, 58 + hy));
    mp.closePath; MIN.setFill; mp.fill;
    var tl = mood.indexOf('pant') === 0 ? 5 + Math.abs(sw) * 2 : 0;
    oval(32.5, 52.5 + hy, 7, 5 + tl, TB);
    strokeLine([[30, 50 + hy], [42, 50 + hy]], 2.4, DINK);
  } else {
    strokeCurve([30.5, 50.5 + hy], [32.5, 53 + hy], [35, 53 + hy], [36, 50.5 + hy], 2.4, DINK);
    strokeCurve([36, 50.5 + hy], [37, 53 + hy], [39.5, 53 + hy], [41.5, 50.5 + hy], 2.4, DINK);
  }
  if (dogOutfit === 'safety') hardHat(35.5, 12 + hy);
  else if (o.wx === 'snow' || o.wx === 'cold') wxBeanie(35.5, 13 + hy);
  if (o.wx === 'hot') wxSunglasses(36, 36.5 + hy);
  restore();
  if (o.wx === 'snow' || o.wx === 'cold') wxScarf(o.swayT);
  wxFx(o.wx || '', o.swayT);
  if (!o.climb && o.dig >= 0) workScene(o.act || 'dig', o.dig, o.digN || 0, PINK_D, FUR, FUR_S);
  else if (!o.climb && dogOutfit === 'safety') {
    // 삽날을 땅에 꽂고 손잡이에 손을 얹어 기대 서기
    var sw2 = Math.sin(o.swayT * 1.6) * 1.2;
    oval(79, 103, 18, 4, col(0, 0, 0, 0.24)); shovel(95 + sw2, 40, 88, 108, false); holdAt(66, 78, 95 + sw2, 40, 88, 108, 0.12, FUR, FUR_S, PINK_D);
  }
  if (o.climb) climbPaws(cl, o.walking, o.swayT, o.wallRight, FUR, FUR_S, PINK_D, DINK);
  restore();
}
// ---------- 옷: safety(안전모·형광조끼) / pink(분홍 털옷) / hood(파란 후드티) ----------
var dogOutfit = 'safety';
function curOutfit() {
  var o = cfg.outfit || 'safety';
  if (o !== 'daily') return o;
  var all = ['safety', 'pink', 'hood'], d = new Date(), doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  return all[doy % 3];
}
function outfitDetail(cx, cy, r) {
  if (dogOutfit === 'safety') {
    save(); $.NSBezierPath.bezierPathWithOvalInRect(rc(cx - r, cy - r, r * 2, r * 2)).addClip;
    var band = col(225, 228, 232); band.setFill;
    $.NSBezierPath.fillRect(rc(cx - r, cy - r * 0.15, r * 2, r * 0.22)); $.NSBezierPath.fillRect(rc(cx - r, cy + r * 0.35, r * 2, r * 0.22));
    WHITE.setFill; $.NSBezierPath.fillRect(rc(cx - r, cy - r * 0.12, r * 2, r * 0.05)); $.NSBezierPath.fillRect(rc(cx - r, cy + r * 0.38, r * 2, r * 0.05));
    strokeLine([[cx, cy - r], [cx, cy + r]], 1.2, col(120, 140, 30, 0.6));
    restore();
  } else if (dogOutfit === 'hood') {
    strokeLine([[cx - 4, cy - r * 0.75], [cx - 5, cy - r * 0.2]], 1.6, WHITE); strokeLine([[cx + 4, cy - r * 0.75], [cx + 5, cy - r * 0.2]], 1.6, WHITE);
    oval(cx - 6.5, cy - r * 0.25, 3, 3, WHITE); oval(cx + 3.5, cy - r * 0.25, 3, 3, WHITE);
    col(110, 160, 225).setFill; $.NSBezierPath.fillRect(rc(cx - r * 0.55, cy + r * 0.25, r * 1.1, r * 0.42));
    col(70, 120, 190).setStroke; $.NSBezierPath.strokeRect(rc(cx - r * 0.55, cy + r * 0.25, r * 1.1, r * 0.42));
  } else {
    var dot = col(255, 255, 255, 0.35);
    for (var i = 0; i < 7; i++) oval(cx - r * 0.7 + (i * 37) % (r * 1.36), cy - r * 0.55 + (i * 23) % r, 4, 3, dot);
  }
}
// 안전화: 검정 가죽 + 노란 앞코 + 주황 발목띠 + 갈색 밑창
function boot(cx, by, w, h) {
  oval(cx - w / 2 - 1, by - h * 0.3, w + 2, h * 0.36, col(150, 100, 50));
  var up = col(42, 40, 44); oval(cx - w / 2, by - h * 0.62, w, h * 0.5, up); up.setFill; $.NSBezierPath.fillRect(rc(cx - w * 0.18, by - h, w * 0.5, h * 0.7));
  oval(cx - w / 2 + 0.5, by - h * 0.56, w * 0.38, h * 0.36, col(255, 200, 40));
  col(240, 140, 40).setFill; $.NSBezierPath.fillRect(rc(cx - w * 0.2, by - h - 1, w * 0.54, h * 0.18));
  var lw = Math.max(1, w * 0.06);
  strokeLine([[cx - w * 0.08, by - h * 0.72], [cx + w * 0.22, by - h * 0.72]], lw, WHITE); strokeLine([[cx - w * 0.08, by - h * 0.52], [cx + w * 0.22, by - h * 0.52]], lw, WHITE);
  oval(cx + w * 0.12, by - h * 0.55, w * 0.22, h * 0.12, col(255, 255, 255, 0.35));
}
// 빠루(배척): 빨간 쇠막대, 위는 갈고리, 아래는 납작한 끝
function crowbar(x0, y0, x1, y1, side) {
  var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy); dx /= L; dy /= L;
  var nx = -dy * side, ny = dx * side;
  var h0 = [x1, y1], h1 = [x1 + dx * 9, y1 + dy * 9], h2 = [x1 + dx * 9 + nx * 13, y1 + dy * 9 + ny * 13], h3 = [x1 + nx * 15 - dx, y1 + ny * 15 - dy];
  var ch = [x0 - dx * 6 - nx * 4, y0 - dy * 6 - ny * 4];
  [[7.5, col(40, 30, 32)], [4.8, col(215, 40, 40)]].forEach(function (p) {
    strokeLine([[x0, y0], [x1, y1]], p[0], p[1]); strokeCurve(h0, h1, h2, h3, p[0], p[1]); strokeLine([[x0, y0], ch], p[0], p[1]);
  });
  strokeLine([[x0 + nx * 1.2 + dx * 6, y0 + ny * 1.2 + dy * 6], [x1 + nx * 1.2 - dx * 4, y1 + ny * 1.2 - dy * 4]], 1.3, col(255, 170, 170, 0.63));
  var st = col(200, 205, 210);
  strokeLine([h3, [h3[0] - dx * 4 + nx * 1.5, h3[1] - dy * 4 + ny * 1.5]], 2.2, st); strokeLine([ch, [ch[0] - dx * 3, ch[1] - dy * 3]], 2.2, st);
}
// 삽: 나무 자루 + D손잡이 + 은색 삽날
function shovel(tx, ty, bx, by, dirt) {
  var dx = bx - tx, dy = by - ty, L = Math.sqrt(dx * dx + dy * dy); dx /= L; dy /= L;
  var nx = -dy, ny = dx, sx = bx - dx * 30, sy = by - dy * 30;
  var c1 = [tx - nx * 6, ty - ny * 6], c2 = [tx + nx * 6, ty + ny * 6];
  strokeLine([[tx, ty], c1, [c1[0] - dx * 9, c1[1] - dy * 9], [c2[0] - dx * 9, c2[1] - dy * 9], c2, [tx, ty]], 3.2, col(40, 34, 30));
  strokeLine([[tx, ty], [sx, sy]], 7.5, col(90, 60, 30)); strokeLine([[tx, ty], [sx, sy]], 5, col(205, 150, 85));
  strokeLine([[tx + nx, ty + ny], [sx + nx - dx * 3, sy + ny - dy * 3]], 1.2, col(255, 225, 180, 0.59));
  var p = $.NSBezierPath.bezierPath;
  p.moveToPoint(pt(sx + nx * 5, sy + ny * 5)); p.lineToPoint(pt(sx + nx * 13 + dx * 4, sy + ny * 13 + dy * 4));
  p.curveToPointControlPoint1ControlPoint2(pt(bx, by), pt(sx + nx * 13 + dx * 20, sy + ny * 13 + dy * 20), pt(bx + nx * 4 - dx * 3, by + ny * 4 - dy * 3));
  p.curveToPointControlPoint1ControlPoint2(pt(sx - nx * 13 + dx * 4, sy - ny * 13 + dy * 4), pt(bx - nx * 4 - dx * 3, by - ny * 4 - dy * 3), pt(sx - nx * 13 + dx * 20, sy - ny * 13 + dy * 20));
  p.lineToPoint(pt(sx - nx * 5, sy - ny * 5)); p.closePath;
  col(178, 184, 192).setFill; p.fill; p.setLineWidth(1.6); col(70, 75, 85).setStroke; p.stroke;
  oval(sx - 5, sy - 5, 10, 10, col(90, 95, 105));
  strokeLine([[sx + nx * 7 + dx * 8, sy + ny * 7 + dy * 8], [sx + nx * 4 + dx * 22, sy + ny * 4 + dy * 22]], 1.5, col(255, 255, 255, 0.75));
  if (dirt) { var cx = sx + dx * 15, cy = sy + dy * 15; oval(cx - 8 - ny * 3, cy - 6 + nx * 3, 16, 10, col(140, 95, 55)); oval(cx - 4 - ny * 5, cy - 7 + nx * 5, 8, 6, col(110, 72, 40)); }
}
function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }
// 삽질: 푹 찌르기 → 흙 퍼 올리기 → 휙 던지기
// ---------- 건설현장 작업 모션 ----------
function workScene(act, p, n, PINK_D, FUR, FUR_S) {
  var A = function (shx, shy, fx, fy, ang) { armFist(shx, shy, fx, fy, ang, FUR, FUR_S, PINK_D); };
  if (act === 'hammer') hammerScene(p, n, A);
  else if (act === 'survey') surveyScene(p, n, A, FUR, FUR_S);
  else if (act === 'inspect') inspectScene(p, n, A);
  else if (act === 'barrow') barrowScene(p, n, A);
  else if (act === 'radio') radioScene(p, n, A);
  else if (act === 'tbm') tbmScene(p, n, A);
  else digScene(p, n, PINK_D, FUR, FUR_S);
}
function frect(x, y, w, h, c) { c.setFill; $.NSBezierPath.fillRect(rc(x, y, w, h)); }
function srect(x, y, w, h, lw, c) { var b = $.NSBezierPath.bezierPathWithRect(rc(x, y, w, h)); b.setLineWidth(lw); c.setStroke; b.stroke; }
function wtext(str, x, y, size, c) { $(str).drawAtPointWithAttributes(pt(x, y), attrs($.NSFont.boldSystemFontOfSize(size), c)); }
function armFist(shx, shy, fx, fy, ang, FUR, FUR_S, PINK_D) {
  strokeLine([[shx, shy], [fx, fy]], 9.5, FUR_S); strokeLine([[shx, shy], [fx, fy]], 7.5, FUR);
  var sl = $.NSBezierPath.bezierPath; sl.moveToPoint(pt(shx, shy)); sl.lineToPoint(pt(shx + (fx - shx) * 0.28, shy + (fy - shy) * 0.28)); sl.setLineWidth(8.5); sl.setLineCapStyle(1); PINK_D.setStroke; sl.stroke;
  save(); xf(fx, fy, 1, 1, ang);
  oval(-6.5, -7.5, 13, 15, FUR_S); oval(-5.5, -6.5, 11, 13, FUR);
  for (var i = -1; i <= 1; i++) strokeLine([[i * 3.2, -6], [i * 3.2, -2]], 1.1, FUR_S);
  restore();
}
// 망치질: 말뚝을 쾅쾅
function hammerScene(p, n, A) {
  var sink = Math.min(n + (p > 0.62 ? 1 : 0), 4) * 2.5;
  epie(101, 106, 13, 5, 180, 180, col(140, 95, 55));
  frect(97, 84 + sink, 8, 22 - sink, col(200, 150, 90)); srect(97, 84 + sink, 8, 22 - sink, 1.2, col(100, 65, 35)); frect(97, 84 + sink, 8, 3, col(160, 110, 60));
  var th = p < 0.5 ? lerp(35, -110, ease(p / 0.5)) : p < 0.62 ? lerp(-110, 35, (p - 0.5) / 0.12) : 35;
  var raise = (35 - th) / 145, fx = 78 - raise * 4, fy = 66 - raise * 12, r = th * Math.PI / 180, dx = Math.cos(r), dy = Math.sin(r);
  strokeLine([[fx - dx * 6, fy - dy * 6], [fx + dx * 24, fy + dy * 24]], 6.5, col(90, 60, 30)); strokeLine([[fx - dx * 6, fy - dy * 6], [fx + dx * 24, fy + dy * 24]], 4.2, col(205, 150, 85));
  save(); xf(fx + dx * 27, fy + dy * 27, 1, 1, th);
  frect(-4.5, -9, 9, 18, col(120, 125, 135)); frect(-4.5, 6, 9, 4, col(80, 85, 95)); frect(-3, -8, 2, 12, col(255, 255, 255, 0.78));
  restore();
  A(66, 78, fx, fy, th - 90);
  if (p > 0.6 && p < 0.82) {
    var a = 1 - (p - 0.6) / 0.22;
    for (var i = 0; i < 6; i++) { var qq = i * Math.PI / 3 + 0.3; strokeLine([[101 + Math.cos(qq) * 6, 83 + sink + Math.sin(qq) * 6], [101 + Math.cos(qq) * 13, 83 + sink + Math.sin(qq) * 13]], 2.2, col(255, 210, 50, a)); }
    wtext('쾅!', 104, 60, 12, col(240, 90, 30, a));
  }
}
// 측량: 삼각대 레벨기 + 표척
function surveyScene(p, n, A, FUR, FUR_S) {
  for (var i = 0; i < 9; i++) frect(-6, 28 + i * 8, 6, 8, i % 2 === 0 ? col(220, 50, 50) : WHITE);
  srect(-6, 28, 6, 72, 1, col(120, 40, 40));
  [[80, 106], [93, 107], [107, 105]].forEach(function (e) { strokeLine([[93, 58], e], 4, col(120, 90, 20)); strokeLine([[93, 58], e], 2.4, col(235, 185, 45)); });
  frect(85, 55, 16, 4, col(60, 60, 66));
  frect(82, 42, 24, 13, col(250, 200, 40)); srect(82, 42, 24, 13, 1.3, col(150, 110, 10));
  frect(72, 44, 11, 9, col(70, 72, 80)); frect(106, 45, 5, 7, col(70, 72, 80));
  oval(70, 45, 4, 7, col(140, 200, 255)); oval(91, 54, 6, 5, col(40, 40, 46));
  if (p < 0.55) A(66, 78, 94 + Math.sin(p * 40) * 1.2, 60, 10);
  else { A(66, 78, 82, 36, -20); oval(79, 24, 6, 10, FUR); var e = $.NSBezierPath.bezierPathWithOvalInRect(rc(79, 24, 6, 10)); e.setLineWidth(1.2); FUR_S.setStroke; e.stroke; wtext('수평 OK', 88, 24, 10, col(40, 150, 70)); }
}
// 안전점검: 체크리스트 → OK 도장
function inspectScene(p, n, A) {
  save(); xf(92, 70, 1.3, 1.3, -8);
  frect(-15, -20, 30, 40, col(170, 120, 70)); frect(-12, -15, 24, 32, WHITE); frect(-6, -22, 12, 6, col(180, 185, 195));
  wtext('안전점검', -10, -14, 6, col(60, 60, 60));
  for (var i = 0; i < 3; i++) {
    var yy = -6 + i * 8;
    srect(-10, yy, 4, 4, 1, col(90, 90, 100)); strokeLine([[-4, yy + 2], [9, yy + 2]], 1, col(170, 170, 180));
    if (p > 0.15 + 0.22 * i) strokeLine([[-10, yy + 1.5], [-8.5, yy + 4], [-5, yy - 2]], 1.8, col(30, 170, 80));
  }
  if (p > 0.82) { var c = $.NSBezierPath.bezierPathWithOvalInRect(rc(-1, 4, 12, 12)); c.setLineWidth(1.8); col(220, 40, 40, 0.86).setStroke; c.stroke; wtext('OK', -0.5, 6, 8, col(220, 40, 40, 0.86)); }
  restore();
  A(66, 80, 84, 90, 80);
  var cur = Math.min(2, Math.floor((p - 0.05) / 0.22)), px = 86 + Math.sin(p * 50) * 1.5, py = 68 + Math.max(0, cur) * 8;
  A(44, 80, px - 4, py + 4, -30);
  strokeLine([[px - 4, py + 4], [px + 1, py - 3]], 2.2, col(40, 90, 200));
}
// TBM(작업 전 안전회의): 이젤 보드를 지시봉으로 짚고, 마지막엔 두 주먹 들고 구호
function tbmScene(p, n, A) {
  strokeLine([[92, 76], [87, 104]], 2.4, col(150, 105, 60)); strokeLine([[114, 76], [119, 104]], 2.4, col(150, 105, 60)); strokeLine([[103, 76], [103, 106]], 2.4, col(150, 105, 60));
  frect(82, 30, 42, 48, col(120, 125, 135)); frect(84.5, 32.5, 37, 43, WHITE);
  wtext('TBM', 92, 33, 8.3, col(20, 140, 70));
  var rows = ['작업', '위험', '대책'];
  for (var i = 0; i < 3; i++) {
    var yy = 47 + i * 9;
    wtext(rows[i], 86, yy - 1.5, 4.8, col(60, 60, 60));
    strokeLine([[99, yy + 3], [118, yy + 3]], 1, col(180, 180, 190));
    if (p > 0.22 + 0.22 * i) strokeLine([[110, yy + 1], [112, yy + 4], [117, yy - 2]], 1.6, col(220, 60, 40));
  }
  if (p < 0.75) {
    var cur = Math.max(0, Math.min(2, Math.floor((p - 0.05) / 0.22))), wob = Math.sin(p * 40) * 1.2, tx = 101 + wob, ty = 49 + cur * 9;
    A(66, 80, 75, 72, -40);
    strokeLine([[77, 70], [tx, ty]], 1.8, col(60, 60, 66));
    oval(tx - 1.6, ty - 1.6, 3.2, 3.2, col(230, 60, 40));
    A(44, 80, 46, 92, 90);
  } else {
    var up = Math.abs(Math.sin((p - 0.75) / 0.25 * Math.PI * 3)) * 4;
    A(44, 80, 26, 60 - up, -110);
    A(66, 80, 76, 60 - up, -70);
    wtext(p < 0.84 ? '좋아!' : p < 0.92 ? '좋아!!' : '좋아!!!', 86, 19 - up, 7.3, col(230, 60, 40));
  }
}
// 손수레
function barrowScene(p, n, A) {
  var bob = Math.sin(p * Math.PI * 4) * 1.2;
  for (var i = 0; i < 3; i++) { var t = (p * 3 + i / 3) % 1; oval(112 + t * 8, 100 - t * 6, 4 + t * 4, 4 + t * 4, col(160, 130, 100, 0.27)); }
  strokeLine([[84, 90 + bob], [82, 104]], 2.4, col(50, 50, 55));
  poly([[72, 70 + bob], [112, 70 + bob], [106, 90 + bob], [80, 90 + bob]], col(70, 150, 90));
  strokeLine([[72, 70 + bob], [112, 70 + bob], [106, 90 + bob], [80, 90 + bob], [72, 70 + bob]], 1.6, col(30, 90, 50));
  epie(92, 70 + bob, 18, 10, 180, 180, col(140, 95, 55));
  oval(99, 91, 14, 14, col(45, 45, 50)); oval(104, 96, 4, 4, col(180, 185, 195));
  for (var j = 0; j < 3; j++) { var a = p * Math.PI * 4 + j * Math.PI / 3; strokeLine([[106 - Math.cos(a) * 5, 98 - Math.sin(a) * 5], [106 + Math.cos(a) * 5, 98 + Math.sin(a) * 5]], 1, col(180, 185, 195)); }
  strokeLine([[74, 76 + bob], [62, 86 + bob]], 3, col(60, 60, 66));
  A(46, 80, 62, 86 + bob, 60); A(66, 80, 68, 82 + bob, 60);
}
// 무전
function radioScene(p, n, A) {
  save(); xf(84, 46, 1, 1, -12);
  strokeLine([[4, -12], [4, -24]], 2.4, col(40, 40, 44));
  frect(-6, -12, 13, 24, col(45, 48, 55)); frect(-4, -9, 9, 5, col(140, 220, 160));
  for (var i = 0; i < 3; i++) strokeLine([[-4, i * 3], [5, i * 3]], 1, col(110, 115, 125));
  oval(2, -14, 3, 3, p % 0.25 < 0.12 ? col(255, 60, 60) : col(120, 30, 30));
  restore();
  for (var k = 0; k < 3; k++) {
    var t = (p * 2 + k / 3) % 1, r = 4 + t * 14, b = $.NSBezierPath.bezierPath;
    b.appendBezierPathWithArcWithCenterRadiusStartAngleEndAngleClockwise(pt(89, 23), r, -70, -10, false);
    b.setLineWidth(1.6); col(90, 160, 255, 0.86 * (1 - t)).setStroke; b.stroke;
  }
  A(66, 78, 82, 56, -20);
  wtext(p < 0.5 ? '치익-' : '오버!', 96, 30, 8.7, col(60, 120, 220, 0.9));
}
function digScene(p, n, PINK_D, FUR, FUR_S) {
  var tx, ty, bx, by, dirt = false, t;
  if (p < 0.35) { t = ease(p / 0.35); tx = lerp(94, 86, t); ty = lerp(10, 28, t); bx = lerp(64, 57, t); by = lerp(86, 108, t); }
  else if (p < 0.65) { t = ease((p - 0.35) / 0.3); tx = lerp(86, 98, t); ty = lerp(28, 18, t); bx = lerp(57, 32, t); by = lerp(108, 84, t); dirt = true; }
  else { t = ease((p - 0.65) / 0.35); tx = lerp(98, 94, t); ty = lerp(18, 10, t); bx = lerp(32, 64, t); by = lerp(84, 86, t); dirt = t < 0.25; }
  oval(47, 101, 22, 6, col(90, 60, 35));
  var pile = Math.min(4, n + (p > 0.8 ? 1 : 0));
  if (pile > 0) { var w = 12 + pile * 6, h = 5 + pile * 3; epie(18, 101, w / 2, h, 180, 180, col(140, 95, 55)); oval(16 - w / 4, 101 - h * 0.8, w / 3, h * 0.5, col(165, 118, 72)); }
  if (p > 0.68 && p < 0.98) {
    var tt = (p - 0.68) / 0.3;
    for (var i = 0; i < 6; i++) { var fx = 34 + (-38 - i * 5) * tt, fy = 80 + (-30 + i * 4) * tt + 70 * tt * tt, r = 2.5 + i % 3; oval(fx - r, fy - r, r * 2, r * 2, col(130, 88, 50)); }
  }
  shovel(tx, ty, bx, by, dirt);
  holdAt(66, 80, tx, ty, bx, by, 0.55, FUR, FUR_S, PINK_D); holdAt(46, 80, tx, ty, bx, by, 0.8, FUR, FUR_S, PINK_D);
  if (n >= 1) oval(14, 20 + (p * 20 % 10), 4, 6, col(120, 190, 255, 0.75));
}
// 팔 + 자루를 감싸 쥔 손 (자루의 t 지점)
function holdAt(shx, shy, tx, ty, bx, by, t, FUR, FUR_S, PINK_D) {
  var dx = bx - tx, dy = by - ty, L = Math.sqrt(dx * dx + dy * dy); dx /= L; dy /= L;
  var sx = bx - dx * 30, sy = by - dy * 30, hx = tx + (sx - tx) * t, hy2 = ty + (sy - ty) * t;
  strokeLine([[shx, shy], [hx, hy2]], 9.5, FUR_S); strokeLine([[shx, shy], [hx, hy2]], 7.5, FUR);
  var sl = $.NSBezierPath.bezierPath; sl.moveToPoint(pt(shx, shy)); sl.lineToPoint(pt(shx + (hx - shx) * 0.28, shy + (hy2 - shy) * 0.28)); sl.setLineWidth(8.5); sl.setLineCapStyle(1); PINK_D.setStroke; sl.stroke;
  save(); xf(hx, hy2, 1, 1, Math.atan2(dy, dx) * 180 / Math.PI);
  oval(-6.5, -7.5, 13, 15, FUR_S); oval(-5.5, -6.5, 11, 13, FUR);
  for (var i = -1; i <= 1; i++) strokeLine([[i * 3.2, -6], [i * 3.2, -2]], 1.1, FUR_S);
  restore();
}
function gripPaw(cx, cy, PINK_D) {
  var ol = col(190, 178, 168);
  oval(cx - 8, cy - 7, 16, 14, ol); oval(cx - 7, cy - 6, 14, 12, col(252, 250, 246));
  strokeLine([[cx - 2.5, cy - 5], [cx - 2.5, cy - 1]], 1, ol); strokeLine([[cx + 1.5, cy - 5], [cx + 1.5, cy - 1]], 1, ol);
  oval(cx - 7, cy + 4, 14, 6, PINK_D);
}
function hardHat(cx, top) {
  epie(cx, top + 11, 23, 18, 180, 180, col(230, 175, 20));
  epie(cx, top + 11, 21.5, 16.5, 180, 180, col(255, 205, 40));
  oval(cx - 27, top + 8, 54, 7, col(240, 185, 25));
  col(235, 180, 25).setFill; $.NSBezierPath.fillRect(rc(cx - 3, top - 5, 6, 14));
  oval(cx - 15, top - 1, 8, 4, col(255, 255, 255, 0.5));
  oval(cx + 7, top + 1, 7, 6, col(40, 150, 70));
  WHITE.setFill; $.NSBezierPath.fillRect(rc(cx + 9.8, top + 1.8, 1.4, 4.4)); $.NSBezierPath.fillRect(rc(cx + 8.3, top + 3.3, 4.4, 1.4));
}
// ---------- 날씨 꾸미기 ----------
function epie(cx, cy, rx, ry, a0, sweep, c) {
  var p = $.NSBezierPath.bezierPath; p.moveToPoint(pt(cx, cy));
  for (var i = 0; i <= 12; i++) { var a = (a0 + sweep * i / 12) * Math.PI / 180; p.lineToPoint(pt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry)); }
  p.closePath; c.setFill; p.fill;
}
function poly(pts, c) { var p = $.NSBezierPath.bezierPath; p.moveToPoint(pt(pts[0][0], pts[0][1])); for (var i = 1; i < pts.length; i++) p.lineToPoint(pt(pts[i][0], pts[i][1])); p.closePath; c.setFill; p.fill; }
function wxBeanie(cx, top) {
  epie(cx, top + 11, 21, 15, 180, 180, col(220, 60, 70));
  col(245, 240, 235).setFill; $.NSBezierPath.fillRect(rc(cx - 22, top + 9, 44, 6));
  oval(cx - 5, top - 9, 10, 10, WHITE);
  for (var i = -2; i <= 2; i++) strokeLine([[cx + i * 7, top + 1], [cx + i * 7, top + 8]], 1.2, col(190, 45, 55));
}
function wxSunglasses(cx, ey) {
  var k = col(25, 25, 35, 0.92);
  oval(cx - 18, ey - 6, 15, 12, k); oval(cx + 3, ey - 6, 15, 12, k);
  strokeLine([[cx - 3, ey - 2], [cx + 3, ey - 2]], 2, col(25, 25, 35)); strokeLine([[cx - 18, ey - 2], [cx - 24, ey - 4]], 2, col(25, 25, 35)); strokeLine([[cx + 18, ey - 2], [cx + 24, ey - 4]], 2, col(25, 25, 35));
  var w = col(255, 255, 255, 0.6); oval(cx - 15, ey - 4, 4, 3, w); oval(cx + 6, ey - 4, 4, 3, w);
}
function wxScarf(swayT) {
  var r = col(220, 60, 70);
  oval(33, 66, 34, 9, r);
  save(); xf(60, 71, 1, 1, 10 + Math.sin(swayT * 4) * 8); r.setFill; $.NSBezierPath.fillRect(rc(-3, 0, 7, 15)); restore();
  strokeLine([[38, 70], [62, 70]], 1.5, col(245, 245, 245));
}
function wxUmbrella(swayT, storm) {
  var tilt = Math.sin(swayT * 1.6) * 4 + (storm ? Math.sin(swayT * 7) * 5 : 0);
  save(); xf(50, 70, 1, 1, tilt); xf(-50, -70, 1, 1, 0);
  strokeLine([[50, -18], [50, 70]], 2.2, col(90, 70, 60));
  var cs = [col(255, 120, 150), col(255, 210, 90), col(120, 190, 255)];
  for (var i = 0; i < 6; i++) epie(50, -16, 54, 26, 180 + i * 30, 30, cs[i % 3]);
  epie(36, -26, 30, 10, 200, 60, col(255, 255, 255, 0.27));
  oval(48, -24, 4, 5, col(90, 70, 60));
  restore();
}
function wxFx(wx, swayT) {
  var i, x0, y0;
  if (wx === 'rain' || wx === 'storm') {
    for (i = 0; i < 14; i++) {
      x0 = (i * 37 % 130) - 15; y0 = ((swayT * 90 + i * 53) % 130) - 30;
      if (x0 > -4 && x0 < 104 && y0 < 2) continue;
      strokeLine([[x0, y0], [x0 - 2, y0 + 7]], 1.6, col(120, 170, 240, 0.67));
    }
  }
  if (wx === 'storm' && Math.sin(swayT * 2.3) > 0.93) poly([[4, -40], [14, -40], [8, -26], [16, -26], [0, -4], [5, -20], [-2, -20]], col(255, 230, 60));
  if (wx === 'snow') {
    for (i = 0; i < 16; i++) {
      x0 = (i * 29 % 130) - 15 + Math.sin(swayT * 1.5 + i) * 5; y0 = ((swayT * 22 + i * 41) % 130) - 30; var r = 2 + i % 3;
      oval(x0 - r / 2 - 0.5, y0 - r / 2 - 0.5, r + 1, r + 1, col(150, 170, 200, 0.35)); oval(x0 - r / 2, y0 - r / 2, r, r, col(255, 255, 255, 0.92));
    }
  }
  if (wx === 'hot' || wx === 'clear') {
    var cx = 50, cy = -44, rr = wx === 'hot' ? 9 : 7;
    for (i = 0; i < 8; i++) { var a = swayT * 0.8 + i * Math.PI / 4; strokeLine([[cx + Math.cos(a) * (rr + 3), cy + Math.sin(a) * (rr + 3)], [cx + Math.cos(a) * (rr + 7), cy + Math.sin(a) * (rr + 7)]], 2, col(255, 200, 60)); }
    oval(cx - rr, cy - rr, rr * 2, rr * 2, col(255, 210, 70));
    if (wx === 'hot') oval(80, 30 + (swayT * 20 % 20), 4, 6, col(120, 190, 255, 0.78));
  }
  if (wx === 'night') {
    oval(42, -54, 16, 16, col(255, 230, 140)); oval(47, -56, 14, 14, col(60, 90, 120));
    var sa = (150 + 100 * Math.abs(Math.sin(swayT))) / 255; oval(30, -50, 3, 3, col(255, 250, 200, sa)); oval(66, -42, 2.5, 2.5, col(255, 250, 200, sa));
  }
  if (wx === 'cloud' || wx === 'fog') {
    var dx = Math.sin(swayT * 0.5) * 6, cc = col(225, 230, 238, wx === 'fog' ? 0.67 : 0.9);
    oval(32 + dx, -48, 18, 13, cc); oval(42 + dx, -54, 18, 18, cc); oval(52 + dx, -48, 16, 13, cc); cc.setFill; $.NSBezierPath.fillRect(rc(38 + dx, -44, 24, 9));
    if (wx === 'fog') { strokeLine([[0, 60 + dx], [30, 60 + dx]], 3, col(230, 235, 240, 0.47)); strokeLine([[70, 70 - dx], [104, 70 - dx]], 3, col(230, 235, 240, 0.47)); }
  }
}
// 귀: 얼굴과 같은 흰 털. 왼쪽은 쫑긋, 오른쪽은 반쯤 서서 끝이 접힘
function bezPath(start, segs) {
  var p = $.NSBezierPath.bezierPath; p.moveToPoint(pt(start[0], start[1]));
  segs.forEach(function (c) { p.curveToPointControlPoint1ControlPoint2(pt(c[4], c[5]), pt(c[0], c[1]), pt(c[2], c[3])); });
  p.closePath; return p;
}
function dogEars(hy, swayT, sleeping, FUR, FUR_S) {
  var wig = Math.sin(swayT * 3) * 3 + (sleeping ? 12 : 0), inner = col(255, 175, 185, 0.27), fold = col(238, 232, 224);
  var L = function () { return bezPath([-9, 4], [[-12, -8, -10, -22, -6, -30], [-3, -33, 1, -31, 3, -26], [7, -16, 9, -6, 8, 4]]); };
  save(); xf(15, 21 + hy, 1, 1, -wig - 8); xf(0, 0, 0.85, 0.6, 0);
  save(); xf(0, 0, 1.12, 1.06, 0); FUR_S.setFill; L().fill; restore();
  FUR.setFill; L().fill;
  inner.setFill; bezPath([-5, 2], [[-7, -8, -6, -18, -4, -24], [-1, -25, 1, -22, 2, -18], [4, -10, 4, -3, 3, 2]]).fill;
  restore();
  var R = function () { return bezPath([-9, 4], [[-9, -6, -6, -14, -1, -17], [4, -18, 8, -12, 9, 4]]); };
  save(); xf(57, 20 + hy, 1, 1, wig * 0.6 + 8); xf(0, 0, 0.85, 0.68, 0);
  save(); xf(0, 0, 1.1, 1.08, 0); FUR_S.setFill; R().fill; restore();
  FUR.setFill; R().fill;
  inner.setFill; bezPath([-5, 2], [[-5, -5, -3, -10, 0, -12], [3, -12, 5, -6, 5, 2]]).fill;
  var fl = Math.sin(swayT * 4) * 2;
  var fp = bezPath([-3, -16], [[2, -20, 9, -19, 13, -13], [16, -8, 16 + fl, -3, 14 + fl, 1], [10, -3, 5, -9, -3, -16]]);
  fold.setFill; fp.fill; fp.setLineWidth(1.4); FUR_S.setStroke; fp.stroke;
  restore();
}
function bigTail(x, y, swayT, walking, left, FUR, FUR_S) {
  var wag = Math.sin(swayT * (walking ? 10 : 5)) * (walking ? 14 : 10);
  save(); xf(x, y, 1, 1, (left ? -14 : 14) + wag); if (left) xf(0, 0, -1, 1, 0);
  var pts = [[0, 0, 6], [-1, -10, 7.5], [0, -21, 8.5], [3, -32, 9], [9, -39, 7.5]];
  pts.forEach(function (q) { puff(FUR_S, q[0], q[1], q[2] + 1.2, 9, 3, q[1] * 0.1); });
  pts.forEach(function (q) { puff(FUR, q[0] - 0.4, q[1] - 0.4, q[2], 9, 2.6, q[1] * 0.1 + 0.3); });
  oval(2, -40, 7, 4, col(255, 255, 255, 0.59));
  restore();
}
function dogPaw(cx, cy, rot, up, FUR, FUR_S, PINK_D, DINK, sc) {
  save(); xf(cx, cy, 1, 1, rot); if (sc) xf(0, 0, sc, sc, 0);
  if (up) {
    // 들어 올린 손: 손바닥(분홍 젤리)이 크게 보이게
    oval(-8, 8, 16, 9, PINK_D); oval(-9.5, -11.5, 19, 23, col(190, 178, 168)); oval(-8.5, -10.5, 17, 21, FUR);
    var pad = col(255, 160, 178);
    oval(-5, -1.5, 10, 9, pad); oval(-7.2, -7.5, 3.8, 4.6, pad); oval(-3.4, -9.6, 3.8, 4.6, pad); oval(0.2, -9.6, 3.8, 4.6, pad); oval(3.8, -7.5, 3.8, 4.6, pad);
    oval(-2.5, 0, 3.5, 2.2, col(255, 255, 255, 0.59));
    restore(); return;
  }
  oval(-7.5, -10.5, 15, 21, FUR_S); oval(-7, -10, 14, 20, FUR); oval(-8, -14, 16, 8, PINK_D);
  oval(-4.5, 7.5, 2, 2, DINK); oval(-1, 8.2, 2, 2, DINK); oval(2.5, 7.5, 2, 2, DINK);
  restore();
}
function climbBody(cl, walking, swayT, FUR, FUR_S, PINK, PINK_D, DINK) {
  dogPaw(37, 90 + cl * 4, 8, false, FUR, FUR_S, PINK_D, DINK);
  dogPaw(63, 90 - cl * 4, -8, false, FUR, FUR_S, PINK_D, DINK);
  if (dogOutfit === 'safety') { boot(35, 104 + cl * 4, 32, 24); boot(65, 104 - cl * 4, 32, 24); }
  puff(PINK_D, 50, 74, 20, 13, 2.4, 0.1); puff(PINK, 50, 73, 18.5, 13, 2.2, 0.35);
  outfitDetail(50, 73, 18.5);
}
function climbPaws(cl, walking, swayT, wallRight, FUR, FUR_S, PINK_D, DINK) {
  var wave = walking ? 0 : Math.sin(swayT * 7);
  var lx = 4, ly = 8 - cl * 6, rx = 96, ry = 8 + cl * 6, lr = -22, rr = 22;
  if (!walking) {
    if (wallRight) { lx = -2 + wave * 3; ly = 30; lr = -35 + wave * 25; }
    else { rx = 102 - wave * 3; ry = 30; rr = 35 - wave * 25; }
  }
  if (dogOutfit === 'safety') { if (wallRight) shovel(lx - 6, ly - 30, lx + 6, ly + 44, false); else shovel(rx + 6, ry - 30, rx - 6, ry + 44, false); }
  dogPaw(lx, ly, lr, true, FUR, FUR_S, PINK_D, DINK, 1);
  dogPaw(rx, ry, rr, true, FUR, FUR_S, PINK_D, DINK, 1);
}

var nearNow = false, moodTemp = null, moodUntil = 0;
function moodFor(m, sec) { moodTemp = m; moodUntil = Date.now() + sec * 1000; }
function dogMood() {
  if (moodTemp && Date.now() < moodUntil) return moodTemp;
  if (notice > 0 || dragging) return 'surprise';
  if (typeof prank !== 'undefined' && prank) {
    if (prank === 'dig') return digP < 0.35 ? 'squint' : digP < 0.65 ? 'pant' : 'happy';
    if (prank === 'hammer') return digP < 0.5 ? 'smile' : digP < 0.75 ? 'squint' : 'happy';
    if (prank === 'survey') return digP < 0.55 ? 'wink' : 'happy';
    if (prank === 'inspect') return digP < 0.82 ? 'smile' : 'happy';
    if (prank === 'barrow') return 'pant';
    if (prank === 'radio') return 'happy';
    if (prank === 'tbm') return digP < 0.75 ? 'smile' : 'happy';
    if (prank === 'bored') return 'sad';
    if (prank === 'sneeze') return 'squint';
    if (prank === 'chase' || prank === 'dash' || prank === 'peek') return 'pant';
    if (prank === 'spin' || prank === 'slip') return 'surprise';
  }
  if (jumpV > 0) return 'happy';
  if (nearNow) return 'smile';
  if (walking) return 'pant';
  return 'smile';
}
function drawPet(px, py, blink, talking, sleeping) {
  var k = PW / 100;
  var hop = notice > 0 ? Math.sin((0.3 - notice) / 0.3 * Math.PI) * 10 : 0;
  var ox = petLocalX + lean + offX + shake, oy = petLocalY - jumpY - hop;
  if (walking) oy += Math.sin(walkT * 18) * 0.8 * k;
  if (cfg.character !== 'gecko') {
    var digging = !!(prank && WORK[prank]) && digP >= 0, fr = px > 1.2, sd = cfg.side || 'right', vside = sd !== 'bottom' && sd !== 'top';
    var climb = !cfg.fixed && !dragging && !digging && vside, wallRight = vside && !cfg.fixed ? sd !== 'left' : x + PW / 2 > vf.origin.x + vf.size.width / 2;
    var hang = !cfg.fixed && !dragging && !digging && sd === 'top';
    if (!cfg.fixed && !vside && walking) fr = sd === 'top' ? dirX < 0 : dirX > 0;
    if (hang) { save(); xf(ox + 50 * k, oy + 50 * k, 1, 1, 180); xf(-(ox + 50 * k), -(oy + 50 * k), 1, 1, 0); }
    bodyC = climb ? { x: ox + 50 * k, y: oy + 48 * k, rx: 46 * k, ry: 52 * k } : { x: ox + 50 * k, y: oy + 50 * k, rx: 42 * k, ry: 50 * k };
    dogOutfit = curOutfit();
    drawDog(ox, oy, k, { walking: walking, walkT: walkT, swayT: swayT, stretch: jumpV > 0, blink: blink, px: px, py: py, talking: talking, sleeping: sleeping, tongue: tongue, wink: wink, spin: spin, facingRight: climb ? false : fr, mood: dogMood(), climb: climb, wallRight: wallRight, wx: wxNow, dig: digging ? digP : -1, digN: digN, act: digging ? prank : 'dig' });
    if (hang) restore();
    return { ox: ox, oy: oy, k: k };
  }
  bodyC = { x: ox + 50 * k, y: oy + 46 * k, rx: 23 * k, ry: 37 * k };
  drawGecko(ox, oy, k, { walking: walking, walkT: walkT, swayT: swayT, stretch: jumpV > 0, blink: blink, px: px, py: py, talking: talking, sleeping: sleeping, tongue: tongue, wink: wink, spin: spin });
  return { ox: ox, oy: oy, k: k };
}

function render(px, py, blink, talking) {
  var zz = !!cfg.sleep, P;
  var img = $.NSImage.alloc.initWithSize($.NSMakeSize(W, H));
  if (zz) {
    var layer = $.NSImage.alloc.initWithSize($.NSMakeSize(W, H));
    layer.lockFocusFlipped(true);
    P = drawPet(px, py, true, talking, true);
    layer.unlockFocus;
    img.lockFocusFlipped(true);
    try {
      if (sleepA > 0.01) layer.drawInRectFromRectOperationFractionRespectFlippedHints(rc(0, 0, W, H), rc(0, 0, 0, 0), 2, sleepA, true, $.NSDictionary.dictionary);
    } catch (le) {
      if (!layerErr) { layerErr = 1; log('layer ' + le); }
      P = drawPet(px, py, true, talking, true); // 반투명이 안 되면 그냥 또렷하게라도 보이기
    }
    for (var zi = 0; zi < 3 && sleepA > 0.02; zi++) {
      var t = (swayT * 0.5 + zi / 3) % 1;
      var zf = $.NSFont.boldSystemFontOfSize(11 + zi * 4);
      var zx = P.ox + (10 - zi * 12 - t * 10) * P.k, zy = P.oy + (30 - zi * 14 - t * 24) * P.k;
      $('z').drawAtPointWithAttributes(pt(zx + 1, zy + 1), attrs(zf, col(60, 40, 30, Math.min(1, 0.6 * sleepA) * (1 - t))));
      $('z').drawAtPointWithAttributes(pt(zx, zy), attrs(zf, col(255, 255, 255, Math.min(1, 1.3 * sleepA) * (1 - t))));
    }
  } else {
    img.lockFocusFlipped(true);
    P = drawPet(px, py, blink, talking, false);
  }
  var ox = P.ox, oy = P.oy, k = P.k;

  bubbleRect = null; btnRects = [];
  try {
    var tipX = bubbleRight ? ox + 73 * k : ox + 27 * k;
    if (bubble !== null) drawBubble(tipX, oy + 31 * k);
    else if (cur) drawNotice(cur, tipX, oy + 31 * k);
  } catch (be) { if (!bubbleErr) { bubbleErr = 1; log('bubble ' + be); } }

  img.unlockFocus;
  iv.setImage(img);
}

function drawBubble(tipX, tipY) {
  var maxW = 240, pad = 12;
  var s = $(bubble);
  var r = s.boundingRectWithSizeOptionsAttributes($.NSMakeSize(maxW - pad * 2, 1000), 1 | 2, textAttrs);
  var w = Math.min(maxW, Math.ceil(r.size.width) + pad * 2 + 2), h = Math.ceil(r.size.height) + pad * 1.4;
  var bx = bubbleRight ? Math.min(W - w - 4, tipX + 12) : Math.max(4, tipX - 12 - w);
  var by = Math.max(4, Math.min(H - h - 4, tipY - h / 2));
  bubbleRect = bubbleRight ? { x: bx - 12, y: by, w: w + 12, h: h } : { x: bx, y: by, w: w + 12, h: h };
  bubbleShape(bx, by, w, h, tipY);
  s.drawWithRectOptionsAttributes(rc(bx + pad, by + pad * 0.7, w - pad * 2 + 2, h), 1 | 2, textAttrs);
}

function bubbleShape(bx, by, w, h, tipY) {
  var ty = Math.max(by + 14, Math.min(by + h - 14, tipY));
  var p = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(rc(bx, by, w, h), 12, 12);
  var tail = $.NSBezierPath.bezierPath;
  if (bubbleRight) { tail.moveToPoint(pt(bx + 1, ty - 8)); tail.lineToPoint(pt(bx - 10, ty)); tail.lineToPoint(pt(bx + 1, ty + 8)); }
  else { tail.moveToPoint(pt(bx + w - 1, ty - 8)); tail.lineToPoint(pt(bx + w + 10, ty)); tail.lineToPoint(pt(bx + w - 1, ty + 8)); }
  tail.closePath;
  save(); xf(0, 3, 1, 1, 0); col(0, 0, 0, 0.16).setFill; p.fill; tail.fill; restore();
  col(255, 177, 92).setStroke; p.setLineWidth(2); p.stroke; tail.setLineWidth(2); tail.stroke;
  WHITE.setFill; p.fill; tail.fill;
  $.NSBezierPath.fillRect(bubbleRight ? rc(bx, ty - 7, 3, 14) : rc(bx + w - 3, ty - 7, 3, 14));
}
var ACCENT = { find: col(90, 70, 160), brief: col(0, 120, 200), answer: col(176, 82, 12), mail: col(3, 160, 84), cal: col(0, 132, 255), kakao: col(120, 95, 0), sms: col(176, 82, 12), lunch: col(220, 90, 40), clock: col(90, 90, 200) };
var paraTrunc = $.NSMutableParagraphStyle.alloc.init; paraTrunc.setLineBreakMode(4);
var paraWrap = $.NSMutableParagraphStyle.alloc.init; paraWrap.setLineBreakMode(0);
function drawNotice(n, tipX, tipY) {
  var w = n.width || 260, pad = 12, inner = w - pad * 2;
  var aLabel = attrs(fSmallB, ACCENT[n.kind] || col(176, 82, 12), paraTrunc), aWho = attrs(fBold, INK, paraTrunc), aText = attrs(fText, col(80, 70, 64), paraWrap);
  var lh = 15, wh = 19, th = 17;
  var textH = 0;
  if (n.text) { var r = $(n.text).boundingRectWithSizeOptionsAttributes($.NSMakeSize(inner, 1000), 1, aText); textH = Math.min(th * (n.maxLines || 4), Math.ceil(r.size.height)); }
  var btnH = 26, btnW = 58;
  var btns = n.buttons || (n.open ? [['열기', n.open]] : []);
  var h = pad + lh + 2 + wh + (textH ? 2 + textH : 0) + 8 + btnH + pad * 0.8;
  var bx = bubbleRight ? Math.min(W - w - 4, tipX + 12) : Math.max(4, tipX - 12 - w), by = Math.max(4, Math.min(H - h - 4, tipY - h / 2));
  bubbleRect = bubbleRight ? { x: bx - 12, y: by, w: w + 12, h: h } : { x: bx, y: by, w: w + 12, h: h };
  bubbleShape(bx, by, w, h, tipY);
  var y = by + pad;
  $(n.label + (notices.length ? '   +' + notices.length : '')).drawWithRectOptionsAttributes(rc(bx + pad, y, inner, lh), 1, aLabel);
  y += lh + 2;
  $(n.who || '').drawWithRectOptionsAttributes(rc(bx + pad, y, inner, wh), 1, aWho);
  y += wh;
  if (textH) { y += 2; $(n.text).drawWithRectOptionsAttributes(rc(bx + pad, y, inner, textH), 1 | 32, aText); y += textH; }
  y += 8;
  btnRects = [];
  var right = bx + w - pad;
  var center = $.NSMutableParagraphStyle.alloc.init; center.setAlignment(2);
  var aBtn = attrs(fBold, INK, center);
  for (var bi = btns.length - 1; bi >= 0; bi--) {
    var lbl = btns[bi][0];
    var bw = Math.max(btnW, Math.ceil($(lbl).sizeWithAttributes(aBtn).width) + 18);
    var o = { x: right - bw, y: y, w: bw, h: btnH };
    if (o.x < bx + pad) break;
    right = o.x - 6;
    btnRects.push({ r: o, fn: btns[bi][1] });
    var primary = bi === 0 || lbl.indexOf('열기') === 0;
    (primary ? OR : col(255, 236, 214)).setFill;
    $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(rc(o.x, y, bw, btnH), 10, 10).fill;
    $(lbl).drawWithRectOptionsAttributes(rc(o.x, y + 5, bw, btnH - 5), 1, aBtn);
  }
  if (btns.length <= 1 && right - (bx + pad) > 80)
    $('누르면 닫혀요').drawWithRectOptionsAttributes(rc(bx + pad, y + 6, right - bx - pad, btnH), 1, attrs(fText, col(150, 140, 130)));
}

// 끌어서 옮기기: 누른 채 움직이면 이동, 그냥 떼면 클릭
function mouseDownAt(e) {
  try {
    var p = e.locationInWindow;
    if (e.modifierFlags & (1 << 18)) { clickAt(e, true); return; }
    if (hitBody(p.x, H - p.y)) { var m = $.NSEvent.mouseLocation; dragArm = { mx: m.x, my: m.y, x0: x, y0: yd }; dragging = false; lastClick = Date.now(); }
    else clickAt(e, false);
  } catch (err) { log('down ' + err); }
}
var fixedHintAt = 0;
function mouseDragAt(e) {
  if (!dragArm) return;
  var m = $.NSEvent.mouseLocation, dx = m.x - dragArm.mx, dy = dragArm.my - m.y;
  if (!dragging && Math.abs(dx) + Math.abs(dy) > 6) {
    if (cfg.fixed) {
      dragArm = null;
      if (Date.now() > fixedHintAt) { fixedHintAt = Date.now() + 8000; sayText("지금은 위치 고정이야! 옮기려면 우클릭 → '돌아다니기'로 바꿔 줘."); }
      return;
    }
    dragging = true; if (prank) endPrank(); bubble = null;
  }
  if (dragging) {
    x = Math.max(vf.origin.x + 2, Math.min(vf.origin.x + vf.size.width - PW - 2, dragArm.x0 + dx));
    yd = Math.max(6, Math.min(vf.size.height - PH - 4, dragArm.y0 + dy));
    targetY = yd;
  }
}
function mouseUpAt(e) {
  if (!dragArm) return;
  var wasDrag = dragging; dragArm = null; dragging = false; lastClick = Date.now();
  if (wasDrag) {
    targetY = yd; pause = 2.5; targetX = -1;
    var rgt = vf.origin.x + vf.size.width, dl = x - vf.origin.x, dr = rgt - (x + PW), dt0 = yd, db = vf.size.height - (yd + PH), mn = Math.min(dl, dr, dt0, db);
    cfg.side = mn === dr ? 'right' : mn === dl ? 'left' : mn === db ? 'bottom' : 'top';
    cfg.posx = x; cfg.posy = yd; saveCfg(); syncMenu();
    sayText(pick(['여기 좋다!', '새 자리 마음에 들어~', '여기서부터 다시 돌아다닐게!']) + ' (여기 두려면 우클릭 → 위치 고정)');
  } else showInput();
}
function petCall() { return cfg.character === 'gecko' ? '혜민이' : '대박이'; }
function petName() { return cfg.character === 'gecko' ? '혜민' : '대박'; }
function setSide(sd) {
  cfg.side = sd; if (cfg.fixed) cfg.fixed = false;
  var rgt = vf.origin.x + vf.size.width, minX = vf.origin.x + 2, maxX = rgt - PW - 2, minY = 6, maxY = vf.size.height - PH - 4, half = cfg.half !== false;
  if (sd === 'right') { x = maxX; yd = targetY = vf.size.height * (half ? 0.75 : 0.5); }
  else if (sd === 'left') { x = minX; yd = targetY = vf.size.height * (half ? 0.75 : 0.5); }
  else if (sd === 'bottom') { yd = targetY = maxY; x = maxX - 60; targetX = -1; }
  else { yd = targetY = minY; x = maxX - 60; targetX = -1; }
  if (prank) endPrank();
  cfg.posx = x; cfg.posy = yd; saveCfg(); syncMenu();
  sayText(sd === 'right' ? '오른쪽 벽 탈게!' : sd === 'left' ? '왼쪽 벽으로 이사!' : sd === 'bottom' ? '바닥에서 산책할게~' : '천장에 매달려 볼게! 으앗');
}
function setOutfit(o) {
  cfg.outfit = o; saveCfg(); syncMenu();
  if (cfg.character === 'gecko') setChar('dog');
  try { drawMenuIcon(); } catch (e) { }
  sayText(o === 'safety' ? '안전모 쓰고 조끼 입었어! 오늘도 안전 제일!' : o === 'pink' ? '분홍 털옷으로 갈아입었어~' : o === 'hood' ? '파란 후드티 입었어! 편하다~' : '매일 다른 옷 입을게!');
}
function setChar(c) {
  cfg.character = c; try { head.setTitle(petCall() + '에게…'); } catch (e) { } saveCfg(); syncMenu();
  try { drawMenuIcon(); } catch (e) { }
  sayText(c === 'gecko' ? '도마뱀 혜민 등장!' : '멍! 나는 대박이야~');
}
function setFixed(v) {
  cfg.fixed = v; cfg.posx = x; cfg.posy = yd; saveCfg(); syncMenu();
  if (v) { targetY = yd; if (prank) endPrank(); sayText('여기 딱 붙어 있을게! 이제 끌어도 안 움직여. 옮기려면 우클릭 → 돌아다니기.'); }
  else sayText('자유다~ 다시 돌아다닐게!');
}
function clickAt(e, right) {
  try {
    var p = e.locationInWindow;
    if (!right && (e.modifierFlags & (1 << 18))) right = true; // control+클릭
    handleClick(p.x, H - p.y, right, e);
  } catch (err) { log('click ' + err); }
}
function handleClick(lx, ly, right, e) {
  lastClick = Date.now();
  var onBody = hitBody(lx, ly);
  var onBubble = inRect(lx, ly, bubbleRect, 2) && !onBody;
  if (right) {
    if (!onBody) return;
    syncMenu();
    app.activateIgnoringOtherApps(true);
    menuOpen = true;
    if (e) $.NSMenu.popUpContextMenuWithEventForView(petMenu, e, iv);
    else petMenu.popUpMenuPositioningItemAtLocationInView($(), $.NSEvent.mouseLocation, $());
    menuOpen = false;
    last = Date.now();
    return;
  }
  if (onBubble) {
    var hitBtn = null;
    if (bubble === null && cur) btnRects.forEach(function (b) { if (inRect(lx, ly, b.r, 2)) hitBtn = b.fn; });
    if (hitBtn) { cur = null; hitBtn(); }
    else if (bubble !== null) bubble = null;
    else cur = null;
    return;
  }
  if (onBody) showInput();
}
// 검색창 단축키: Control(또는 Option) 두 번 빠르게, 또는 ⌃⇧H
var hkPrev = false, hkBroken = false, tapDown = false, tapDirty = false, tapStart = 0, lastTap = 0;
function hotkeyName() { return cfg.hotkey === 'opt2' ? 'Option 두 번' : cfg.hotkey === 'combo' ? '⌃⇧H' : 'Control 두 번'; }
function openSearchFromKey() { if (hidden) toggleHide(); showInput(); }
function hotkeyTick() {
  try {
    var mods = $.NSEvent.modifierFlags, hk = cfg.hotkey || 'ctrl2';
    if (hk === 'combo') {
      if (hkBroken) return;
      var combo = (mods & (1 << 18)) && (mods & (1 << 17)) && !(mods & (1 << 20)) && $.CGEventSourceKeyState(0, 4);
      if (combo && !hkPrev) openSearchFromKey();
      hkPrev = !!combo;
      return;
    }
    var bit = hk === 'opt2' ? (1 << 19) : (1 << 18), others = (1 << 17) | (1 << 18) | (1 << 19) | (1 << 20);
    others &= ~bit;
    var down = !!(mods & bit), now = Date.now();
    if (down) {
      if (!tapDown) { tapDown = true; tapDirty = false; tapStart = now; }
      if (mods & others) tapDirty = true;
      if (!tapDirty && !hkBroken) { try { for (var kc = 0; kc < 51 && !tapDirty; kc++) if ($.CGEventSourceKeyState(0, kc)) tapDirty = true; } catch (e2) { hkBroken = true; } }
    } else if (tapDown) {
      tapDown = false;
      if (!tapDirty && now - tapStart < 300) {
        if (now - lastTap < 450) { lastTap = 0; openSearchFromKey(); } else lastTap = now;
      } else lastTap = 0;
    }
  } catch (e) { log('hotkey ' + e); }
}
function setHotkey(h) { cfg.hotkey = h; saveCfg(); syncMenu(); sayText('이제 ' + hotkeyName() + ' 누르면 검색창이 떠!'); }
function hitBody(lx, ly) { var dx = (lx - bodyC.x) / bodyC.rx, dy = (ly - bodyC.y) / bodyC.ry; return dx * dx + dy * dy <= 1; }

function inRect(lx, ly, r, padd) { return r && lx >= r.x - padd && lx <= r.x + r.w + padd && ly >= r.y - padd && ly <= r.y + r.h + padd; }
function petRect() { return { x: petLocalX, y: petLocalY - jumpY, w: PW, h: PH }; }

// ---------- 알림 ----------
var notices = [], cur = null, btnRects = [];
// ---------- 정각 알림 · 점심 알림 ----------
var lastChime = -1, lastLunch = '', DOW = ['일', '월', '화', '수', '목', '금', '토'];
function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }
// 날씨 (20분마다) → 대박이 꾸미기
var wxNow = '', nextWx = 0, nextLoc = 0;
// 지금 있는 곳 (인터넷 주소로 대략) → 한글 지역 이름
function autoLocate(done) {
  runAsync('loc', "/usr/bin/curl -s --max-time 10 'http://ip-api.com/json/?fields=status,lat,lon'", function (out) {
    var r = null; try { r = JSON.parse(out); } catch (e) { }
    if (!r || r.status !== 'success') { done(); return; }
    runAsync('locname', curlGet('https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&accept-language=ko&lat=' + r.lat + '&lon=' + r.lon), function (o2) {
      var name = null; try { var a = JSON.parse(o2).address; name = a.city || a.county || a.town || a.city_district || a.state; } catch (e) { }
      var old = cfg.city; cfg.lat = r.lat; cfg.lon = r.lon; if (name) cfg.city = name; saveCfg();
      log('auto location: ' + cfg.city + ' ' + r.lat + ',' + r.lon);
      if (name && old !== name) sayText('지금 ' + name + '에 있구나! 여기 날씨로 볼게.');
      done();
    });
  });
}
// 날씨 판단: 기상청(KMA) 모델 + 15분 강수 + 이번 시간 강수·확률까지 봐서 비를 놓치지 않게
function wxTick() {
  var now = Date.now();
  if (cfg.wxFix) wxNow = cfg.wxFix;
  if (now < nextWx) return;
  nextWx = now + 10 * 60000;
  if (cfg.locAuto !== false && now > nextLoc) { nextLoc = now + 30 * 60000; autoLocate(function () { nextWx = 0; }); return; }
  var lat = cfg.lat || 34.7604, lon = cfg.lon || 127.6622, ll = 'latitude=' + lat + '&longitude=' + lon;
  var CURL = "/usr/bin/curl -s -L --fail --max-time 15 ";
  runAsync('wxnow', CURL + q('https://api.open-meteo.com/v1/forecast?' + ll + '&current=temperature_2m,weather_code,is_day,precipitation,rain,showers,snowfall&minutely_15=precipitation&past_minutely_15=2&forecast_minutely_15=2&hourly=precipitation,precipitation_probability&forecast_days=1&timezone=Asia%2FSeoul'), function (out, code) {
    var r;
    try { if (code !== 0) throw 0; r = JSON.parse(out); } catch (e) { nextWx = Date.now() + 3 * 60000; return; }
    runAsync('wxkma', CURL + q('https://api.open-meteo.com/v1/forecast?' + ll + '&current=weather_code,precipitation,rain,snowfall&models=kma_seamless&timezone=Asia%2FSeoul'), function (kout, kcodeExit) {
      try {
        var c = r.current, wc = c.weather_code, t = c.temperature_2m, day = c.is_day === 1;
        var wet = (c.precipitation || 0) > 0 || (c.rain || 0) > 0 || (c.showers || 0) > 0, snowy = (c.snowfall || 0) > 0, why = wet ? '지금 강수' : '';
        try { (r.minutely_15.precipitation || []).forEach(function (v) { if ((v || 0) >= 0.1) { wet = true; if (!why) why = '15분 강수'; } }); } catch (e) { }
        try {
          var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
          var key = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':00';
          var i = r.hourly.time.indexOf(key);
          if (i >= 0) {
            if ((r.hourly.precipitation[i] || 0) >= 0.1) { wet = true; if (!why) why = '이번 시간 강수'; }
            if ((r.hourly.precipitation_probability[i] || 0) >= 70 && wc >= 2) { wet = true; if (!why) why = '강수확률 높음'; }
          }
        } catch (e) { }
        try {
          if (kcodeExit === 0) {
            var k = JSON.parse(kout).current, kc = k.weather_code || 0;
            if ((k.precipitation || 0) > 0 || (k.rain || 0) > 0 || (kc >= 51 && kc < 95 && !(kc >= 71 && kc <= 77))) { wet = true; if (!why) why = '기상청 모델'; }
            if ((k.snowfall || 0) > 0 || (kc >= 71 && kc <= 77)) snowy = true;
            if (kc >= 95) wc = Math.max(wc, 95);
          }
        } catch (e) { }
        if (snowy) wc = Math.max(wc, 71);
        else if (wet && wc < 51) wc = t <= 1 ? 71 : 61;
        var w = wc >= 95 ? 'storm' : (wc >= 51 && wc <= 67) || (wc >= 80 && wc <= 82) ? 'rain' : (wc >= 71 && wc <= 77) || wc === 85 || wc === 86 ? 'snow'
          : wc === 45 || wc === 48 ? 'fog' : t <= 3 ? 'cold' : wc === 3 ? 'cloud' : !day ? 'night' : t >= 28 ? 'hot' : 'clear';
        wxLine = (cfg.city ? cfg.city + ' ' : '') + Math.round(t) + '° ' + wxName(w) + (why && (w === 'rain' || w === 'snow') ? ' (' + why + ')' : '');
        var old = wxAuto; wxAuto = w;
        if (cfg.wxFix) return;
        wxNow = w;
        if (old && old !== w) {
          var say = { rain: '비 온다! 우산 챙겼어~', storm: '천둥번개야! 우산 꽉 잡을게!', snow: '눈 온다! 털모자 쓰고 목도리 했어!', cold: '추워~ 털모자랑 목도리 챙겼어!', hot: '덥다! 선글라스 장착!' }[w];
          if (say) sayText(say);
        }
      } catch (e) { nextWx = Date.now() + 3 * 60000; }
    });
  });
}
var tbmWas = false;
function isTbmTime(d) { var m = d.getHours() * 60 + d.getMinutes(); return (m >= 480 && m < 540) || (m >= 780 && m < 810); }
function clockTick(d) {
  wxTick();
  var tb = isTbmTime(d);
  if (tb !== tbmWas) {
    tbmWas = tb;
    if (tb) { try { forceWork('tbm'); } catch (e) { } sayText(d.getHours() < 12 ? 'TBM 시간이에요! 모두 모여 주세요~ ⛑' : '오후 TBM! 다시 한번 안전 확인해요~'); }
    else sayText(pick(['TBM 끝! 오늘도 안전하게 작업 시작!', 'TBM 완료! 무재해로 가요~', '회의 끝! 보호구 챙기고 출발!']));
  }
  if (cfg.clock === false || !cfg.on) return;
  var date = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')';
  var key = d.getDate() * 100 + d.getHours();
  if (d.getMinutes() === 0 && d.getSeconds() < 30 && lastChime !== key) {
    lastChime = key;
    if (d.getHours() >= 7 && d.getHours() <= 22) {
      var h = d.getHours(), h12 = h % 12 === 0 ? 12 : h % 12;
      push({ kind: 'clock', label: '정각 알림 · ' + date, who: (h < 12 ? '오전 ' : '오후 ') + h12 + '시 정각!', text: hourLine(h), maxLines: 3 });
    }
  }
  var lk = d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  if (d.getHours() === 16 && d.getMinutes() === 40 && lastOff !== lk) {
    lastOff = lk;
    push({ kind: 'lunch', label: '퇴근 준비 · 16:40', who: '퇴근 준비할 시간이야!', text: offLine(), maxLines: 6 });
    try { moodFor('happy', 4); } catch (e) { }
  }
  if (d.getHours() === 11 && d.getMinutes() === 30 && lastLunch !== lk) {
    lastLunch = lk;
    push({ kind: 'lunch', label: '점심 알림 · 11:30', who: '점심시간이야!', text: lunchLine(d), maxLines: 6 });
    try { moodFor('love', 4); } catch (e) { }
  }
}
function hourLine(h) {
  var fixed = { 7: '좋은 아침! 오늘 하루도 힘내자~', 8: '출근 완료? 오늘도 안전이 제일이야!', 9: '본격 업무 시작! 커피 한 잔 어때?', 10: '잠깐 일어나서 어깨 쭉 펴 보자.',
    12: '점심 맛있게 먹고 있지?', 13: '오후 시작! 식곤증 조심~', 15: '오후 3시, 간식 타임! 물도 한 잔.', 17: '조금만 더 힘내! 마무리 시간이 다가와.', 18: '퇴근 시간! 오늘도 정말 수고했어.', 22: '늦었어~ 푹 자야 내일도 안전해.' };
  return fixed[h] || pickOne(['물 한 잔 마시자!', '눈 잠깐 쉬어 주기~ 먼 곳 바라보기!', '허리 쭉 펴고 스트레칭!', '잘하고 있어, 대박!', '깊게 숨 한 번 쉬자~']);
}
var lastOff = '';
function offLine() {
  var intro = ['20분 뒤면 퇴근이야! 오늘도 고생 많았어.', '슬슬 마무리할 시간~ 멍멍!', '오늘 하루도 무사히! 이제 정리하자.', '퇴근이 코앞이야! 조금만 더 힘내!', '오늘도 안전하게 잘 끝냈어. 대박!'];
  var todo = ['공구·장비 제자리에 정리하기', '작업장 정리정돈하고 통로 확보하기', '전원·가스 밸브 잠겼는지 확인하기', '오늘 작업일보 마무리하기', '내일 작업 계획 한 번 훑어보기', '열어 둔 파일 저장하기', '개구부·안전난간 마지막 점검하기', '화기작업 장소 잔불 확인하기'];
  var a = todo.slice(), pick = [];
  for (var i = 0; i < 3; i++) pick.push('· ' + a.splice(Math.floor(Math.random() * a.length), 1)[0]);
  var end = ['퇴근길 운전 조심해!', '집에 가서 푹 쉬어~', '오늘 저녁은 맛있는 거 먹자!', '내일 또 보자! 멍!'];
  return pickOne(intro) + '\n' + pick.join('\n') + '\n' + pickOne(end);
}
function lunchLine(d) {
  var intro = ['벌써 11시 30분! 오전 일하느라 고생 많았어.', '배꼽시계 울리는 시간이야. 꼬르륵~ 멍!', '오전 현장 고생했어! 든든하게 먹고 오후도 안전하게!', '손 씻고 밥 먹으러 가자~ 나도 같이 가고 싶다!', '점심 생각나지? 맛있는 거 먹고 힘내자!'];
  var m = d.getMonth() + 1, menu;
  if (m === 12 || m <= 2) menu = ['뜨끈한 김치찌개', '얼큰한 짬뽕', '돼지국밥', '갈비탕', '순대국', '부대찌개', '칼국수', '굴국밥 (겨울 여수는 굴이지!)', '동태탕', '떡만둣국', '뼈해장국'];
  else if (m >= 6 && m <= 8) menu = ['시원한 물냉면', '콩국수', '물회', '비빔국수', '삼계탕 (이열치열!)', '메밀소바', '열무비빔밥'];
  else menu = ['제육볶음', '비빔밥', '돈까스', '백반 한 상', '생선구이 정식', '쌈밥', '짜장면', '김치볶음밥', '된장찌개', '서대회무침 (여수 별미!)'];
  var tip = ['식후엔 10분 산책 어때?', '물도 한 컵 꼭 챙겨 마셔!', '과식하면 오후에 졸려~ 적당히!', '오후 작업 전에 스트레칭 한 번 하고 시작하자!', '밥 먹고 와서 안전모 끈 다시 확인!', '천천히 꼭꼭 씹어 먹기~'];
  return pickOne(intro) + '\n오늘 추천 메뉴: ' + pickOne(menu) + '\n' + pickOne(tip);
}
function push(n) { if (!cfg.on) return; notices.push(n); if (notices.length > 20) notices.shift(); }
function nextNotice() { cur = notices.shift() || null; if (cur) { cur.until = Date.now() + 25000; if (jumpY === 0) jumpV = 520; } }
function openUrl(u) { return function () { sh('open ' + q(u)); }; }
function openApp(a) { return function () { sh('open -a ' + q(a) + ' >/dev/null 2>&1 &'); }; }

var lastError = '';
function fail(what, code) {
  var acct = /^다음/.test(what) ? '다음' : /^구글/.test(what) ? '구글' : '네이버';
  var m = code === 67 ? acct + ' 로그인이 안 돼. 우클릭 → 메일 알림 연결 → ' + acct + ' 메일을 확인해 줘.' : what + ' 연결이 잠깐 안 돼. 조금 있다 다시 볼게.';
  if (m === lastError) return; lastError = m; sayText(m);
}
function curl(svc, uid) {
  return 'ID=' + q(uid || cfg.id) + '; PW=$(security find-generic-password -s ' + (svc || 'hyemin.naver') + ' -a "$ID" -w 2>/dev/null); ' +
    'printf \'user = "%s:%s"\\n\' "$ID" "$(printf %s "$PW" | sed \'s/[\\\\"]/\\\\&/g\')" | /usr/bin/curl -s -S --max-time 25 -K - ';
}

// 메일 (IMAP: 네이버·다음·구글)
var BOXES = [
  { key: 'naver', name: '네이버 메일', host: 'imap.naver.com', web: 'https://mail.naver.com/', svc: 'hyemin.naver', id: function () { return cfg.id; }, last: -1 },
  { key: 'daum', name: '다음 메일', host: 'imap.daum.net', web: 'https://mail.daum.net/', svc: 'hyemin.daum', id: function () { return cfg.daumId; }, last: -1 },
  { key: 'gmail', name: '구글 메일', host: 'imap.gmail.com', web: 'https://mail.google.com/', svc: 'hyemin.gmail', id: function () { return cfg.gmailId; }, last: -1 }
];
function checkMail(b) {
  var C = function () { return curl(b.svc, b.id()); };
  var IMAP = "--url 'imaps://" + b.host + ":993/INBOX' ";
  runAsync('ms_' + b.key, C() + IMAP + "-X 'UID SEARCH UNSEEN'", function (out, code) {
    if (code !== 0) { fail(b.name, code); return; }
    if (lastError.indexOf(b.name.slice(0, 2)) >= 0) lastError = '';
    var uids = imapSearch(out);
    if (b.last < 0) { b.last = uids.length ? Math.max.apply(null, uids) : 0; return; }
    var fresh = uids.filter(function (u) { return u > b.last; }).sort(function (x, y) { return x - y; });
    if (!fresh.length) return;
    b.last = Math.max.apply(null, fresh);
    runAsync('mf_' + b.key, C() + IMAP + "-X 'UID FETCH " + fresh.slice(-3).join(',') + " (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT)])'", function (raw) {
      var heads = imapHeaders(raw), open = openUrl(b.web);
      if (fresh.length > 3) push({ kind: 'mail', label: b.name, who: '새 메일 ' + fresh.length + '통', text: heads.length ? heads[heads.length - 1][0] + ' 외' : '', open: open });
      else {
        var ids = fresh.slice(-3);
        heads.forEach(function (h, i) {
          if (i >= ids.length) { push({ kind: 'mail', label: b.name, who: h[0], text: h[1], maxLines: 5, open: open }); return; }
          runAsync('mb_' + b.key + i, C() + IMAP + "-X 'UID FETCH " + ids[i] + " (BODY.PEEK[]<0.20000>)'", function (body) {
            var pv = mailPreview(body);
            push({ kind: 'mail', label: b.name, who: h[0], text: h[1] + (pv ? '\n' + pv : ''), maxLines: 5, open: open });
          });
        });
      }
    });
  });
}

// 네이버 캘린더 (CalDAV)
var DAV = 'https://caldav.calendar.naver.com';
var BODY = {
  p1: '<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>',
  p2: '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>',
  p3: '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:resourcetype/><d:displayname/></d:prop></d:propfind>'
};
Object.keys(BODY).forEach(function (k) { writeFile(TMP + '/' + k + '.xml', BODY[k]); });
var cal = { list: null, listAt: 0, keys: null, events: [], reminded: {} };
function abs(h) { return /^http/.test(h) ? h : DAV + (h[0] === '/' ? '' : '/') + h; }
function dav(method, url, depth, bodyFile) {
  return curl() + "-L -X " + method + " -H 'Depth: " + depth + "' -H 'Content-Type: application/xml; charset=utf-8' --data-binary @" + q(bodyFile) + " --url " + q(url);
}
function utcStamp(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'); }
function calDiscover(done) {
  var p1 = TMP + '/p1.xml', p2 = TMP + '/p2.xml', p3 = TMP + '/p3.xml';
  runAsync('cal1', dav('PROPFIND', DAV + '/.well-known/caldav', 0, p1) + '; echo @@SPLIT@@; ' + dav('PROPFIND', DAV + '/', 0, p1), function (out, code) {
    var h = hrefsIn(out, 'current-user-principal');
    var principal = h.length ? abs(h[0]) : DAV + '/principals/users/' + cfg.id + '/';
    runAsync('cal2', dav('PROPFIND', principal, 0, p2), function (out2) {
      var home = hrefsIn(out2, 'calendar-home-set');
      var homeUrl = home.length ? abs(home[0]) : DAV + '/calendars/' + cfg.id + '/';
      runAsync('cal3', dav('PROPFIND', homeUrl, 1, p3), function (out3, code3) {
        var cals = calendarsIn(out3);
        if (!cals.length) { done(false, code3); return; }
        cal.list = cals.map(abs); cal.listAt = Date.now(); done(true);
      });
    });
  });
}
function calReport() {
  var s = utcStamp(new Date(Date.now() - 36e5)), e = utcStamp(new Date(Date.now() + 3 * 864e5));
  writeFile(TMP + '/rep.xml', '<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data><c:expand start="' + s + '" end="' + e + '"/></c:calendar-data></d:prop>' +
    '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="' + s + '" end="' + e + '"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>');
  var cmd = cal.list.map(function (u) { return dav('REPORT', u, 1, TMP + '/rep.xml'); }).join('; echo @@SPLIT@@; ');
  runAsync('calrep', cmd, function (out, code) {
    if (!/multistatus/i.test(out)) { cal.list = null; fail('네이버 캘린더', code); return; }
    lastError = '';
    var all = eventsIn(out), now = new Date(), today = new Date(); today.setHours(0, 0, 0, 0);
    cal.events = all;
    var keys = {};
    all.forEach(function (ev) { keys[ev.key] = 1; });
    if (cal.keys) all.forEach(function (ev) {
      if (cal.keys[ev.key] || (ev.allDay ? ev.start < today : ev.start <= now)) return;
      var w = ev.allDay ? whenText(ev.start).split(' ')[0] + ' 종일' : whenText(ev.start);
      push({ kind: 'cal', label: '네이버 캘린더 · 새 일정', who: ev.who || ev.title, text: ev.who ? ev.title + ' · ' + w : w, open: openUrl('https://calendar.naver.com/') });
    });
    cal.keys = keys;
  });
}
function loadCalendar() {
  if (!cal.list || Date.now() - cal.listAt > 6 * 36e5) calDiscover(function (ok, code) { if (ok) calReport(); else fail('네이버 캘린더', code); });
  else calReport();
}
function remind() {
  var now = Date.now();
  cal.events.forEach(function (ev) {
    if (ev.allDay || cal.reminded[ev.key]) return;
    var min = (ev.start - now) / 60000;
    if (min > 0 && min <= 10) {
      cal.reminded[ev.key] = 1;
      push({ kind: 'cal', label: '네이버 캘린더 · ' + Math.ceil(min) + '분 후 시작', who: ev.title, text: whenText(ev.start).split(' ')[1] + (ev.who ? ' · ' + ev.who : ''), open: openUrl('https://calendar.naver.com/') });
    }
  });
}

// 문자·카카오톡 (macOS 알림 센터 기록)
var NDB = 'DB="$HOME/Library/Group Containers/group.com.apple.usernoted/db2/db"; [ -r "$DB" ] || DB="$(getconf DARWIN_USER_DIR)com.apple.notificationcenter/db2/db"; ';
var notifLast = -1, notifMode = null, badges = {}, fdaTold = false;
function checkNotifs() {
  var want = cfg.on && (cfg.sms || cfg.kakao || (cfg.mail && !cfg.id));
  if (notifMode === null || notifLast < 0 || !want) {
    var r = sh(NDB + 'sqlite3 -readonly "$DB" "select ifnull(max(rec_id),0) from record" 2>&1');
    if (r !== null && /^\s*\d+\s*$/.test(r)) { notifMode = 'db'; notifLast = +r; }
    else { notifMode = 'badge'; if (!want) badges = {}; }
    if (notifMode === 'db' || !want) return;
  }
  if (notifMode === 'db') {
    var out = sh(NDB + 'sqlite3 -readonly -separator " " "$DB" "select r.rec_id, lower(a.identifier), hex(r.data) from record r join app a on a.app_id = r.app_id where r.rec_id > ' + notifLast + ' order by r.rec_id limit 20" | ' +
      'while read id app hx; do echo "@@REC $id $app"; case "$app" in *kakao*|*mobilesms*|*naver*|*chrome*|*safari*|*whale*|*edge*|*firefox*) printf %s "$hx" | xxd -r -p > ' + q(TMP + '/r.plist') + '; plutil -p ' + q(TMP + '/r.plist') + ' 2>/dev/null | grep -E \'"(titl|subt|body)" =>\';; esac; done');
    if (out === null) { notifMode = null; return; }
    notifRecords(out).forEach(function (r) {
      notifLast = Math.max(notifLast, r.id);
      var all = r.app + ' ' + (r.titl || '') + ' ' + (r.subt || '') + ' ' + (r.body || '');
      if (cfg.mail && !cfg.id && (/navermail|naver.*mail/i.test(r.app) || /mail\.naver\.com|네이버\s?메일|naver\s?mail/i.test(all))) {
        var parts = [r.titl, r.subt, r.body].filter(function (x) { return x && !/^(네이버\s?메일|naver\s?mail|mail\.naver\.com)$/i.test(x); });
        if (parts.length) push({ kind: 'mail', label: '네이버 메일', who: parts[0], text: parts.length > 1 ? parts[parts.length - 1] : '', open: openUrl('https://mail.naver.com/') });
        return;
      }
      var kakao = /kakao/.test(r.app), sms = /mobilesms/.test(r.app);
      if ((kakao && !cfg.kakao) || (sms && !cfg.sms) || (!kakao && !sms) || !r.titl) return;
      var who = r.titl + (kakao && r.subt ? ' (' + r.subt + ')' : '');
      push(kakao ? { kind: 'kakao', label: '카카오톡', who: who, text: r.body || '', open: openApp('KakaoTalk') }
                 : { kind: 'sms', label: '문자', who: who, text: r.body || '', open: openApp('Messages') });
    });
    return;
  }
  // 권한이 없을 때: 앱 아이콘의 빨간 숫자만 확인
  [['KakaoTalk', 'kakao', '카카오톡'], ['Messages', 'sms', '문자']].forEach(function (a) {
    if (!cfg[a[1]]) return;
    var o = sh('lsappinfo info -only StatusLabel ' + q(a[0]) + ' 2>/dev/null') || '';
    var m = o.match(/"label"="(\d+)"/), n = m ? +m[1] : 0, before = badges[a[1]];
    badges[a[1]] = n;
    if (before !== undefined && n > before) {
      push({ kind: a[1], label: a[2], who: '새 메시지 ' + n + '개', text: fdaTold ? '' : '보낸 사람을 보려면 대박이에게 전체 디스크 접근 권한을 줘.', open: openApp(a[0]) });
      fdaTold = true;
    }
  });
}

var nextMail = 0, nextCal = 0, nextNotif = 0, nextRemind = 0;
function resetWatch() { BOXES.forEach(function (b) { b.last = -1; }); cal.keys = null; cal.list = null; notifLast = -1; notifMode = null; badges = {}; lastError = ''; nextMail = nextCal = 0; }
function watchTick(now) {
  pollJobs();
  var acct = !!cfg.id;
  if (now >= nextNotif) { nextNotif = now + 4000; checkNotifs(); }
  if (now >= nextMail) { nextMail = now + 60000; BOXES.forEach(function (b) { if (cfg.on && cfg.mail && b.id()) checkMail(b); else b.last = -1; }); }
  if (now >= nextCal) { nextCal = now + 300000; if (cfg.on && cfg.cal && acct) loadCalendar(); else cal.keys = null; }
  if (now >= nextRemind) { nextRemind = now + 15000; if (cfg.on && cfg.cal) remind(); }
}

// ---------- 루프 ----------
function tick() {
  var now = Date.now();
  var dt = Math.min(0.06, (now - last) / 1000); last = now;
  hotkeyTick();
  try { clockTick(new Date()); } catch (e) { }
  if (hidden) { watchTick(now); return; }
  vf = $.NSScreen.mainScreen.visibleFrame;
  var right = vf.origin.x + vf.size.width, vfTop = vf.origin.y + vf.size.height;

  var m = $.NSEvent.mouseLocation; // 화면 좌표 (아래가 0)
  if (!dragging) { if (x <= 0) x = (cfg.posx > 0 ? cfg.posx : right - PW - 4); x = Math.max(vf.origin.x + 2, Math.min(right - PW - 2, x)); }
  var cx = x + PW / 2, cyd = yd + PH * 0.6, md = vfTop - m.y; // 위에서부터 잰 거리
  var dist = Math.sqrt((m.x - cx) * (m.x - cx) + (md - cyd) * (md - cyd));
  var near = !cfg.sleep && dist < 190;
  if (near && !nearNow) moodFor(Math.random() < 0.33 ? 'love' : 'happy', 1.6);
  nearNow = near;
  if (!near && !prank && Date.now() > moodUntil && Math.random() < 0.0006) moodFor(Math.random() < 0.5 ? 'love' : 'happy', 2.5);
  sleepA += ((cfg.sleep ? (dist < 170 ? 0.65 : 0.38) : 0) - sleepA) * Math.min(1, dt * 6);
  if (near && !wasNear && jumpY === 0) notice = 0.3;
  wasNear = near;
  if (now - bootAt > 15000) { watchTick(now); updateTick(now); } else pollJobs();
  if (cur && now > cur.until) cur = null;
  if (!cur && bubble === null && notices.length) nextNotice();
  var speaking = bubble !== null && now < bubbleEnd;
  if (bubble !== null && !speaking) bubble = null;
  var talking = speaking || cur !== null;

  walking = false;
  var minY = 6, maxY = vf.size.height - PH - 4, minX = vf.origin.x + 2, maxX = right - PW - 2;
  var side = cfg.side || 'right', half = cfg.half !== false, roam = !cfg.fixed && !dragging, vert = side !== 'bottom' && side !== 'top';
  if (roam) {
    // 다니는 곳: 오른쪽·왼쪽 벽(세로) / 바닥·천장(가로), 절반만 다니기
    if (vert) { if (half) minY = Math.max(minY, vf.size.height * 0.5 - PH * 0.3); var wx0 = side === 'left' ? minX : maxX; x += (wx0 - x) * Math.min(1, dt * 4); }
    else { if (half) minX = Math.max(minX, vf.origin.x + vf.size.width * 0.5); var wy0 = side === 'top' ? minY : maxY; yd += (wy0 - yd) * Math.min(1, dt * 4); targetY = yd; }
  }
  if (inputPanel.isVisible && !inputPanel.isKeyWindow && Date.now() - inputAt > 800 && !asking) inputPanel.orderOut($());   // 바깥 클릭하면 닫기
  inputOpen = chatVisible() || !!inputPanel.isVisible;
  var idle = !talking && !cfg.sleep && !inputOpen && !cur && !menuOpen && !dragging;
  if (!prank && idle && !near && now > nextPrank) startPrank(m, md, minY, maxY);
  // 가끔 혼자 응원·웃긴 말·안부 (3~5분마다)
  if (!prank && idle && bubble === null && now > nextChat) { nextChat = now + (180 + Math.random() * 120) * 1000; var rk = Math.floor(Math.random() * 3); say(rk === 0 ? 'cheer' : rk === 1 ? 'joke' : 'hello'); }
  if (prank && !menuOpen) prankStep(dt, m, md, minY, maxY);
  if (!near && !talking && !cfg.sleep && !inputOpen && !prank && !menuOpen && roam) {
    if (pause > 0) pause -= dt;
    else if (vert) {
      walking = true;
      var d = targetY - yd, stp = 46 * dt;
      if (Math.abs(d) <= stp) { yd = targetY; pause = 1.5 + Math.random() * 4; targetY = minY + Math.random() * (maxY - minY); }
      else yd += (d > 0 ? 1 : -1) * stp;
    } else {
      walking = true;
      if (targetX < minX || targetX > maxX) targetX = minX + Math.random() * (maxX - minX);
      var dX = targetX - x, stpX = 52 * dt; dirX = dX >= 0 ? 1 : -1;
      if (Math.abs(dX) <= stpX) { x = targetX; pause = 1.5 + Math.random() * 4; targetX = minX + Math.random() * (maxX - minX); }
      else x += (dX > 0 ? 1 : -1) * stpX;
    }
  }
  if (roam && !vert) x = Math.max(minX, Math.min(maxX, x));
  yd = Math.max(minY, Math.min(maxY, yd));
  targetY = Math.max(minY, Math.min(maxY, targetY));
  dir = targetY < yd ? -1 : 1;
  walkT = walking ? walkT + dt : 0;
  swayT += dt;
  if (jumpV !== 0 || jumpY > 0) { jumpY += jumpV * dt; jumpV -= 1700 * dt; if (jumpY <= 0) { jumpY = 0; jumpV = 0; } }
  if (notice > 0) notice -= dt;
  lean = walking ? Math.sin(swayT * 2.2) * 3 : lean * 0.9;
  if (now > blinkAt) { blinkEnd = now + 130; blinkAt = now + 2500 + Math.random() * 3800; }
  var blink = now < blinkEnd;

  var px = -1.5, py = dir * 2.4;
  if (near) { var a = Math.atan2(md - cyd, m.x - cx); px = Math.cos(a) * 3.4; py = Math.sin(a) * 3.4; }

  // 창: 화면 오른쪽, 대박이 주변만
  winTopD = Math.max(0, Math.round(yd - 110));
  H = Math.round(Math.min(vf.size.height - winTopD, yd - winTopD + PH + 120));
  bubbleRight = x + PW / 2 < vf.origin.x + vf.size.width / 2;
  winX = bubbleRight ? x - 20 : x + PW + 20 - W;
  winX = Math.max(vf.origin.x, Math.min(right - W, winX));
  winY = vfTop - winTopD - H;
  petLocalX = x - winX; petLocalY = yd - winTopD;
  win.setFrameDisplay(rc(winX, winY, W, H), false);

  // 마우스: 대박이 위에서만 클릭을 받음
  var lx = m.x - winX, ly = md - winTopD;
  var over = ((!cfg.sleep || sleepA > 0.05) && hitBody(lx, ly)) || inRect(lx, ly, bubbleRect, 2);
  if (over === ignoring) { ignoring = !over; win.setIgnoresMouseEvents(ignoring); }
  // 예비: 창이 클릭을 못 받아도 마우스 버튼 상태로 알아챔
  var buttons = $.NSEvent.pressedMouseButtons;
  if (buttons && !prevButtons) pressOver = over;
  if (!buttons && prevButtons && pressOver && Date.now() - lastClick > 400) {
    var isRight = (prevButtons & 2) || ($.NSEvent.modifierFlags & (1 << 18));
    handleClick(lx, ly, !!isRight, null);
  }
  prevButtons = buttons;

  render(px, py, blink, talking);
}

// ---------- 개구쟁이 장난 ----------
var prank = null, prankT = 0, prankSaid = false, offX = 0, spin = 0, shake = 0, tongue = false, wink = false, nextPrank = Date.now() + 12000;
var BORED = ['심심해~ 누가 나랑 놀아 줄 사람?', '아무도 안 보지? 장난쳐야지 히히', '꼬리 흔들기 백 번 하는 중~', '벽 타기 세계 챔피언 대박 등장!', '쉿… 나 지금 몰래 돌아다니는 중이야.'];
function startPrank(m, md, minY, maxY) {
  var right = vf.origin.x + vf.size.width, atEdge = x > right - PW - 30;
  var kinds = cfg.fixed ? ['tongue', 'wink', 'spin', 'sneeze', 'bored'] : ['dash', 'tongue', 'wink', 'spin', 'slip', 'sneeze', 'bored'];
  var digOk = cfg.character !== 'gecko' && curOutfit() === 'safety';
  if (digOk) Object.keys(WORK).forEach(function (w) { kinds.push(w, w); });   // 건설현장 작업 모션 자주
  var vside = (cfg.side || 'right') !== 'bottom' && (cfg.side || 'right') !== 'top';
  if (!vside) kinds = kinds.filter(function (k) { return k !== 'dash' && k !== 'slip'; });
  if (!cfg.fixed && vside && atEdge) kinds.push('peek', 'peek');
  if (!cfg.fixed && vside && Math.abs(m.x - x) < 520) kinds.push('chase');
  prank = kinds[Math.floor(Math.random() * kinds.length)];
  if (digOk) { prank = WORK_ORDER[workIdx % WORK_ORDER.length]; workIdx++; }   // 30초마다 다른 작업으로 차례차례
  if (digOk && isTbmTime(new Date())) prank = 'tbm';   // TBM 시간엔 계속 TBM
  prankT = 0; prankSaid = false;
  nextPrank = Date.now() + (digOk ? 30 : 40 + Math.random() * 60) * 1000;
  switch (prank) {
    case 'dash': targetY = (yd - minY > maxY - yd) ? minY : maxY; sayText('우다다다다!'); break;
    case 'slip':
      if (maxY - yd > 200) { targetY = yd + 220; sayText('으아아 미끄러졌다!'); } else { targetY = yd - 220; sayText('으쌰! 높이 점프!'); }
      break;
    case 'tongue': sayText('메롱~ 못 잡지롱'); break;
    case 'wink': sayText(pick(['찡긋! 나 귀엽지?', '비밀인데… 나 오늘 기분 좋아!'])); break;
    case 'spin': sayText('빙글빙글~ 어지러워!'); break;
    case 'sneeze': sayText('에… 에… 에취!'); break;
    case 'dig': case 'hammer': case 'survey': case 'inspect': case 'barrow': case 'radio': case 'tbm': sayText(pick(WORK_START[prank])); break;
    case 'chase': sayText('마우스 잡으러 간다!'); break;
    case 'bored': sayText(pick(BORED)); break;
  }
}
var digP = -1, digN = 0, WORK_ORDER = ['dig', 'hammer', 'survey', 'inspect', 'barrow', 'radio'], workIdx = Math.floor(Math.random() * 6);
var WORK = { dig: [1.5, 3], hammer: [1.2, 3], survey: [4.5, 1], inspect: [4.5, 1], barrow: [1.4, 3], radio: [3.5, 1], tbm: [8, 3] };
var WORK_START = {
  dig: ['영차! 삽질 시작!', '여기 좀 파 볼까? 영차영차!', '터파기 작업 들어갑니다!'],
  hammer: ['말뚝 박는다! 쾅쾅!', '망치 조심~ 손 비켜!', '탕탕탕! 단단히 박자!'],
  survey: ['레벨 좀 볼게요~ 수평 확인!', '측량 들어갑니다! 표척 잘 잡아 줘!', '높이 맞나 볼까?'],
  inspect: ['안전점검 시간! 하나씩 확인!', '체크리스트 들고 순찰 중~', '점검 나왔습니다! 멍!'],
  barrow: ['흙 나르는 중~ 길 비켜 주세요!', '손수레 출발! 부릉부릉~', '영차영차 흙 옮기자!'],
  radio: ['치익- 여기는 대박이, 들리나?', '무전 보고! 현장 이상 무!', '크레인 위치 확인 바람, 오버!'],
  tbm: ['TBM 합니다! 오늘 작업 내용부터 볼게요', '위험요인 하나씩 짚어 볼게요!', '안전대책 확인! 보호구 다 챙겼죠?', '고소작업은 안전대 걸고! 장비 근처 접근 금지!', '오늘 작업 전 위험성평가 내용 공유합니다!'] };
var WORK_END = {
  dig: ['휴~ 다 팠다!', '삽질 끝! 허리 펴자~', '작업 완료! 안전하게!'],
  hammer: ['말뚝 단단히 박혔어!', '망치질 끝! 손목 스트레칭~', '쾅쾅 완료!'],
  survey: ['수평 딱 맞아! 오차 0!', '측량 끝! 기록 완료!', '레벨 OK!'],
  inspect: ['점검 완료! 이상 없음!', '안전점검 OK 도장 쾅!', '모두 안전! 오늘도 무재해!'],
  barrow: ['흙 다 날랐다!', '손수레 운반 끝~', '휴~ 무거웠다!'],
  radio: ['수신 완료, 오버!', '무전 끝! 교신 이상 무!', '알겠다 오버!'],
  tbm: ['무재해 좋아! 좋아! 좋아!', '안전구호! 하나 둘 셋, 좋아!', '오늘도 무사고! 좋아 좋아 좋아!'] };
function forceDig() { forceWork('dig'); }
function forceWork(act) {
  if (act === 'any') { var ks = Object.keys(WORK); act = ks[Math.floor(Math.random() * ks.length)]; }
  if (cfg.character === 'gecko') setChar('dog');
  if (curOutfit() !== 'safety') { cfg.outfit = 'safety'; saveCfg(); syncMenu(); }
  endPrank(); bubble = null;
  prank = act; prankT = 0; digP = 0; digN = 0; nextPrank = Date.now() + 30000;
  sayText(pick(WORK_START[act]));
}
function endPrank() { prank = null; digP = -1; offX = 0; spin = 0; shake = 0; tongue = false; wink = false; pause = 1.2; }
function prankStep(dt, m, md, minY, maxY) {
  prankT += dt;
  var speed = 0;
  switch (prank) {
    case 'peek':
      var hideX = PW * 0.8;
      offX = prankT < 0.5 ? hideX * prankT / 0.5 : prankT < 2.6 ? hideX : prankT < 3 ? hideX * (3 - prankT) / 0.4 : 0;
      if (prankT >= 3 && !prankSaid) { prankSaid = true; offX = 0; sayText('까꿍!'); }
      if (prankT > 3.2) endPrank();
      break;
    case 'dash': speed = 300; if (prankT > 6) endPrank(); break;
    case 'slip': speed = prankT < 0.1 ? 0 : 560; if (prankT > 3) endPrank(); break;
    case 'tongue': tongue = prankT < 2.6; if (prankT > 2.6) endPrank(); break;
    case 'wink': wink = prankT < 1.3; if (prankT > 1.3) endPrank(); break;
    case 'spin': spin = Math.min(360, prankT / 0.9 * 360); if (prankT > 0.9) endPrank(); break;
    case 'dig': case 'hammer': case 'survey': case 'inspect': case 'barrow': case 'radio': case 'tbm':
      var cyc = WORK[prank][0], cnt = WORK[prank][1];
      digP = (prankT % cyc) / cyc; digN = Math.floor(prankT / cyc);
      if (prankT > cyc * cnt) { digP = -1; sayText(pick(WORK_END[prank])); endPrank(); }
      break;
    case 'sneeze': shake = prankT > 0.5 && prankT < 1 ? Math.sin(prankT * 90) * 4 : 0; if (prankT > 1.1) endPrank(); break;
    case 'chase':
      targetY = Math.max(minY, Math.min(maxY, md - PH / 2));
      speed = 230;
      if (Math.abs(md - (yd + PH / 2)) < 50 && Math.abs(m.x - (x + PW / 2)) < 200) { sayText('잡았다! 히히'); endPrank(); }
      else if (prankT > 3.5) { sayText('치… 놓쳤다.'); endPrank(); }
      break;
    default: endPrank();
  }
  if (speed > 0 && prank) {
    walking = true;
    var d = targetY - yd, stp = speed * dt;
    if (Math.abs(d) <= stp) { yd = targetY; if (prank !== 'chase') endPrank(); }
    else yd += (d > 0 ? 1 : -1) * stp;
  }
}

// ---------- 말풍선 입력칸 ----------
ObjC.registerSubclass({
  name: 'HyeminInputPanel',
  superclass: 'NSPanel',
  methods: { 'canBecomeKeyWindow': { types: ['bool', []], implementation: function () { return true; } } }
});
// 말풍선 하나에 대답 + 버튼 + 입력칸 (창이 나뉘지 않음)
var IW = 350, IH = 96, inputTailLeft = false, binButtons = [], binBtnViews = [];
var inputOpen = false, inputAt = 0;
var inputPanel = $.HyeminInputPanel.alloc.initWithContentRectStyleMaskBackingDefer(rc(0, 0, IW, IH), 0, 2, false);
inputPanel.setOpaque(false); inputPanel.setBackgroundColor($.NSColor.clearColor); inputPanel.setHasShadow(true); inputPanel.setLevel(4);
inputPanel.setHidesOnDeactivate(false);
var inputBg = $.NSImageView.alloc.initWithFrame(rc(0, 0, IW, IH));
function inputImage(tailLeft, h, ansVisible) {
  var img = $.NSImage.alloc.initWithSize($.NSMakeSize(IW, h));
  img.lockFocusFlipped(true);
  var l = tailLeft ? 12 : 0, w = IW - 12, ty = h - 48;
  var p = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(rc(l + 1.5, 1.5, w - 3, h - 3), 12, 12);
  var tail = $.NSBezierPath.bezierPath;
  if (tailLeft) { tail.moveToPoint(pt(l + 2, ty - 9)); tail.lineToPoint(pt(1, ty)); tail.lineToPoint(pt(l + 2, ty + 9)); }
  else { tail.moveToPoint(pt(w - 2, ty - 9)); tail.lineToPoint(pt(IW - 1, ty)); tail.lineToPoint(pt(w - 2, ty + 9)); }
  tail.closePath;
  col(255, 177, 92).setStroke; p.setLineWidth(3); p.stroke; tail.setLineWidth(3); tail.stroke;
  WHITE.setFill; p.fill; tail.fill;
  $.NSBezierPath.fillRect(tailLeft ? rc(l, ty - 8, 5, 16) : rc(w - 5, ty - 8, 5, 16));
  if (ansVisible) { col(255, 230, 205).setFill; $.NSBezierPath.fillRect(rc(l + 16, h - 70, w - 32, 1)); }
  col(255, 210, 160).setFill; $.NSBezierPath.fillRect(rc(l + 16, h - 34, w - 32, 1.5));
  $('엔터: 묻기 · 폴더+이름: 파일 찾기 · 종료: 대화 끝').drawAtPointWithAttributes(pt(l + 14, h - 26), attrs($.NSFont.systemFontOfSize(10.5), col(150, 140, 130)));
  img.unlockFocus;
  return img;
}
var inputField = $.NSTextField.alloc.initWithFrame(rc(14, 36, IW - 46, 26));
inputField.setBezeled(false); inputField.setBordered(false); inputField.setDrawsBackground(false); inputField.setFocusRingType(1);
inputField.setFont($.NSFont.systemFontOfSize(15)); inputField.setTextColor(INK);
inputField.setTarget(handler); inputField.setAction('submitAsk:');
var inputTitle = $.NSTextField.alloc.initWithFrame(rc(14, IH - 28, IW - 40, 18));
inputTitle.setBezeled(false); inputTitle.setBordered(false); inputTitle.setDrawsBackground(false); inputTitle.setEditable(false); inputTitle.setSelectable(false);
inputTitle.setFont(fSmallB); inputTitle.setTextColor(col(176, 82, 12)); inputTitle.cell.setLineBreakMode(4);
var ansScroll = $.NSScrollView.alloc.initWithFrame(rc(14, 72, IW - 46, 10));
ansScroll.setHasVerticalScroller(true); ansScroll.setBorderType(0); ansScroll.setDrawsBackground(false); ansScroll.setHidden(true);
var ansText = $.NSTextView.alloc.initWithFrame(rc(0, 0, IW - 46, 10));
ansText.setEditable(false); ansText.setSelectable(true); ansText.setDrawsBackground(false); ansText.textContainer.setWidthTracksTextView(true);
ansText.setTextContainerInset($.NSMakeSize(0, 2));
ansScroll.setDocumentView(ansText);
var inputView = $.NSView.alloc.initWithFrame(rc(0, 0, IW, IH));
inputView.addSubview(inputBg); inputView.addSubview(inputField); inputView.addSubview(inputTitle); inputView.addSubview(ansScroll);
inputPanel.setContentView(inputView);
var ansShown = false;
// 말풍선 크기 다시 잡기 (대답 길이에 맞춤, 최대 240)
function layoutInput() {
  var l = inputTailLeft ? 12 : 0, bw = IW - 46, ansH = 0, btnH = binBtnViews.length ? 30 : 0;
  if (ansShown) {
    ansText.setFrameSize($.NSMakeSize(bw, 10));
    ansText.layoutManager.ensureLayoutForTextContainer(ansText.textContainer);
    ansH = Math.min(240, Math.ceil(ansText.layoutManager.usedRectForTextContainer(ansText.textContainer).size.height) + 6);
  }
  IH = 72 + (ansShown ? ansH + btnH + 10 : 0) + 34;
  inputPanel.setContentSize($.NSMakeSize(IW, IH));
  inputView.setFrame(rc(0, 0, IW, IH)); inputBg.setFrame(rc(0, 0, IW, IH));
  inputBg.setImage(inputImage(inputTailLeft, IH, ansShown));
  inputField.setFrame(rc(14 + l, 36, bw, 26));
  inputTitle.setFrame(rc(14 + l, IH - 28, IW - 40, 18));
  ansScroll.setHidden(!ansShown);
  if (ansShown) {
    ansScroll.setFrame(rc(14 + l, 72 + btnH + 4, bw, ansH));
    binBtnViews.forEach(function (b, i) { b.setFrameOrigin(pt(14 + l + binBtnViews.slice(0, i).reduce(function (a, v) { return a + v.frame.size.width + 6; }, 0), 76)); });
  }
  placeInput();
}
function placeInput() {
  var petCY = winY + (H - bodyC.y);
  var sx = inputTailLeft ? winX + bodyC.x + bodyC.rx * 0.6 : winX + bodyC.x - bodyC.rx * 0.6 - IW, sy = petCY - 48;
  inputPanel.setFrameOrigin(pt(Math.max(vf.origin.x, Math.min(vf.origin.x + vf.size.width - IW, sx)), Math.max(vf.origin.y, Math.min(vf.origin.y + vf.size.height - IH, sy))));
}
function showAnswerIn(n) {
  var ms = $.NSMutableAttributedString.alloc.init;
  if (n.who) ms.appendAttributedString($.NSAttributedString.alloc.initWithStringAttributes($(n.who + '\n'), attrs($.NSFont.boldSystemFontOfSize(14), INK)));
  ms.appendAttributedString($.NSAttributedString.alloc.initWithStringAttributes($(n.text || ''), attrs($.NSFont.systemFontOfSize(13), INK)));
  ansText.textStorage.setAttributedString(ms);
  binBtnViews.forEach(function (b) { b.removeFromSuperview; }); binBtnViews = [];
  binButtons = (n.buttons || []).filter(function (b) { return b[0] !== '이어서 묻기'; }).slice(0, 4);
  binButtons.forEach(function (b, i) {
    var bt = $.NSButton.alloc.initWithFrame(rc(0, 0, 10, 24));
    bt.setTitle(b[0]); bt.setBezelStyle(1); bt.setTag(i); bt.setTarget(handler); bt.setAction('binBtn:'); bt.sizeToFit;
    inputView.addSubview(bt); binBtnViews.push(bt);
  });
  ansShown = true; layoutInput();
  ansText.scrollRangeToVisible($.NSMakeRange(0, 0));
}

// 검색: 대박이 아래(공간 없으면 위) 말풍선 입력칸, 대답은 대박이 말풍선으로. '종료'까지 대화 이어짐
function inputTitleText() {
  var pj = curProject(), turns = (pj.history || []).length;
  return (pj.id !== 'general' ? '[' + pj.name + '] ' : '') + (turns ? '이어서 물어봐! (대화 ' + turns + '개 기억 중)' : petCall() + '에게 물어봐!');
}
function showInput() {
  if (chatVisible()) { showChat(); return; }
  try { moodFor('happy', 1.5); } catch (e) { }
  bubble = null;
  if (!inputPanel.isVisible) {
    inputField.setStringValue(''); ansShown = false;
    binBtnViews.forEach(function (b) { b.removeFromSuperview; }); binBtnViews = [];
    inputTailLeft = bubbleRight;
    inputTitle.setStringValue(inputTitleText());
    layoutInput();
  }
  app.activateIgnoringOtherApps(true);
  inputPanel.makeKeyAndOrderFront($());
  inputPanel.makeFirstResponder(inputField);
  inputAt = Date.now();
}
function submitAsk() {
  var t = String(inputField.stringValue.js || '').trim();
  inputField.setStringValue('');
  if (!t) return;
  if (/^\s*종료\s*[.!]?\s*$/.test(t)) {
    var p = curProject(); p.history = []; saveProjects();
    try { chatLog = []; renderChat(); } catch (e) { }
    inputPanel.orderOut($());
    sayText('대화 끝! 또 불러 줘~');
    return;
  }
  inputTitle.setStringValue('Q. ' + (t.length > 24 ? t.slice(0, 24) + '…' : t));
  showAnswerIn({ text: '음… 생각 중이야', buttons: [] });
  ask(t);
}
function binBtn(sender) { var b = binButtons[sender.tag]; if (b) try { b[1](); } catch (e) { } }
function inputAnswered(n) { try { if (inputPanel.isVisible && n) { showAnswerIn(n); return true; } } catch (e) { } return false; }

// ---------- 자동 업데이트 ----------

var UPD_BASE = 'https://raw.githubusercontent.com/yhm821600-web/-/hyemin-updates/hyemin/';
var nextUpdate = Date.now() + 20000, updPending = null;
function newer(a, b) {
  var x = String(a).trim().split('.').map(Number), y = String(b).split('.').map(Number);
  for (var i = 0; i < Math.max(x.length, y.length); i++) { var p = x[i] || 0, q2 = y[i] || 0; if (isNaN(p)) return false; if (p !== q2) return p > q2; }
  return false;
}
var updLast = '';
function checkUpdate(manual) {
  runAsync('upd', "/usr/bin/curl -s -L --fail --max-time 60 " + q(UPD_BASE + 'version.txt?t=' + Date.now()), function (txt, code) {
    if (code !== 0) { updLast = '업데이트 서버 연결 실패'; nextUpdate = Date.now() + 120000; if (manual) sayText(updLast); return; }
    var lines = txt.replace(/\r/g, '').split('\n'), sha = null, note = '';
    if (!newer(lines[0], VERSION)) { updLast = '최신 버전 ' + VERSION + ' 이야'; if (manual) sayText(updLast); return; }
    lines.forEach(function (l) { if (l.indexOf('mac ') === 0) sha = l.slice(4).trim().toLowerCase(); if (l.indexOf('note ') === 0) note = l.slice(5).trim(); });
    if (!sha) return;
    var ver = lines[0].trim(), dst = TMP + '/new.js';
    var dl = function (name) { return '/usr/bin/curl -s -L --fail --max-time 120 -o ' + q(dst) + ' ' + q(UPD_BASE + name + '?t=' + Date.now()) + ' && shasum -a 256 ' + q(dst); };
    runAsync('upddl', '(' + dl('hyemin-' + ver + '.js') + ') || (' + dl('hyemin.js') + ')', function (out, c2) {
      var got = (out.match(/^([0-9a-f]{64})/m) || [])[1];
      if (got !== sha) {
        runAsync('upddl2', dl('hyemin.js'), function (o2) {
          var g2 = (o2.match(/^([0-9a-f]{64})/m) || [])[1];
          if (g2 === sha) { updPending = { v: ver, note: note, file: dst, at: 0 }; return; }
          updLast = ver + ' 받는 중… 잠깐 뒤 다시 시도'; nextUpdate = Date.now() + 120000; if (manual) sayText(updLast);
        });
        return;
      }
      updPending = { v: ver, note: note, file: dst, at: 0 };
    });
  });
}
function checkUpdateNow() { sayText('업데이트 확인 중… (지금 ' + VERSION + ')'); checkUpdate(true); }
function updateTick(now) {
  if (now > nextUpdate) { nextUpdate = now + 36e5; checkUpdate(false); }
  if (!updPending) return;
  if (!updPending.at) {
    if (inputOpen || asking) return;
    if (hidden) toggleHide();
    sayText('새 버전 ' + updPending.v + ' 받았어! ' + (updPending.note ? updPending.note + ' ' : '') + '잠깐 갈아입고 올게~');
    updPending.at = now + 5000;
  } else if (now > updPending.at) {
    var res = RES_DIR, appPath = APP_PATH;
    if (sh('cp ' + q(updPending.file) + ' ' + q(res + '/hyemin.js') + ' && echo ok') === null) { updPending = null; return; }
    sh('(sleep 1.5; open ' + q(appPath) + ') >/dev/null 2>&1 &');
    if (/hyemin/i.test(TMP) && TMP.length > 10) sh('rm -rf ' + q(TMP));
    app.terminate($());
  }
}

// ---------- 깨우기 브리핑 ----------
if (cfg.city === undefined) { cfg.city = '여수'; cfg.lat = 34.7604; cfg.lon = 127.6622; }
function curlGet(u) { return "/usr/bin/curl -s -L --fail --max-time 15 -A 'Mozilla/5.0' " + q(u); }
function wakeBrief() {
  var city = cfg.city, res = { w: undefined, s: undefined };
  var done = function () {
    if (res.w === undefined || res.s === undefined) return;
    var w = res.w, st = res.s;
    var text = (w ? w[1] : '') + (w ? '\n' : '') + (st || '증시 정보를 못 가져왔어');
    var d = new Date();
    showNow({ kind: 'brief', label: '대박이의 브리핑 · ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2),
      who: w ? w[0] : city + ' 날씨를 못 가져왔어', text: text, maxLines: 4, width: 300,
      buttons: [['날씨 보기', function () { sh('open ' + q('https://search.naver.com/search.naver?query=' + encodeURIComponent(city + ' 날씨'))); }],
                ['증시 보기', function () { sh('open ' + q('https://m.stock.naver.com/')); }]] });
  };
  var wurl = 'https://api.open-meteo.com/v1/forecast?latitude=' + cfg.lat + '&longitude=' + cfg.lon +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=1';
  runAsync('wx', curlGet(wurl), function (out) { res.w = weatherLines(out, city); done(); });
  runAsync('stk', curlGet('https://m.stock.naver.com/api/index/KOSPI/basic') + '; echo; echo @@S@@; ' + curlGet('https://m.stock.naver.com/api/index/KOSDAQ/basic') +
    '; echo; echo @@S@@; ' + curlGet('https://query1.finance.yahoo.com/v8/finance/chart/%5EKS11?interval=1d&range=5d') +
    '; echo; echo @@S@@; ' + curlGet('https://query1.finance.yahoo.com/v8/finance/chart/%5EKQ11?interval=1d&range=5d'), function (out) {
    var p = out.split('@@S@@');
    var a = naverIndex(p[0], '코스피') || yahooIndex(p[2], '코스피'), b = naverIndex(p[1], '코스닥') || yahooIndex(p[3], '코스닥');
    var parts = [a, b].filter(Boolean);
    res.s = parts.length ? parts.join(' · ') + (marketOpen() ? '' : ' (장 마감)') : null;
    done();
  });
}
function cityDialog() {
  app.activateIgnoringOtherApps(true);
  try {
    var r = SA.displayDialog('날씨를 볼 지역 이름을 입력해 주세요. (예: 울진, 여수, 서울 강남)' + (cfg.locAuto !== false ? '\n지금: 자동 (지금 있는 곳)' : ''),
      { defaultAnswer: cfg.city || '', buttons: ['취소', '자동 (지금 있는 곳)', '저장'], defaultButton: '저장', cancelButton: '취소', withTitle: '대박 · 날씨 지역' });
    if (r.buttonReturned === '자동 (지금 있는 곳)') { cfg.locAuto = true; saveCfg(); nextLoc = 0; nextWx = 0; sayText('지금 있는 곳 찾아서 날씨 볼게!'); return; }
    var name = String(r.textReturned).trim(); if (!name) return;
    var tryName = function (nm, fallback) {
      runAsync('geo', curlGet('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ko&name=' + encodeURIComponent(nm)), function (out) {
        var g = null; try { g = JSON.parse(out).results[0]; } catch (e) { }
        if (!g) { if (fallback) tryName(fallback, null); else sayText("'" + name + "'을(를) 못 찾았어. 시·군 이름으로 다시 해 줄래?"); return; }
        cfg.city = name; cfg.lat = g.latitude; cfg.lon = g.longitude; cfg.locAuto = false; saveCfg(); nextWx = 0;
        sayText(name + " 날씨로 바꿨어! (자동으로 돌리려면 같은 메뉴에서 '자동')");
      });
    };
    tryName(name, name.indexOf(' ') > 0 ? name.split(' ')[0] : null);
  } catch (e) { }
}


// ---------- 대화창: '종료'라고 쓰기 전까지 대화가 이어지고, 폴더 검색은 전체 목록 + 바로 열기 ----------
var CW = 420, CH = 540;
var chatPanel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer(rc(0, 0, CW, CH), 1 | 2 | 8 | 16, 2, false);
chatPanel.setFloatingPanel(true); chatPanel.setHidesOnDeactivate(false); chatPanel.setReleasedWhenClosed(false); chatPanel.setLevel(3);
chatPanel.setMinSize($.NSMakeSize(320, 300));
var chatView = $.NSView.alloc.initWithFrame(rc(0, 0, CW, CH));
var chatScroll = $.NSScrollView.alloc.initWithFrame(rc(0, 52, CW, CH - 52));
chatScroll.setHasVerticalScroller(true); chatScroll.setAutoresizingMask(2 | 16); chatScroll.setBorderType(0);
var chatText = $.NSTextView.alloc.initWithFrame(rc(0, 0, CW, CH - 52));
chatText.setEditable(false); chatText.setSelectable(true); chatText.setAutoresizingMask(2);
chatText.setTextContainerInset($.NSMakeSize(10, 10)); chatText.setBackgroundColor(col(255, 248, 240));
chatText.textContainer.setWidthTracksTextView(true);
chatScroll.setDocumentView(chatText);
var chatField = $.NSTextField.alloc.initWithFrame(rc(10, 12, CW - 92, 28));
chatField.setFont($.NSFont.systemFontOfSize(14)); chatField.setAutoresizingMask(2);
chatField.setPlaceholderString('엔터: 보내기 · 폴더 이름: 파일 찾기 · 종료: 대화 끝');
chatField.setTarget(handler); chatField.setAction('chatSubmit:');
var chatSend = $.NSButton.alloc.initWithFrame(rc(CW - 78, 9, 70, 34));
chatSend.setTitle('보내기'); chatSend.setBezelStyle(1); chatSend.setAutoresizingMask(1);
chatSend.setTarget(handler); chatSend.setAction('chatSubmit:');
chatView.addSubview(chatScroll); chatView.addSubview(chatField); chatView.addSubview(chatSend);
chatPanel.setContentView(chatView);

var chatLog = [], chatThinking = null;
var LINKC = col(30, 90, 200), ACC = col(176, 82, 12), GRAYC = col(140, 135, 130);
function chatVisible() { return !!chatPanel.isVisible; }
function linkFor(p) {
  if (!p) return null;
  if (p.indexOf('APP:') === 0) { var ap = $.NSWorkspace.sharedWorkspace.fullPathForApplication(p.slice(4)); p = ap && !ap.isNil() ? ap.js : null; if (!p) return null; }
  else if (p.indexOf('$HOME') === 0) p = $('~').stringByExpandingTildeInPath.js + p.slice(5);
  if (/^https?:/.test(p)) return $.NSURL.URLWithString(p);
  return $.NSURL.fileURLWithPath(p);
}
function chatAppend(ms, text, font, color, url) {
  var a = attrs(font, color);
  if (url) a.setObjectForKey(url, $('NSLink'));
  ms.appendAttributedString($.NSAttributedString.alloc.initWithStringAttributes($(text), a));
}
function renderChat() {
  var ms = $.NSMutableAttributedString.alloc.init;
  var fB = $.NSFont.boldSystemFontOfSize(12), fT = $.NSFont.systemFontOfSize(13.5), fS = $.NSFont.systemFontOfSize(11);
  var home = $('~').stringByExpandingTildeInPath.js;
  chatLog.forEach(function (e) {
    if (e.me) { chatAppend(ms, '나 ▸ ', fB, ACC); chatAppend(ms, e.me + '\n\n', fT, INK); return; }
    if (e.files) {
      chatAppend(ms, e.head + '\n', fB, ACC);
      e.files.forEach(function (p, i) {
        var name = p.split('/').pop(), dir = p.slice(0, p.length - name.length - 1);
        chatAppend(ms, (i + 1) + '. ' + (e.dirs && e.dirs[p] ? '[폴더] ' : ''), fT, INK); chatAppend(ms, name, fT, LINKC, linkFor(p));
        chatAppend(ms, '   ', fS, GRAYC); chatAppend(ms, '위치', fS, GRAYC, linkFor(dir));
        chatAppend(ms, '\n     ' + dir.replace(home, '~') + '\n', fS, GRAYC);
      });
      chatAppend(ms, '\n', fS, INK); return;
    }
    chatAppend(ms, e.who + '\n', fB, ACC);
    chatAppend(ms, (e.text || '') + '\n', fT, INK);
    (e.links || []).forEach(function (l) { if (l[1]) { chatAppend(ms, l[0], fS, LINKC, l[1]); chatAppend(ms, '    ', fS, INK); } });
    chatAppend(ms, '\n\n', fS, INK);
  });
  if (chatThinking) chatAppend(ms, chatThinking + '\n', fS, GRAYC);
  chatText.textStorage.setAttributedString(ms);
  chatText.scrollRangeToVisible($.NSMakeRange(ms.length, 0));
}
function fillChat() {
  chatLog = [];
  (curProject().history || []).forEach(function (h) {
    var t; try { t = parseAnswer(h[1]).text; } catch (e) { t = h[1]; }
    chatLog.push({ me: h[0] }); chatLog.push({ who: petName(), text: t });
  });
}
function showChat() {
  try { moodFor('happy', 1.5); } catch (e) { }
  bubble = null;
  var pj = curProject();
  chatPanel.setTitle(petCall() + '와 대화' + (pj.id !== 'general' ? ' · ' + pj.name : '') + "  ('종료'라고 쓰면 끝)");
  if (!chatVisible()) {
    if (!chatLog.length) fillChat();
    renderChat();
    var sx = bubbleRight ? winX + bodyC.x + bodyC.rx + 2 : winX + bodyC.x - bodyC.rx - 2 - CW, sy = winY + (H - bodyC.y) - CH / 2;
    chatPanel.setFrameOrigin(pt(Math.max(vf.origin.x, Math.min(vf.origin.x + vf.size.width - CW, sx)), Math.max(vf.origin.y, Math.min(vf.origin.y + vf.size.height - CH, sy))));
  }
  app.activateIgnoringOtherApps(true);
  chatPanel.makeKeyAndOrderFront($());
  chatPanel.makeFirstResponder(chatField);
  inputOpen = true; inputAt = Date.now();
}
function chatSubmit() {
  var t = String(chatField.stringValue.js || '').trim();
  chatField.setStringValue('');
  if (!t) return;
  if (/^\s*종료\s*[.!]?\s*$/.test(t)) {
    var p = curProject(); p.history = []; saveProjects();
    chatLog = []; chatThinking = null; renderChat();
    chatPanel.orderOut($()); inputOpen = false;
    sayText('대화 끝! 또 불러 줘~');
    return;
  }
  chatLog.push({ me: t }); renderChat();
  ask(t);
}
function chatThink(t) { chatThinking = t; renderChat(); }
function chatAddPet(n) {
  chatThinking = null;
  chatLog.push({ who: n.kind === 'answer' ? petName() : (n.label || petName()), text: n.text, links: n.links || [] });
  renderChat();
}
function chatAddFiles(head, files, dirs) { chatThinking = null; chatLog.push({ head: head, files: files, dirs: dirs || {} }); renderChat(); }

// ---------- 대박 프로젝트: 이름·지침·자료 파일·대화 기록 ----------
var PROJ_FILE = CFG_DIR + '/projects.json';
var projects = [];
function loadProjects() {
  try { var t = readFile(PROJ_FILE); projects = t ? JSON.parse(t) : []; } catch (e) { projects = []; }
  if (!projects.some(function (p) { return p.id === 'general'; })) projects.unshift({ id: 'general', name: '일반 대화', instructions: '', files: [], history: [] });
}
function saveProjects() { sh('mkdir -p ' + q(CFG_DIR)); writeFile(PROJ_FILE, JSON.stringify(projects)); }
function curProject() { var id = cfg.project || 'general'; return projects.filter(function (p) { return p.id === id; })[0] || projects[0]; }
loadProjects();

function fileText(f) {
  var ext = (f.match(/\.[^.\/]+$/) || [''])[0].toLowerCase();
  if (/^\.(txt|md|csv|json|html?|xml|log|tsv)$/.test(ext)) {
    var t = readFile(f);
    if (t === null) { var s2 = $.NSString.stringWithContentsOfFileEncodingError(f, 0x80000422, null); t = s2.isNil() ? null : s2.js; }
    return t;
  }
  if (/^\.(docx|doc|rtf|odt|pages)$/.test(ext)) return sh('textutil -convert txt -stdout ' + q(f) + ' 2>/dev/null');
  if (ext === '.xlsx') {
    var shared = [], ss = sh('unzip -p ' + q(f) + ' xl/sharedStrings.xml 2>/dev/null') || '';
    (ss.match(/<si>[\s\S]*?<\/si>/g) || []).forEach(function (x) { shared.push(unxml(x.replace(/<[^>]+>/g, ''))); });
    var list = (sh('unzip -Z1 ' + q(f) + ' 2>/dev/null | grep "^xl/worksheets/sheet"') || '').split('\n').filter(Boolean).sort();
    var out = '';
    list.forEach(function (sheet) {
      var xml = sh('unzip -p ' + q(f) + ' ' + q(sheet) + ' 2>/dev/null') || '';
      out += '[' + sheet.replace(/^.*\//, '').replace('.xml', '') + ']\n';
      (xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || []).forEach(function (row) {
        var cells = [];
        (row.match(/<c[^>]*>[\s\S]*?<\/c>/g) || []).forEach(function (c) {
          var v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1], is = (c.match(/<is>([\s\S]*?)<\/is>/) || [])[1];
          var val = is ? is.replace(/<[^>]+>/g, '') : (v || '');
          if (/t="s"/.test(c) && shared[+val] !== undefined) val = shared[+val];
          cells.push(unxml(val));
        });
        out += cells.join('\t') + '\n';
      });
    });
    return out;
  }
  return null;
}
function projectContext(p) {
  var res = { text: null, pdfs: [] };
  if (!p || p.id === 'general') return res;
  var t = '[프로젝트: ' + p.name + ']\n';
  if (p.instructions) t += '프로젝트 지침:\n' + p.instructions + '\n';
  var budget = 150000;
  (p.files || []).forEach(function (f) {
    if (budget <= 0) return;
    var nm = f.replace(/^.*\//, '');
    if (!$.NSFileManager.defaultManager.fileExistsAtPath(f)) { t += '\n<자료 이름="' + nm + '">(파일을 찾을 수 없음)</자료>\n'; return; }
    if (/\.pdf$/i.test(f)) { if (res.pdfs.length < 5) res.pdfs.push(f); return; }
    var x = fileText(f); if (x === null) return;
    if (x.length > budget) x = x.slice(0, budget) + '\n…(길어서 여기까지만)';
    budget -= x.length;
    t += '\n<자료 이름="' + nm + '">\n' + x + '\n</자료>\n';
  });
  res.text = t + '\n이 프로젝트 안에서 묻는 질문이야. 지침을 따르고, 자료에 있는 내용은 자료를 근거로 대답해.';
  return res;
}

// 메뉴 동작
function switchProject(id) {
  cfg.project = id; saveCfg(); syncMenu();
  var p = curProject();
  sayText(p.id === 'general' ? '일반 대화로 돌아왔어!' : "'" + p.name + "' 프로젝트로 왔어. " + (p.files.length ? '자료 ' + p.files.length + '개 보고 대답할게.' : '뭐든 물어봐!'));
}
function dlg(text, def, buttons, title) {
  return SA.displayDialog(text, { defaultAnswer: def || '', buttons: buttons || ['취소', '확인'], defaultButton: (buttons || ['취소', '확인']).slice(-1)[0], cancelButton: '취소', withTitle: title || '대박 · 프로젝트' });
}
function pickFiles() {
  try {
    var r = SA.chooseFile({ withPrompt: '프로젝트 자료 파일을 고르세요 (txt·md·csv·docx·xlsx·pdf 등, 여러 개 가능)', multipleSelectionsAllowed: true });
    return (Array.isArray(r) ? r : [r]).map(function (x) { return String(x); });
  } catch (e) { return []; }
}
function newProject() {
  app.activateIgnoringOtherApps(true);
  try {
    var name = String(dlg('새 프로젝트 이름 (예: 현장, 위험성평가, 장비 제원)').textReturned).trim();
    if (!name) return;
    var ins = String(dlg('지침 — 이 프로젝트에서 대박이가 어떻게 대답할지 (비워 둬도 돼요)', '', ['취소', '다음']).textReturned).trim();
    var p = { id: Math.random().toString(36).slice(2, 10), name: name, instructions: ins, files: [], history: [] };
    try { dlg('자료 파일을 넣을까요? (나중에 우클릭 → 프로젝트 → 자료 추가로도 넣을 수 있어요)', '', ['취소', '파일 고르기']); p.files = pickFiles(); } catch (e2) { }
    projects.push(p); saveProjects();
    cfg.project = p.id; saveCfg(); syncMenu();
    sayText("'" + name + "' 프로젝트 만들었어! 이제 여기서 물어보면 " + (p.files.length ? '자료 ' + p.files.length + '개 보고 ' : '') + '대답할게.');
  } catch (e) { }
}
function editInstructions() {
  var p = curProject(); if (p.id === 'general') return;
  app.activateIgnoringOtherApps(true);
  try { p.instructions = String(dlg("'" + p.name + "' 프로젝트 지침", p.instructions, ['취소', '저장']).textReturned).trim(); saveProjects(); sayText('지침 바꿨어!'); } catch (e) { }
}
function addFiles() {
  var p = curProject(); if (p.id === 'general') return;
  app.activateIgnoringOtherApps(true);
  var f = pickFiles(); if (!f.length) return;
  f.forEach(function (x) { if (p.files.indexOf(x) < 0) p.files.push(x); });
  saveProjects(); sayText('자료 ' + f.length + '개 넣었어! 이제 ' + p.files.length + '개 보고 대답할게.');
}
function clearFiles() {
  var p = curProject(); if (p.id === 'general') return;
  p.files = []; saveProjects(); sayText('자료 목록 비웠어. (파일 자체는 그대로야)');
}
function deleteProject() {
  var p = curProject(); if (p.id === 'general') return;
  app.activateIgnoringOtherApps(true);
  try {
    dlg("'" + p.name + "' 프로젝트를 지울까요?\n대화 기록도 함께 지워져요. (자료 파일 자체는 그대로 남아요)", null, ['취소', '지우기']);
  } catch (e) { return; }
  projects = projects.filter(function (x) { return x.id !== p.id; }); saveProjects();
  cfg.project = 'general'; saveCfg(); syncMenu();
  sayText("'" + p.name + "' 프로젝트 지웠어. 일반 대화로 돌아왔어.");
}
function newChat() { var p = curProject(); p.history = []; saveProjects(); try { chatLog = []; chatThinking = null; renderChat(); } catch (e) { } sayText('새 대화 시작! 앞에 나눈 얘기는 잊었어.'); }

syncMenu();
if (!cfg.top) setTop(false);
var timer = $.NSTimer.timerWithTimeIntervalTargetSelectorUserInfoRepeats(0.033, handler, 'tick:', null, true);
$.NSRunLoop.currentRunLoop.addTimerForMode(timer, $.NSRunLoopCommonModes);
if (cfg.lastVersion !== VERSION) { cfg.lastVersion = VERSION; cfg.justInstalled = false; saveCfg(); sayText('대박 ' + VERSION + '! 새 기능: ' + hotkeyName() + ' 누르면 바로 검색창이 떠. 우클릭 → 검색창 단축키에서 바꿀 수 있어.'); }
else if (cfg.sleep) { }
else if (cfg.on && !cfg.id && (cfg.mail || cfg.cal)) sayText("네이버 메일 알림은 휴대폰·브라우저 알림으로 받고 있어. 더 확실하게 받으려면 우클릭 → 메일 알림 연결!");
else say('hello');
log('ui ready');
app.run;
}
try { hyeminMain(); }
catch (err) {
  var A = Application.currentApplication(); A.includeStandardAdditions = true;
  var msg = String(err) + (err && err.line ? ' (줄 ' + err.line + ')' : '');
  try { A.doShellScript("echo \"$(date) CRASH: \"" + JSON.stringify(msg).replace(/[$`]/g, '') + " >> ~/Library/Logs/Hyemin.log"); } catch (e2) { }
  try { A.displayDialog('혜민이 켜지다가 문제가 생겼어요.\n\n' + msg + '\n\n이 내용을 Claude에게 알려 주세요.', { buttons: ['확인'], defaultButton: '확인', withTitle: '혜민 ' + '오류', withIcon: 'caution' }); } catch (e3) { }
}
