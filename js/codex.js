// 도감 상태 모듈(DESIGN-140-CODEX.md 2, 4, 6, 7장). 해제 비트 128개를 들고, 읽기, 쓰기, 단계 계산, 소급 해제를 맡는다.
// 판 상태(g)를 직접 읽지 않는다. 판 쪽 관찰 코드(C3의 codex-watch.js)가 mark, markKill을 부른다.
// 난수를 쓰지 않는다(판 난수와 연출 난수를 모두 부르지 않는다). 로딩 때 부수 효과가 없고, LW.codex.init()이 저장소를 읽는다.
//
// 저장 형식: { v: 2, bits: '<16진수 32자>', seen: '<16진수 32자>', retro: 0|1 }
//   비트 n은 n번째 16진수 자리(n >> 2)의 (n & 3)번째 비트(값 1 << (n & 3))다. 비트 0은 첫 글자의 1, 비트 3은 첫 글자의 8, 비트 4는 둘째 글자의 1이다.
//   32자보다 긴 값은 32자 뒤를 그대로 보존한다(나중 버전이 비트를 더해도 지우지 않는다). 짧으면 모자란 자리를 0으로 읽는다.
//   seen에 없고 bits에 있는 비트가 "새" 항목이다(fresh).
// 기록, 해금 판정, 저장소는 deps로 받는다. R4에서 공장 함수로 바꾸기 쉽게 createCodex(deps)로 만들었다.
//   deps: data(LW.CODEX), evolutions(LW.EVOLUTIONS), characters(LW.CHARACTERS), waves(LW.WAVES), events(LW.EVENTS),
//         storage { load(), save(obj) }, records()(bestTime 초, wins, runs, fullDawns), charUnlocked(id)
(function () {
  const HEX = '0123456789abcdef';
  const MAX_RUN_TOASTS = 4;      // 한 판에 알리는 도감 알림 수
  const QMASK = 7;               // 알림 대기열 8칸

  function createCodex(deps) {
    const D = deps.data, BITS = D.BITS, DIGITS = BITS >> 2;
    const EVO = deps.evolutions, CHARS = deps.characters;
    const have = new Uint8Array(BITS);     // 열린 비트
    const fresh = new Uint8Array(BITS);    // 열렸지만 아직 안 본 비트
    const queue = new Int16Array(QMASK + 1);
    let qHead = 0, qLen = 0;
    let tailBits = '', tailSeen = '';      // 128비트 뒤의 모르는 비트(16진수 글자)
    let loaded = false, dirty = false, retroDone = false;
    let recording = false, ended = false, runNew = 0, runToasts = 0;
    const runOpen = new Uint8Array(BITS);  // 이번 판에 처음 열린 비트(결과 화면의 새 도감 줄용)

    // ----- 표(만들기만 하고 바꾸지 않는다) -----
    const bitOf = function (group, ref, second) {
      const e = D.BY_ID[group + '_' + ref];
      if (!e) return -1;
      return second ? e.bit2 : e.bit;
    };
    const evoReveal = [], evoDone = [], evoWeapon = [];
    let i;
    for (i = 0; i < EVO.length; i++) {
      evoReveal.push(bitOf('evo', EVO[i].id, false));
      evoDone.push(bitOf('evo', EVO[i].id, true));
      evoWeapon.push(bitOf('weapon', EVO[i].weapon, false));
    }
    const bossIds = [], bossMeet = [], bossKill = [];
    const KILL_BIT = Object.create(null);  // 적 id 하나로 처치 비트를 찾는다(일반 적과 보스)
    const dawnBit = Object.create(null);
    const secEntries = [];
    for (i = 0; i < D.SECTIONS.length; i++) secEntries.push([]);
    for (i = 0; i < D.ENTRIES.length; i++) {
      const e = D.ENTRIES[i];
      secEntries[e.sec].push(e);
      if (e.group === 'enemy') KILL_BIT[e.ref] = e.bit;
      else if (e.group === 'boss') { bossIds.push(e.ref); bossMeet.push(e.bit); bossKill.push(e.bit2); KILL_BIT[e.ref] = e.bit2; }
      else if (e.group === 'char') dawnBit[e.ref] = e.bit;
    }
    // 판 중에 알릴 비트의 문구. 로딩 때 한 번 만든다(판 중 문자열 결합 없음).
    const toastText = [];
    for (i = 0; i < BITS; i++) toastText.push('');
    for (i = 0; i < EVO.length; i++) {
      toastText[evoReveal[i]] = '도감: ' + EVO[i].name + ' 조합을 알아냈다';
      toastText[evoDone[i]] = '도감: ' + EVO[i].name + eulReul(EVO[i].name) + ' 기록했다';
    }
    const noteBit = [0];                   // 수첩 번호 1~10의 비트(0번 칸은 비움). 11번(그믐밤)은 evalNotes가 아니라 codex-watch가 연다.
    for (i = 1; i <= 11; i++) {
      const e = D.BY_ID['note_' + i];
      if (i <= 10) noteBit.push(e.bit);
      if (e.inRun) toastText[e.bit] = '도감: 수첩 "' + e.title + '"';
    }

    function eulReul(s) {
      const c = s.charCodeAt(s.length - 1) - 0xAC00;
      return c >= 0 && c < 11172 && c % 28 !== 0 ? '을' : '를';
    }
    function num(v) { return typeof v === 'number' && v > 0 ? v : 0; }
    function recs() {
      const r = deps.records ? deps.records() : null;
      return { bestTime: num(r && r.bestTime), wins: num(r && r.wins), runs: num(r && r.runs), fullDawns: num(r && r.fullDawns) };
    }

    // ----- 16진수 변환 -----
    // 글자열을 비트 배열에 읽는다. 16진수가 아니면 null, 맞으면 128비트 뒤의 글자열(없으면 '')을 돌려준다.
    function parseHex(s, arr) {
      if (typeof s !== 'string' || !/^[0-9a-fA-F]*$/.test(s)) return null;
      arr.fill(0);
      const n = Math.min(DIGITS, s.length);
      for (let d = 0; d < n; d++) {
        const v = parseInt(s.charAt(d), 16);
        for (let k = 0; k < 4; k++) arr[d * 4 + k] = (v >> k) & 1;
      }
      return s.length > DIGITS ? s.slice(DIGITS).toLowerCase() : '';
    }
    function toHex(arr, skipFresh) {
      let out = '';
      for (let d = 0; d < DIGITS; d++) {
        let v = 0;
        for (let k = 0; k < 4; k++) {
          const b = d * 4 + k;
          if (arr[b] && !(skipFresh && fresh[b])) v |= 1 << k;
        }
        out += HEX.charAt(v);
      }
      return out;
    }
    function orHex(a, b) {
      const n = Math.max(a.length, b.length);
      let out = '';
      for (let d = 0; d < n; d++) {
        const x = d < a.length ? parseInt(a.charAt(d), 16) : 0;
        const y = d < b.length ? parseInt(b.charAt(d), 16) : 0;
        out += HEX.charAt(x | y);
      }
      return out;
    }

    // ----- 읽기와 쓰기 -----
    function init() {
      have.fill(0); fresh.fill(0);
      tailBits = ''; tailSeen = ''; retroDone = false; dirty = false;
      qHead = 0; qLen = 0;
      let o = null;
      try { o = deps.storage.load(); } catch (e) { o = null; }
      if (o && typeof o === 'object') {
        const seenArr = new Uint8Array(BITS);
        const t = parseHex(o.bits, have);
        if (t === null) have.fill(0);
        else {
          tailBits = t;
          const ts = parseHex(o.seen, seenArr);
          if (ts === null) seenArr.set(have);       // seen이 깨졌으면 모두 본 것으로 읽는다(점이 한꺼번에 뜨지 않게)
          else tailSeen = ts;
          for (let b = 0; b < BITS; b++) fresh[b] = have[b] && !seenArr[b] ? 1 : 0;
        }
        retroDone = o.retro === 1;
        // v2(1.4.1): 조합 공개는 그 판에서 직접 해 본 것만 남긴다. v1의 소급과 판 끝 보장으로 열린 공개는 한 번 닫는다(진화까지 한 조합은 그대로).
        if (o.v !== 2) {
          for (let i = 0; i < evoReveal.length; i++) if (have[evoReveal[i]] && !have[evoDone[i]]) { have[evoReveal[i]] = 0; fresh[evoReveal[i]] = 0; }
          dirty = true;
        }
      }
      loaded = true;
      if (!retroDone) retro(); else evalNotes(false);
      flush();
    }
    function ensure() { if (!loaded) init(); }
    function flush() {
      if (!loaded || !dirty) return false;
      const out = { v: 2, bits: toHex(have, false) + tailBits, seen: toHex(have, true) + tailSeen, retro: retroDone ? 1 : 0 };
      try { deps.storage.save(out); } catch (e) { /* 저장 실패는 다음 기회에 다시 쓴다 */ return false; }
      dirty = false;
      return true;
    }

    // ----- 해제 -----
    function setBit(bit, isFresh, count) {
      if (have[bit]) return false;
      have[bit] = 1; fresh[bit] = isFresh ? 1 : 0; dirty = true;
      if (count) { runNew++; runOpen[bit] = 1; }
      return true;
    }
    function pushToast(bit) {
      if (toastText[bit] === '' || runToasts >= MAX_RUN_TOASTS || qLen > QMASK) return;
      queue[(qHead + qLen) & QMASK] = bit;
      qLen++; runToasts++;
    }
    // 기록하는 판에서만 연다. 이미 열렸으면 아무것도 하지 않는다(판 중 한 줄 호출이므로 가볍게 둔다).
    function mark(bit) {
      if (!recording || have[bit] === 1 || bit < 0 || bit >= BITS) return false;
      setBit(bit, true, true);
      pushToast(bit);
      return true;
    }
    function markKill(id, boss) {
      const b = KILL_BIT[id];
      if (b !== undefined) mark(b);
    }
    function has(bit) { ensure(); return have[bit] === 1; }
    // 판 밖에서 비트를 연다(유물: 서버 장부의 가진 목록이 들어올 때 부른다). 새 항목으로 두고 결과 화면의 새 도감 줄에는 세지 않는다.
    // 저장은 flush가 한다. 새로 열렸으면 true.
    function unlock(bit) {
      ensure();
      if (!(bit >= 0 && bit < BITS)) return false;
      return setBit(bit, true, false);
    }

    // ----- 단계 -----
    // 진화: 0 잠김, 1 실마리(기반 무기를 얻음), 2 조합 공개, 3 완전 공개(달성). i는 LW.EVOLUTIONS의 번호.
    function evoStage(i) {
      ensure();
      if (have[evoDone[i]]) return 3;
      if (have[evoReveal[i]]) return 2;
      return have[evoWeapon[i]] ? 1 : 0;
    }
    // 보스: 0 잠김, 1 만남, 2 처치. i는 colossus, queen, last 순서.
    function bossStage(i) {
      ensure();
      if (have[bossKill[i]]) return 2;
      return have[bossMeet[i]] ? 1 : 0;
    }

    // ----- 판 시작과 끝 -----
    // on은 이 판을 기록하는지(시험 매개변수와 자동 검사가 아님). 꺼져 있으면 이 판 동안 아무것도 바뀌지 않는다.
    function beginRun(charId, on) {
      ensure();
      recording = !!on; ended = false; runNew = 0; runToasts = 0; qHead = 0; qLen = 0; runOpen.fill(0);
      if (!recording) return;
      setBit(bitOf('road', 'lantern', false), true, true);
      setBit(bitOf('road', 'gem', false), true, true);
    }
    // 판 끝. 1.4.1부터 조합을 공짜로 열어 주는 판 끝 보장은 없다(조합은 그 판에서 무기와 짝 패시브를 함께 갖거나 무기 Lv6일 때만 열린다).
    // 타이틀로 나간 판은 부르지 않는다.
    function endRun(charId, won) {
      if (!recording) return;
      recording = false; ended = true;
      if (won && dawnBit[charId] !== undefined) setBit(dawnBit[charId], true, true);
      evalNotes(false);
      flush();
    }

    // ----- 수첩 -----
    // 기록에서 계산하는 수첩(1, 5, 8, 9, 10)과 다른 비트에서 파생되는 수첩(2, 3, 4, 6, 7)을 평가한다. quiet이면 본 것으로 연다(소급).
    function evalNotes(quiet) {
      ensure();
      const r = recs();
      let anyEvo = false, allChars = true, k;
      for (k = 0; k < evoDone.length; k++) if (have[evoDone[k]]) anyEvo = true;
      for (k = 0; k < CHARS.length; k++) if (!deps.charUnlocked(CHARS[k].id)) allChars = false;
      const ok = [false,
        r.runs >= 1 || ended,
        have[bitOf('road', 'brazier', false)] === 1,
        have[KILL_BIT.thief] === 1,
        have[KILL_BIT.colossus] === 1,
        !!deps.charUnlocked('hanui'),
        anyEvo,
        have[KILL_BIT.queen] === 1,
        r.wins >= 1,
        allChars,
        r.fullDawns >= 1];
      let n = 0;
      for (k = 1; k <= 10; k++) {
        if (!ok[k] || !setBit(noteBit[k], !quiet, !quiet)) continue;
        n++;
        if (!quiet && recording) pushToast(noteBit[k]);
      }
      return n;
    }

    // ----- 소급 해제(6.3) -----
    // 도감이 생기기 전의 기록(판 수, 최고 생존 시간, 완주, 완전한 새벽)으로 한 번 연다. 두 번째부터는 아무것도 하지 않는다.
    // 소급으로 연 것은 본 것으로 넣는다. 조합 공개는 소급하지 않는다(1.4.1).
    function retro() {
      ensure();
      if (retroDone) return false;
      const r = recs();
      const open = function (bit) { setBit(bit, false, false); };
      let k;
      if (r.runs >= 1) {
        open(bitOf('road', 'lantern', false));
        open(bitOf('road', 'gem', false));
        open(bitOf('weapon', 'ember', false));
        open(KILL_BIT.mite);
      }
      if (r.runs >= 5) {
        for (k = 0; k < D.ENTRIES.length; k++) {
          const e = D.ENTRIES[k];
          if (e.group === 'weapon' || e.group === 'passive') open(e.bit);
        }
        const rd = ['chest', 'candle', 'oil', 'bell', 'light'];
        for (k = 0; k < rd.length; k++) open(bitOf('road', rd[k], false));
      }
      // 적이 처음 나오는 시각(waves의 가중치가 처음 생기는 구간, events의 elite, swarm, ring, boss)
      const first = Object.create(null), bossAt = Object.create(null);
      const waves = deps.waves || [], events = deps.events || [];
      const earlier = function (id, t) { if (first[id] === undefined || t < first[id]) first[id] = t; };
      for (k = 0; k < waves.length; k++) for (const id in waves[k].weights) earlier(id, waves[k].from);
      for (k = 0; k < events.length; k++) {
        const ev = events[k];
        if (ev.type === 'elite') earlier(ev.enemy, ev.t);
        else if (ev.type === 'swarm') earlier('crow', ev.t);
        else if (ev.type === 'ring') earlier('mite', ev.t);
        else if (ev.type === 'boss' && (bossAt[ev.id] === undefined || ev.t < bossAt[ev.id])) bossAt[ev.id] = ev.t;
      }
      for (const id in first) if (KILL_BIT[id] !== undefined && bossAt[id] === undefined && r.bestTime >= first[id] + 30) open(KILL_BIT[id]);
      for (k = 0; k < bossIds.length; k++) {
        const t = bossAt[bossIds[k]];
        if (t !== undefined && r.bestTime >= t + 1) open(bossMeet[k]);
      }
      if (r.fullDawns >= 1) {
        const last = bossIds.indexOf('last');
        open(bossMeet[last]);
        open(bossKill[last]);
      }
      evalNotes(true);
      retroDone = true; dirty = true;
      return true;
    }

    // 로그인으로 계정 기록이 들어온 뒤 소급 해제를 다시 돌린다(열린 비트는 그대로 두고 더 열 수 있는 것만 연다).
    // 도감을 쓰지 않는 실행(init 전)에서는 아무것도 하지 않는다. 바뀐 것이 없으면 저장하지 않는다.
    function retroAgain() {
      if (!loaded) return false;
      const was = dirty, n0 = countOpen();
      retroDone = false;
      retro();
      const more = countOpen() > n0;
      if (!more) dirty = was;
      flush();
      return more;
    }
    function countOpen() { let n = 0; for (let b = 0; b < BITS; b++) n += have[b]; return n; }

    // ----- 합치기(계정 동기화용, 6.4) -----
    // 받은 16진수 값을 OR로 합친다. 새로 열린 비트는 이 기기에서 처음 보는 것이므로 새 항목으로 둔다. 새로 열린 비트 수를 돌려준다.
    function merge(hex) {
      ensure();
      if (typeof hex !== 'string' || !/^[0-9a-fA-F]*$/.test(hex)) return 0;
      const tmp = new Uint8Array(BITS);
      const t = parseHex(hex, tmp);
      let n = 0;
      for (let b = 0; b < BITS; b++) if (tmp[b] && setBit(b, true, false)) n++;
      if (t.length > 0) { const o = orHex(tailBits, t); if (o !== tailBits) { tailBits = o; dirty = true; } }
      return n;
    }
    // 올릴 값(16진수 문자열)
    function bitsHex() { ensure(); return toHex(have, false) + tailBits; }

    // ----- 새 표시 -----
    function entryBits(e, fn) {
      fn(e.bit);
      if (e.bit2 >= 0) fn(e.bit2);
    }
    function isFresh(entryId) {
      ensure();
      const e = D.BY_ID[entryId];
      return !!e && (fresh[e.bit] === 1 || (e.bit2 >= 0 && fresh[e.bit2] === 1));
    }
    // 새 항목 수. sec이 없으면 전체, 있으면 그 구획만 센다. 항목 하나는 한 번만 센다.
    function freshCount(sec) {
      ensure();
      let n = 0;
      for (let s = 0; s < secEntries.length; s++) {
        if (sec !== undefined && sec !== s) continue;
        for (let k = 0; k < secEntries[s].length; k++) {
          const e = secEntries[s][k];
          if (fresh[e.bit] === 1 || (e.bit2 >= 0 && fresh[e.bit2] === 1)) n++;
        }
      }
      return n;
    }
    // 구획(없으면 전체)의 새 표시를 모두 지우고 저장한다.
    function clearFresh(sec) {
      ensure();
      let ch = false;
      for (let s = 0; s < secEntries.length; s++) {
        if (sec !== undefined && sec !== s) continue;
        for (let k = 0; k < secEntries[s].length; k++) {
          entryBits(secEntries[s][k], function (b) { if (fresh[b]) { fresh[b] = 0; ch = true; } });
        }
      }
      if (ch) { dirty = true; flush(); }
      return ch;
    }

    // ----- 판 중 알림 -----
    // 대기열에서 문구 하나를 꺼낸다. 없으면 빈 문자열이다(할당 없음).
    function toastNext() {
      if (qLen === 0) return '';
      const bit = queue[qHead];
      qHead = (qHead + 1) & QMASK; qLen--;
      return toastText[bit];
    }

    return {
      init: init, flush: flush, has: has, unlock: unlock, mark: mark, markKill: markKill, bitOf: bitOf,
      evoStage: evoStage, bossStage: bossStage, beginRun: beginRun, endRun: endRun,
      evalNotes: evalNotes, retro: retro, retroAgain: retroAgain, merge: merge, bitsHex: bitsHex,
      isFresh: isFresh, freshCount: freshCount, clearFresh: clearFresh, toastNext: toastNext,
      runNew: function () { return runNew; },
      runBits: function () { return runOpen; },
      recording: function () { return recording; }
    };
  }

  // 해금 판정과 같은 방식으로 로컬 기록과 계정 기록 사본 중 큰 값을 쓴다
  function mergedRecords() {
    const r = LW.records, a = LW.account && LW.account.records ? LW.account.records() : null;
    const out = { bestTime: r.bestTime, wins: r.wins, runs: r.runs, fullDawns: r.fullDawns };
    if (a) {
      if (a.bestTimeMs / 1000 > out.bestTime) out.bestTime = a.bestTimeMs / 1000;
      if (a.wins > out.wins) out.wins = a.wins;
      if (a.runs > out.runs) out.runs = a.runs;
      if (a.fullDawns > out.fullDawns) out.fullDawns = a.fullDawns;
    }
    return out;
  }

  LW.createCodex = createCodex;
  LW.codex = createCodex({
    data: LW.CODEX, evolutions: LW.EVOLUTIONS, characters: LW.CHARACTERS, waves: LW.WAVES, events: LW.EVENTS,
    storage: { load: function () { return LW.storage.loadCodex(); }, save: function (o) { LW.storage.saveCodex(o); } },
    records: mergedRecords,
    charUnlocked: function (id) { return LW.charUnlocked(id); }
  });
})();
