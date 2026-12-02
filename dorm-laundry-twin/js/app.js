/* 宿舍洗衣機即時監控系統（數位孿生模擬版）— Vanilla JS，無外部依賴 */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const K = 'dlt_state_v1', EK = 'dlt_events_v1', PK = 'dlt_prefs_v1', LK = 'dlt_leader', PW = '1234', M = 6e4;
const MODES = { std: { n: '標準洗滌', w: 8, r: 16, s: 16 }, fast: { n: '快速洗滌', w: 7, r: 10, s: 8 }, big: { n: '大件／被單', w: 15, r: 22, s: 18 } };
const ST = { IDLE: '閒置中', WASHING: '洗滌中', RINSING: '洗清中', SPINNING: '脫水中', WAITING: '等待完成判定', COMPLETED: '待領取', ERROR: '異常警告' };
const HOURS = [1, 0, 0, 0, 0, 1, 2, 4, 6, 4, 3, 3, 6, 7, 4, 3, 4, 5, 7, 10, 12, 11, 7, 3];
const tot = k => MODES[k].w + MODES[k].r + MODES[k].s;
const rnd = (a, b) => a + Math.random() * (b - a);
const me = Math.random().toString(36).slice(2);
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
let uid = localStorage.getItem('dlt_uid') || 'U-' + Math.random().toString(36).slice(2, 6);
try { localStorage.setItem('dlt_uid', uid); } catch (e) {}
let S, E = [], P = ls.get(PK) || { n: {} }, seen = 0, sel = 'WM-01', flt = 'all', cnt = 0;
let admin = sessionStorage.getItem('dlt_admin') === '1';
let bc = null; try { bc = new BroadcastChannel('dlt'); } catch (e) {}

/* ---------- 事件紀錄 ---------- */
function log(id, type, desc) { E.unshift({ i: Date.now() * 1000 + (cnt++ % 1000), t: Date.now(), id, type, desc }); E.length = Math.min(E.length, 150); }

/* ---------- 設備資料 ---------- */
const mk = (id, o) => Object.assign({ id, floor: +id.slice(-2) < 4 ? '1F 男宿' : '2F 女宿', s: 'IDLE', mode: 'std', start: 0, end: 0, vib: .05, pow: 0, auto: true, resv: null, q: [], doneAt: 0, pickAt: 0, next: 0, stage: '', stableAt: 0, errPrev: 'IDLE', errRem: 0 }, o || {});
const stage = (m, n) => { const o = MODES[m.mode], e = (n - m.start) / M; return e < o.w ? 'WASHING' : e < o.w + o.r ? 'RINSING' : 'SPINNING'; };
const disp = (m, n) => m.s === 'RUN' ? stage(m, n) : { IDLE: 'IDLE', WAIT: 'WAITING', DONE: 'COMPLETED', ERR: 'ERROR' }[m.s];
function demo() {
  const n = Date.now(), run = (mode, el, vib, pow) => ({ s: 'RUN', mode, start: n - el * M, end: n - el * M + tot(mode) * M, vib, pow });
  const d = { rev: 1, m: [
    mk('WM-01', Object.assign(run('std', 3, .6, 180), { q: ['U-demo'] })),
    mk('WM-02', { s: 'DONE', doneAt: n - 14 * M, pickAt: n + 40 * M, start: n - 54 * M, end: n - 14 * M }),
    mk('WM-03', { next: n + 25e3 }), mk('WM-04', run('std', 12, .5, 230)),
    mk('WM-05', { next: n + 70e3 }), mk('WM-06', run('fast', 19, 1.2, 650))] };
  d.m.forEach(m => { if (m.s === 'RUN') m.stage = stage(m, n); });
  return d;
}
function pull() { const s = ls.get(K); if (s && s.m && s.m.length === 6) S = s; const e = ls.get(EK); if (e) E = e; P = ls.get(PK) || P; }
function save() { ls.set(K, S); ls.set(EK, E); if (bc) bc.postMessage(1); }

/* ---------- 狀態機與感測器 ---------- */
function start(m, mode) { const n = Date.now(); m.mode = mode; m.start = n; m.end = n + tot(mode) * M; m.s = 'RUN'; m.stage = 'WASHING'; m.vib = .6; m.pow = 180; m.resv = null; m.q.shift(); log(m.id, '洗衣啟動', MODES[mode].n + '，共 ' + tot(mode) + ' 分鐘'); }
function done(m, n) { m.s = 'DONE'; m.doneAt = n; m.pickAt = n + rnd(2, 14) * M; m.vib = .05; m.pow = 0; m.stableAt = 0; log(m.id, '洗衣完成', MODES[m.mode].n + '完成，請取回衣物'); }
function idleM(m, quiet) { m.s = 'IDLE'; m.start = m.end = 0; m.vib = .05; m.pow = 0; m.stableAt = 0; m.next = Date.now() + rnd(20, 90) * 1000; if (!quiet) log(m.id, '領取衣物', '衣物已取走，機台恢復閒置'); }
function goErr(m, n) { m.errPrev = m.s === 'RUN' ? 'RUN' : m.s === 'WAIT' ? 'WAIT' : 'IDLE'; m.errRem = Math.max(0, m.end - n); m.s = 'ERR'; m.pow = 0; log(m.id, '震動異常', '震動 ' + m.vib.toFixed(2) + 'g 超過 2.00g，設備已停機'); }
const guard = (m, n) => { if ((m.s === 'RUN' || m.s === 'WAIT') && m.vib > 2) { goErr(m, n); return true; } return false; };
function clr(m) { const n = Date.now(); m.vib = .3;
  if (m.errPrev === 'RUN') { m.s = 'RUN'; m.end = n + m.errRem; m.start = m.end - tot(m.mode) * M; m.vib = .8; m.pow = 200; }
  else if (m.errPrev === 'WAIT') { m.s = 'WAIT'; m.stableAt = 0; } else idleM(m, true);
  log(m.id, '異常排除', '管理者已排除異常警告'); }
function setSt(m, s) { const n = Date.now(), o = MODES[m.mode];
  if (s === 'IDLE') idleM(m, true);
  else if (s === 'WASHING' || s === 'RINSING' || s === 'SPINNING') { const off = s === 'WASHING' ? 0 : s === 'RINSING' ? o.w : o.w + o.r; m.start = n - off * M - 1000; m.end = m.start + tot(m.mode) * M; m.s = 'RUN'; m.stage = s; m.resv = null; m.vib = s === 'SPINNING' ? 1.2 : .6; m.pow = s === 'SPINNING' ? 650 : s === 'RINSING' ? 230 : 180; }
  else if (s === 'WAITING') { m.s = 'WAIT'; m.stableAt = 0; m.vib = Math.max(m.vib, .5); }
  else if (s === 'COMPLETED') { done(m, n); return; }
  else if (s === 'ERROR') { if (m.s !== 'ERR') { m.vib = 2.2; goErr(m, n); } return; }
  log(m.id, '狀態變更', '管理者手動切換為' + ST[s]); }
function sense(m, st, n) { // 感測器隨階段變化，脫水接近結束時震動漸降
  let tv = st === 'WASHING' ? .6 : st === 'RINSING' ? .5 : 1.2, tp = st === 'WASHING' ? 180 : st === 'RINSING' ? 230 : 650;
  if (st === 'SPINNING' && m.end - n < 15000) tv = .05;
  m.vib = Math.max(.03, m.vib + (tv - m.vib) * .35 + rnd(-.04, .04)); m.pow = Math.max(0, m.pow + (tp - m.pow) * .35 + rnd(-12, 12)); }

/* ---------- 自動模擬引擎（僅處理 autoManaged=true 的感測器與流程） ---------- */
function sim() { const n = Date.now();
  S.m.forEach(m => {
    if (m.resv && n >= m.resv.until) { m.resv = null; log(m.id, '預約逾時', '預約保留已逾時，機台已釋放'); }
    if (guard(m, n)) return;
    if (m.s === 'RUN') { const st = stage(m, n);
      if (st !== m.stage) { m.stage = st; log(m.id, '階段改變', '進入' + ST[st]); }
      if (m.auto) sense(m, st, n);
      if (n >= m.end) { m.s = 'WAIT'; m.stableAt = 0; log(m.id, '階段改變', '洗衣時間結束，等待震動穩定'); } }
    else if (m.s === 'WAIT') { // 感測器完成判定：震動 <0.10g 連續 5 秒
      if (m.auto) { m.vib = Math.max(.04, m.vib * .72); m.pow = m.pow * .6; }
      if (m.vib < .1) { if (!m.stableAt) m.stableAt = n; else if (n - m.stableAt >= 5000) done(m, n); } else m.stableAt = 0; }
    else if (m.s === 'DONE') { if (m.auto && n >= m.pickAt) idleM(m); }
    else if (m.s === 'IDLE' && m.auto) { m.vib = .05 + Math.random() * .03; m.pow = Math.random() * 3;
      if (!m.next) m.next = n + rnd(15, 60) * 1000; else if (n >= m.next && !m.resv) start(m, ['std', 'fast', 'big'][Math.floor(Math.random() * 3)]); }
  }); }

/* ---------- 跨分頁：只有一個分頁擔任模擬主控 ---------- */
function leader() { try { const n = Date.now(), l = JSON.parse(localStorage.getItem(LK) || 'null');
  if (!l || l.id === me || n - l.t > 3000) { localStorage.setItem(LK, JSON.stringify({ id: me, t: n })); return true; } } catch (e) { return true; } return false; }

/* ---------- 通知 ---------- */
function toast(t) { const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => el.style.display = 'none', 3500); }
function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.setValueAtTime(.15, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .6); o.start(); o.stop(c.currentTime + .6); } catch (e) {} }
function chk() { let mx = seen; // 依事件編號去重，避免同步造成重複通知
  E.slice().reverse().forEach(e => { if (e.i > seen && e.type === '洗衣完成' && P.n[e.id]) { toast(e.id + ' 洗衣完成'); beep();
    if ('Notification' in window && Notification.permission === 'granted') try { new Notification(e.id + ' 洗衣完成', { body: '請儘速取回衣物' }); } catch (x) {} }
    mx = Math.max(mx, e.i); }); seen = mx; }
function setNote(id, on) { P.n[id] = on; ls.set(PK, P);
  if (on && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(p => toast(p === 'granted' ? '已允許桌面通知' : '未允許桌面通知，僅提供提示音與頁面訊息'));
  else if (on && !('Notification' in window)) toast('此瀏覽器不支援桌面通知'); }

/* ---------- 畫面 ---------- */
const mmss = ms => { ms = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(ms / 60)).padStart(2, '0') + ':' + String(ms % 60).padStart(2, '0'); };
const fdt = t => new Date(t).toLocaleString('zh-TW', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function card(m, n) {
  const d = disp(m, n), o = MODES[m.mode], late = m.s === 'DONE' && n - m.doneAt > 10 * M;
  let rem = '--:--', tp = 0, sp = 0, sn = '—', note = '';
  if (m.s === 'RUN') { const T = tot(m.mode), el = (n - m.start) / M, b = d === 'WASHING' ? [0, o.w] : d === 'RINSING' ? [o.w, o.w + o.r] : [o.w + o.r, T];
    rem = mmss(m.end - n); tp = Math.min(100, el / T * 100); sp = Math.min(100, Math.max(0, (el - b[0]) / (b[1] - b[0]) * 100)); sn = ST[d]; }
  if (m.s === 'WAIT') { rem = '00:00'; tp = sp = 100; sn = '等待震動穩定'; note = '<p class="nt">等待震動穩定：需低於 0.10g 並連續 5 秒' + (m.stableAt ? '（已穩定 ' + Math.min(5, Math.floor((n - m.stableAt) / 1000)) + '/5 秒）' : '') + '</p>'; }
  if (m.s === 'DONE') { tp = sp = 100; sn = '洗衣完成'; const w = Math.floor((n - m.doneAt) / M);
    note = late ? '<p class="nt er">已等候 ' + w + ' 分鐘。洗衣已完成，請儘速取回衣物。若長時間未領取，建議請舍監／管理員協助移至暫放籃。</p>' : '<p class="nt">已完成 ' + w + ' 分鐘，請取回衣物。</p>'; }
  if (m.s === 'ERR') note = '<p class="nt er">震動值超過 2.00g（過震／失衡），設備已停機，請聯絡管理員。</p>';
  const mine = m.resv && m.resv.uid === uid, inq = m.q.includes(uid), id = 'data-id="' + m.id + '"';
  const qb = '<button data-a="q" ' + id + '>' + (inq ? '離開候位' : '加入候位') + '</button>';
  let rs = qb;
  if (m.s === 'IDLE') rs = !m.resv ? '<button data-a="resv" ' + id + '>預約保留</button>' : mine ? '<span class="tag">預約保留中 ' + mmss(m.resv.until - n) + '</span><button data-a="cresv" ' + id + '>取消預約</button>' : '<span class="tag">已被預約 ' + mmss(m.resv.until - n) + '</span>' + qb;
  return '<div class="card s-' + d + (late ? ' late' : '') + '"><div class="ch"><div><b>' + m.id + '</b><small>' + m.floor + (m.auto ? '' : '　人工接管中') + '</small></div><span class="badge">' + ST[d] + ' ' + d + '</span></div>' +
    '<div class="rem">' + rem + '</div><div class="pg" title="整體進度"><i style="width:' + tp + '%"></i></div>' +
    '<div class="kv"><span>洗衣模式</span><b>' + (m.start ? o.n : '—') + '</b><span>目前階段</span><b>' + sn + '</b><span>階段進度</span><b>' + Math.round(sp) + '%</b><span>震動</span><b>' + m.vib.toFixed(2) + ' g</b><span>功率</span><b>' + Math.round(m.pow) + ' W</b><span>候位</span><b>' + m.q.length + ' 人（模擬）</b></div>' + note +
    '<div class="ft">' + rs + '<label style="margin-left:auto"><input type="checkbox" data-a="nt" ' + id + (P.n[m.id] ? ' checked' : '') + '> 完成通知</label></div></div>';
}
function evTable(k) { if (!E.length) return '<p class="mu" style="padding:12px">目前沒有事件紀錄。</p>';
  return '<table><tr><th>日期時間</th><th>設備</th><th>事件類型</th><th>事件描述</th></tr>' + E.slice(0, k).map(e => '<tr><td>' + fdt(e.t) + '</td><td>' + e.id + '</td><td>' + e.type + '</td><td>' + e.desc + '</td></tr>').join('') + '</table>'; }
function liveTxt(m, n) { const d = disp(m, n); return ST[d] + '｜剩餘 ' + (m.s === 'RUN' ? mmss(m.end - n) : '--:--') + '｜' + m.vib.toFixed(2) + ' g｜' + Math.round(m.pow) + ' W｜' + (m.auto ? '自動模擬' : '人工接管'); }
function render() { const n = Date.now(), c = { u: 0, i: 0, d: 0, e: 0 };
  S.m.forEach(m => { if (m.s === 'RUN' || m.s === 'WAIT') c.u++; else if (m.s === 'IDLE') c.i++; else if (m.s === 'DONE') c.d++; else c.e++; });
  $('#stats').innerHTML = '<div><b>' + c.u + '</b><span>使用中</span></div><div><b>' + c.i + '</b><span>閒置</span></div><div><b>' + c.d + '</b><span>待領取</span></div><div><b>' + c.e + '</b><span>異常</span></div>';
  $('#grid').innerHTML = S.m.filter(m => flt === 'all' || m.floor.startsWith(flt)).map(m => card(m, n)).join('');
  document.querySelectorAll('#flt button').forEach(b => b.classList.toggle('on', b.dataset.v === flt));
  $('#evs').innerHTML = evTable(6); $('#evl').innerHTML = evTable(40);
  $('#upd').textContent = new Date(n).toLocaleTimeString('zh-TW', { hour12: false });
  const a = $('#alive'), m = S.m.find(x => x.id === sel); if (admin && a && m) a.textContent = liveTxt(m, n); }
function chart() { const mx = Math.max(...HOURS); $('#chart').innerHTML = HOURS.map((v, h) => '<div title="' + h + ':00　' + v + ' 次"><i class="' + (v >= 9 ? 'pk' : '') + '" style="height:' + v / mx * 85 + '%"></i><small>' + (h % 3 ? '' : String(h).padStart(2, '0')) + '</small></div>').join(''); }

/* ---------- 管理抽屜 ---------- */
function rAdm(soft) { const el = $('#adb'); if (soft && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
  if (!admin) { el.innerHTML = '<p class="mu">請輸入管理密碼。密碼僅為前端展示用的權限隔離，並非正式安全認證。</p><label for="pw">管理密碼</label><input id="pw" type="password" autocomplete="off"><div class="row"><button class="pri" data-a="login">解鎖</button></div><p id="pe" class="nt er" hidden>密碼錯誤</p>'; return; }
  const m = S.m.find(x => x.id === sel), d = disp(m, Date.now()), opt = (l, v) => l.map(x => '<option value="' + x[0] + '"' + (x[0] === v ? ' selected' : '') + '>' + x[1] + '</option>').join('');
  el.innerHTML = '<label for="asel">機台</label><select id="asel">' + opt(S.m.map(x => [x.id, x.id + '　' + x.floor]), sel) + '</select><div id="alive"></div>' +
    '<div class="row"><b>' + (m.auto ? '自動模擬中' : '人工接管中') + '</b><button data-a="ret"' + (m.auto ? ' disabled' : '') + '>交回自動管理</button></div>' +
    '<label for="ast">手動切換狀態</label><select id="ast">' + opt(Object.keys(ST).map(k => [k, ST[k] + ' ' + k]), d) + '</select>' +
    '<label for="amo">洗衣模式</label><select id="amo">' + opt(Object.keys(MODES).map(k => [k, MODES[k].n + '（' + tot(k) + ' 分）']), m.mode) + '</select>' +
    '<div class="row"><button data-a="start"' + (m.s === 'IDLE' ? '' : ' disabled') + '>啟動洗衣</button></div>' +
    '<label for="arem">剩餘時間（分鐘）</label><div class="row" style="margin:0"><input id="arem" type="number" min="0" max="' + tot(m.mode) + '" value="' + (m.s === 'RUN' ? Math.ceil((m.end - Date.now()) / M) : 0) + '" style="width:90px"><button data-a="setrem"' + (m.s === 'RUN' ? '' : ' disabled') + '>套用</button></div>' +
    '<label for="avib">震動：<output id="ovib">' + m.vib.toFixed(2) + '</output> g（0.20 正常／0.80 運轉／2.20 過震）</label><input id="avib" type="range" min="0" max="3" step="0.01" value="' + m.vib + '">' +
    '<label for="apow">功率：<output id="opow">' + Math.round(m.pow) + '</output> W</label><input id="apow" type="range" min="0" max="2500" step="10" value="' + Math.round(m.pow) + '">' +
    '<div class="row"><button data-a="v22">模擬過震（2.20g）</button><button data-a="clr"' + (m.s === 'ERR' ? '' : ' disabled') + '>排除異常</button><button data-a="fin">模擬洗衣完成</button><button data-a="pick">模擬取衣</button></div><hr>' +
    '<div class="row"><button class="dg" data-a="reset">還原 Demo 初始狀態</button><button data-a="wipe">完整清除測試資料</button><button data-a="logout">登出管理</button></div>'; render(); }
// 人工操作：該機台切為 autoManaged=false，其他機台不受影響
function act(id, fn, man, noAdm) { const m = S.m.find(x => x.id === id), n = Date.now();
  if (man && m.auto) { m.auto = false; log(id, '人工接管', '管理者接管，該機台停止自動模擬'); }
  fn(m); guard(m, n); save(); chk(); render(); if (!noAdm) rAdm(); }
function fresh(wipe) { S = demo(); E = []; if (!wipe) log('SYSTEM', '系統還原', '已還原 Demo 初始狀態'); save(); seen = E.reduce((a, e) => Math.max(a, e.i), 0); render(); rAdm(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id || sel, m = S.m.find(x => x.id === id), n = Date.now(), after = () => { save(); render(); };
  switch (a) {
    case 'f': flt = b.dataset.v; render(); break;
    case 'nt': setNote(id, b.checked); render(); break;
    case 'resv': if (m.s === 'IDLE' && !m.resv) { m.resv = { uid, until: n + 5 * M }; log(id, '預約', '模擬使用者預約保留 5 分鐘'); after(); } break;
    case 'cresv': m.resv = null; log(id, '取消預約', '模擬使用者取消預約'); after(); break;
    case 'q': { const i = m.q.indexOf(uid); if (i < 0) { m.q.push(uid); log(id, '加入候位', '模擬使用者加入候位（共 ' + m.q.length + ' 人）'); } else { m.q.splice(i, 1); log(id, '離開候位', '模擬使用者離開候位'); } after(); break; }
    case 'login': if ($('#pw').value === PW) { admin = true; sessionStorage.setItem('dlt_admin', '1'); rAdm(); } else $('#pe').hidden = false; break;
    case 'logout': admin = false; sessionStorage.removeItem('dlt_admin'); rAdm(); break;
    case 'ret': act(id, x => { x.auto = true; x.next = 0; x.pickAt = Date.now() + rnd(1, 3) * M; log(id, '交回自動管理', '恢復自動模擬'); }, false); break;
    case 'start': act(id, x => { if (x.s === 'IDLE') start(x, $('#amo').value); }, true); break;
    case 'setrem': act(id, x => { if (x.s === 'RUN') { x.end = n + Math.min(+$('#arem').value || 0, tot(x.mode)) * M; x.start = x.end - tot(x.mode) * M; log(id, '狀態變更', '管理者修改剩餘時間'); } }, true); break;
    case 'v22': act(id, x => { x.vib = 2.2; log(id, '狀態變更', '管理者模擬過震與失衡（2.20g）'); }, true); break;
    case 'clr': act(id, clr, true); break;
    case 'fin': act(id, x => done(x, n), true); break;
    case 'pick': act(id, x => idleM(x), true); break;
    case 'reset': if (confirm('確定要還原 Demo 初始狀態？事件紀錄、預約與排隊都會重置（通知偏好保留）。')) fresh(false); break;
    case 'wipe': if (confirm('確定要完整清除測試資料？此操作無法復原。')) fresh(true); break;
  } });
$('#drawer').addEventListener('change', e => { const t = e.target;
  if (t.id === 'asel') { sel = t.value; rAdm(); }
  else if (t.id === 'ast') act(sel, m => setSt(m, t.value), true);
  else if (t.id === 'amo') act(sel, m => { m.mode = t.value; if (m.s === 'RUN') m.end = m.start + tot(m.mode) * M; log(sel, '狀態變更', '管理者切換洗衣模式為' + MODES[t.value].n); }, true); });
$('#drawer').addEventListener('input', e => { const t = e.target;
  if (t.id === 'avib' || t.id === 'apow') { act(sel, m => { if (t.id === 'avib') m.vib = +t.value; else m.pow = +t.value; }, true, true); $('#ovib').textContent = (+$('#avib').value).toFixed(2); $('#opow').textContent = $('#apow').value; } });
$('#drawer').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pw') document.querySelector('[data-a=login]').click(); });
$('#openAdm').onclick = () => { $('#drawer').classList.add('open'); rAdm(); };
$('#closeAdm').onclick = () => $('#drawer').classList.remove('open');

/* ---------- 同步與啟動 ---------- */
const sync = () => { pull(); chk(); render(); rAdm(true); };
if (bc) bc.onmessage = sync;
addEventListener('storage', e => { if (e.key === K || e.key === EK) sync(); });
function tick() { try { if (leader()) { pull(); sim(); save(); } chk(); render(); } catch (e) { console.error(e); } }
pull(); if (!S) { S = demo(); log('SYSTEM', '系統初始化', '首次開啟，已建立展示資料'); save(); }
seen = E.reduce((a, e) => Math.max(a, e.i), 0); // 載入時不補發舊通知
chart(); render(); setInterval(tick, 1000);
})();
