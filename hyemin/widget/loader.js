// 대박이 위젯 — 이 코드는 그대로 두세요. 새 버전은 자동으로 받아요.
const U = 'https://raw.githubusercontent.com/yhm821600-web/-/hyemin-updates/hyemin/widget/daebak.js';
const fm = FileManager.local(), f = fm.joinPath(fm.documentsDirectory(), 'daebak-main.js');
let code = '';
try { const r = new Request(U); r.timeoutInterval = 10; const s = await r.loadString(); if (s.includes('DAEBAK_WIDGET')) { code = s; fm.writeString(f, s); } } catch (e) { }
if (!code && fm.fileExists(f)) code = fm.readString(f);
if (!code) throw new Error('인터넷에 연결한 뒤 다시 실행해 주세요.');
await new (Object.getPrototypeOf(async function () { }).constructor)(code)();
