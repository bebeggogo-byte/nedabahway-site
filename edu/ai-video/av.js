/* av.js — AI 그림 영상 교실 공용 모듈: Supabase RPC 호출, 수업 데이터(질문·고르기 카드), 한국어 조사 처리.
   라이브러리 없이 fetch 만 씁니다. */
window.AV = (function () {
  'use strict';
  var CFG = window.AV_CFG || { url: '', key: '' };
  var ready = !!(CFG.url && CFG.key);

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function rpc(fn, args) {
    if (!ready) return Promise.reject(new Error('not_configured'));
    return fetch(CFG.url.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'apikey': CFG.key, 'Authorization': 'Bearer ' + CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = t; }
        if (!r.ok) { var err = new Error((d && (d.message || d.hint)) || ('HTTP ' + r.status)); err.status = r.status; throw err; }
        return d;
      });
    });
  }

  // 사람이 읽을 수 있는 오류 문구
  function errText(e) {
    var m = String(e && e.message || e);
    if (m === 'not_configured') return '아직 서버 설정 전입니다. 선생님께 알려 주세요.';
    if (/class/.test(m) && !/full/.test(m)) return '학급 코드를 다시 확인해 주세요.';
    if (/closed/.test(m)) return '지금은 학급이 닫혀 있어요.';
    if (/pin/.test(m)) return 'PIN이 맞지 않습니다.';
    if (/media_type/.test(m)) return '사진이나 소리 파일만 올릴 수 있어요.';
    if (m === 'kind') return '서버 SQL이 최신이 아닙니다. SETUP-AIVIDEO.md 의 SQL을 다시 실행해 주세요.';
    if (/av_admin_submit/.test(m)) return '서버 SQL이 최신이 아닙니다. SETUP-AIVIDEO.md 의 SQL을 다시 실행해 주세요.';
    if (/class_full/.test(m)) return '학급 저장 공간이 가득 찼습니다.';
    if (/Failed to fetch|NetworkError/.test(m)) return '인터넷 연결을 확인해 주세요.';
    return '잠시 후 다시 해 주세요. (' + m + ')';
  }

  // 받침 유무로 조사 고르기: josa('코끼리', '이/가') → '코끼리가'
  function josa(word, pair) {
    var w = String(word || '').trim();
    if (!w) return '';
    var code = w.charCodeAt(w.length - 1);
    var p = pair.split('/');
    if (code < 0xAC00 || code > 0xD7A3) return w + p[1];
    var jong = (code - 0xAC00) % 28;
    if (pair === '으로/로') return w + (jong === 0 || jong === 8 ? '로' : '으로');
    return w + (jong ? p[0] : p[1]);
  }

  // ---------- 수업 데이터 ----------
  // 고르기는 한 질문에 3개 + "잘 모르겠어요" (저문해 학습자 설계 규칙)
  var STYLES = [
    { id: 'watercolor', label: '동화책 그림', en: 'soft watercolor picture-book illustration' },
    { id: 'toy', label: '말랑한 장난감', en: 'cute soft 3D toy figure, clay-like' },
    { id: 'sticker', label: '스티커', en: 'flat sticker illustration with thick white outline' }
  ];
  var MOTIONS = [
    { id: 'wave', label: '손 흔들기', en: 'gently waves hello and smiles' },
    { id: 'jump', label: '폴짝 뛰기', en: 'happily jumps up and down' },
    { id: 'dance', label: '춤추기', en: 'dances slowly and joyfully' }
  ];
  var PLACES = [
    { id: 'sea', label: '바다', en: 'by the calm blue sea of Jeju island' },
    { id: 'forest', label: '숲', en: 'in a quiet green forest' },
    { id: 'school', label: '학교', en: 'at a friendly school' }
  ];
  var GENRES = [
    { id: 'happy', label: '신나는 노래', en: 'upbeat cheerful children\'s pop, simple melody' },
    { id: 'calm', label: '잔잔한 노래', en: 'gentle acoustic lullaby, soft guitar' },
    { id: 'march', label: '씩씩한 노래', en: 'bright marching song with drums and claps' }
  ];
  var FEELINGS = [
    { id: 'happy', label: '신나요' }, { id: 'proud', label: '뿌듯해요' }, { id: 'calm', label: '편안해요' },
    { id: 'sad', label: '속상해요' }, { id: 'scared', label: '무서워요' }, { id: 'stuck', label: '답답해요' }
  ];
  var STORY_TYPES = [
    { id: 'friend', label: '친구 이야기', en: 'a warm story about friendship' },
    { id: 'adventure', label: '모험 이야기', en: 'a small gentle adventure' },
    { id: 'funny', label: '웃긴 이야기', en: 'a light funny story' }
  ];
  var UNSURE = '잘 모르겠어요';

  // 9개 질문 → 5칸 서사 (누가 → 원하는 것 → 그런데 → 그래서 → 마침내)
  var QUESTIONS = [
    { key: 'q1', day: 1, text: '이 그림은 누구야? 이름을 지어 줄래?', hint: '예: 분홍 코끼리 뿌뿌', slot: 'who' },
    { key: 'q2', day: 1, text: '이 친구는 무엇을 좋아해?', hint: '예: 바나나, 노래', slot: 'who' },
    { key: 'q0', day: 2, text: '어떤 이야기를 만들고 싶어?', choices: 'STORY_TYPES', slot: 'type' },
    { key: 'q3', day: 2, text: '이 친구는 어디에 살아?', choices: 'PLACES', slot: 'who' },
    { key: 'q4', day: 2, text: '이 친구가 정말 하고 싶은 건 뭐야?', hint: '예: 친구랑 놀고 싶어', slot: 'want' },
    { key: 'q5', day: 2, text: '그런데 어떤 일이 생겼어?', hint: '예: 비가 왔어', slot: 'but' },
    { key: 'q6', day: 2, text: '그때 기분은 어땠어?', choices: 'FEELINGS', slot: 'but' },
    { key: 'q7', day: 2, text: '그래서 어떻게 했어? 누가 도와줬어?', hint: '예: 친구가 우산을 줬어', slot: 'so' },
    { key: 'q8', day: 2, text: '마지막에 어떻게 됐어?', hint: '예: 같이 놀았어', slot: 'finally' },
    { key: 'q9', day: 2, text: '마지막 기분은 어때?', choices: 'FEELINGS', slot: 'finally' }
  ];
  var DREAM = { key: 'dream', day: 4, text: '나의 꿈은 무엇이야?', hint: '예: 빵 만드는 사람' };

  var LISTS = { STYLES: STYLES, MOTIONS: MOTIONS, PLACES: PLACES, GENRES: GENRES, FEELINGS: FEELINGS, STORY_TYPES: STORY_TYPES };
  function find(listName, id) {
    var l = LISTS[listName] || [];
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  // 이미지·오디오 → data URL
  function blobToDataUrl(blob) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob); });
  }
  // 사진을 긴 변 1280px JPEG 로 줄입니다 (용량·대기 시간 줄이기)
  function shrinkImage(file, maxSide) {
    maxSide = maxSide || 1280;
    return new Promise(function (res, rej) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, maxSide / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }

  // 질문을 소리 내어 읽기 (읽기 어려운 학생용)
  function speak(text) {
    try {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; u.rate = 0.85;
      window.speechSynthesis.speak(u);
    } catch (e) { /* 지원 안 하는 기기 */ }
  }

  return {
    ready: ready, esc: esc, rpc: rpc, errText: errText, josa: josa, find: find,
    STYLES: STYLES, MOTIONS: MOTIONS, STORY_TYPES: STORY_TYPES, PLACES: PLACES, GENRES: GENRES, FEELINGS: FEELINGS, UNSURE: UNSURE,
    QUESTIONS: QUESTIONS, DREAM: DREAM, LISTS: LISTS,
    blobToDataUrl: blobToDataUrl, shrinkImage: shrinkImage, speak: speak,
    MAX_MEDIA: 4000000, // data URL 길이 기준 (서버 한도 6,000,000)
    META_URL: 'https://sketch.metademolab.com/',
    classInfo: function (code) { return rpc('av_class_info', { p_code: code }).then(function (r) { return r && r[0] ? r[0] : null; }); },
    submit: function (o) {
      return rpc('av_submit', { p_code: o.code, p_nick: o.nick, p_kind: o.kind, p_key: o.key || '', p_value: o.value || '', p_media: o.media || null, p_by_helper: !!o.helper });
    },
    createClass: function (title, pin) { return rpc('av_create_class', { p_title: title, p_pin: pin }).then(function (r) { return r && r[0] ? r[0] : r; }); },
    checkPin: function (code, pin) { return rpc('av_check_pin', { p_code: code, p_pin: pin }); },
    list: function (code, pin) { return rpc('av_admin_list', { p_code: code, p_pin: pin }); },
    media: function (code, pin, id) { return rpc('av_admin_media', { p_code: code, p_pin: pin, p_id: id }); },
    // 선생님: 고정 인물(kind character, key photo|look) · 장면 이미지(kind scene, key s1~s5)
    adminSubmit: function (code, pin, o) {
      return rpc('av_admin_submit', { p_code: code, p_pin: pin, p_nick: o.nick, p_kind: o.kind, p_key: o.key, p_value: o.value || '', p_media: o.media || null });
    },
    del: function (code, pin, nick) { return rpc('av_admin_delete', { p_code: code, p_pin: pin, p_nick: nick || null }); },
    setOpen: function (code, pin, open) { return rpc('av_set_open', { p_code: code, p_pin: pin, p_open: open }); },
    joinUrl: function (code) { return location.origin + location.pathname.replace(/[^/]*$/, '') + '?c=' + encodeURIComponent(code); }
  };
})();
