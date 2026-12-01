/* teacher.js — 선생님 대시보드: 학급 로그인, 고정 인물 현황, 학생별 4단계 제작(고정 인물 → 이야기 → 장면 그림 → PDF),
   프롬프트 복사, 꿈 모음, QR·삭제. */
(function () {
  'use strict';
  var esc = AV.esc;
  var $ = function (id) { return document.getElementById(id); };
  var code = '', pin = '', rows = [], students = [], current = null, mediaCache = {}, classTitle = '';

  if (!AV.ready) { $('notready').classList.remove('hidden'); return; }

  function pinKey() { return 'av:t'; }
  try { var saved = JSON.parse(sessionStorage.getItem(pinKey()) || 'null'); if (saved) { code = saved.code; pin = saved.pin; } } catch (e) { /* ignore */ }

  function showLogin() { $('login').classList.remove('hidden'); $('dash').classList.add('hidden'); $('logout').classList.add('hidden'); }
  function msg(el, text, ok) { el.innerHTML = '<p class="' + (ok ? 'saved' : 'err') + '">' + esc(text) + '</p>'; }

  $('loginBtn').addEventListener('click', function () {
    var c = $('lc').value.trim().toUpperCase(), p = $('lp').value;
    AV.checkPin(c, p).then(function (ok) {
      if (!ok) { msg($('lmsg'), '코드나 PIN이 맞지 않습니다.'); return; }
      code = c; pin = p;
      try { sessionStorage.setItem(pinKey(), JSON.stringify({ code: c, pin: p })); } catch (e) { /* ignore */ }
      load();
    }).catch(function (e) { msg($('lmsg'), AV.errText(e)); });
  });
  $('createBtn').addEventListener('click', function () {
    var t = $('nt').value.trim(), p = $('np').value;
    if (!t) { msg($('cmsg'), '학급 이름을 넣어 주세요.'); return; }
    if (p.length < 4) { msg($('cmsg'), 'PIN은 4자 이상입니다.'); return; }
    AV.createClass(t, p).then(function (r) {
      msg($('cmsg'), '만들었습니다. 학급 코드: ' + r.code + ' (꼭 적어 두세요)', true);
      $('lc').value = r.code; $('lp').value = p;
    }).catch(function (e) { msg($('cmsg'), AV.errText(e)); });
  });
  $('logout').addEventListener('click', function () {
    try { sessionStorage.removeItem(pinKey()); } catch (e) { /* ignore */ }
    code = pin = ''; showLogin();
  });
  $('refresh').addEventListener('click', function () { load(); });
  var TABS = ['cast', 'students', 'dreams', 'setup'];
  function showTab(name) {
    document.querySelectorAll('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', String(x.getAttribute('data-tab') === name)); });
    TABS.forEach(function (t) { $('tab-' + t).classList.toggle('hidden', t !== name); });
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
  });

  // ---------- 데이터 ----------
  function group(list) {
    var by = {};
    list.forEach(function (r) {
      var s = by[r.nick] || (by[r.nick] = { nick: r.nick, answers: {}, choices: {}, voices: {}, drawing: null, animated: null, consent: '', helper: false, last: r.created_at,
        photo: null, look: '', scenes: {}, faces: {} });
      if (r.kind === 'answer') s.answers[r.key] = r.value;
      else if (r.kind === 'choice') s.choices[r.key] = r.value;
      else if (r.kind === 'voice') s.voices[r.key] = r.id;
      else if (r.kind === 'drawing' && r.has_media) { s.faces[r.key || 'main'] = r.id; s.drawing = s.faces.main || s.faces.happy || s.faces.sad || null; }
      else if (r.kind === 'animated') s.animated = { id: r.id, type: r.media_type };
      else if (r.kind === 'profile' && r.key === 'consent') s.consent = r.value;
      else if (r.kind === 'character' && r.key === 'photo') s.photo = r.has_media ? r.id : null;
      else if (r.kind === 'character' && r.key === 'look') s.look = r.value;
      else if (r.kind === 'scene' && r.has_media) s.scenes[r.key] = r.id;
      if (r.by_helper) s.helper = true;
      if (r.created_at > s.last) s.last = r.created_at;
    });
    // 학생이 Gemini 등으로 만들어 보낸 장면 그림(drawing ai1~ai5)은 선생님이 올린 장면 그림이 없을 때만 씁니다
    Object.keys(by).forEach(function (k) {
      var s = by[k]; s.fromStudent = {};
      for (var i = 1; i <= 5; i++) if (!s.scenes['s' + i] && s.faces['ai' + i]) { s.scenes['s' + i] = s.faces['ai' + i]; s.fromStudent['s' + i] = true; }
    });
    return Object.keys(by).sort().map(function (k) { return by[k]; });
  }

  function load() {
    $('login').classList.add('hidden'); $('dash').classList.remove('hidden'); $('logout').classList.remove('hidden');
    $('tab-students').innerHTML = '<p class="muted">불러오는 중…</p>';
    Promise.all([AV.list(code, pin), AV.classInfo(code)]).then(function (res) {
      rows = res[0] || []; students = group(rows);
      var info = res[1] || {};
      $('classline').innerHTML = '<b>' + esc(info.title || '') + '</b> · 코드 <b>' + esc(code) + '</b> · 학생 ' + students.length + '명 · ' + (info.is_open ? '자료 받는 중' : '<b>닫힘</b>');
      classTitle = info.title || '';
      renderCast(); renderStudents(); renderDreams(); renderSetup(info);
    }).catch(function (e) {
      if (/pin/.test(String(e.message))) { showLogin(); msg($('lmsg'), 'PIN을 다시 넣어 주세요.'); return; }
      $('tab-students').innerHTML = '<p class="err">' + esc(AV.errText(e)) + '</p>';
    });
  }

  function getMedia(id) {
    if (mediaCache[id]) return Promise.resolve(mediaCache[id]);
    return AV.media(code, pin, id).then(function (d) { mediaCache[id] = d; return d; });
  }

  // ---------- 학생별 ----------
  function renderStudents() {
    var box = $('tab-students');
    if (!students.length) { box.innerHTML = '<div class="card"><p>아직 받은 자료가 없습니다. "학급 설정·QR" 탭의 QR로 학생이 들어오게 해 주세요.</p></div>'; return; }
    box.innerHTML = '<div class="tabs" id="stlist">' + students.map(function (s, i) {
      return '<button type="button" data-i="' + i + '" aria-selected="false">' + esc(s.nick) + (s.drawing ? '' : ' (그림 없음)') + '</button>';
    }).join('') + '</div><div id="stbody"></div>';
    box.querySelectorAll('[data-i]').forEach(function (b) {
      b.addEventListener('click', function () {
        box.querySelectorAll('[data-i]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
        current = students[Number(b.getAttribute('data-i'))]; renderStudent(current);
      });
    });
    var idx = current ? students.findIndex(function (s) { return s.nick === current.nick; }) : 0;
    box.querySelector('[data-i="' + Math.max(0, idx) + '"]').click();
  }

  function promptBlock(label, text) {
    return '<div class="prompt"><span class="lbl">' + esc(label) + '</span><button type="button" class="copy">복사</button><span class="body">' + esc(text) + '</span></div>';
  }

  var STATUS = [['char', '캐릭터'], ['img', '장면 이미지 5'], ['vid', '장면 영상 5'], ['song', '노래'], ['edit', '편집 완료']];
  function statusKey(nick) { return 'av:status:' + code + ':' + nick; }

  function editsKey(nick) { return 'av:edits:' + code + ':' + nick; }
  function loadEdits(nick) { try { return JSON.parse(localStorage.getItem(editsKey(nick)) || '[]'); } catch (e) { return []; } }
  // 장면별 대사 (막대 인형극·영상 말풍선·PDF용). 한 줄에 한 마디, "이름: 말" 형식
  function linesKey(nick) { return 'av:lines:' + code + ':' + nick; }
  function loadLines(s, m) {
    var v = null; try { v = JSON.parse(localStorage.getItem(linesKey(s.nick)) || 'null'); } catch (e) { /* ignore */ }
    if (v) return v;
    // 처음에는 학생이 한 대사를 장면 1에, 하고 싶은 말을 장면 2에 넣어 둡니다
    return [m.line ? m.name + ': ' + m.line : '', m.want ? m.name + ': ' + m.want : '', '', '', ''];
  }
  function splitLines(t) { return String(t || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 3); }

  function storyEditor(scenes, lines) {
    return '<div class="card step"><h2>2. 이야기 확정하기</h2>' +
      '<p class="muted">학생 원문을 보고 보완 문장을 적으세요. 저장하면 아래 모든 프롬프트가 보완 문장으로 바뀝니다. 다 적은 뒤 "Claude 검토 요청"을 복사해 Claude에 붙여 넣고 확정을 받으세요.</p>' +
      scenes.map(function (sc, i) {
        return '<h3>장면 ' + (i + 1) + ' · ' + sc.slot + '</h3>' +
          '<p class="muted">학생 원문: ' + esc(sc.orig) + '</p>' +
          '<textarea data-edit="' + i + '" maxlength="120">' + esc(sc.text) + '</textarea>' +
          '<p class="muted" data-len="' + i + '">' + sc.text.length + '자</p>' +
          '<label for="line' + i + '">대사 (선택, 한 줄에 한 마디 · 예: 뿌뿌: 안녕! 나는 뿌뿌야)</label>' +
          '<textarea id="line' + i + '" data-line="' + i + '" maxlength="120" style="min-height:64px">' + esc(lines[i] || '') + '</textarea>' +
          '<ul class="muted">' + AVP.guide(i).map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>';
      }).join('') +
      '<div class="row"><button type="button" id="saveEdits" class="primary">문장·대사 저장</button><button type="button" id="resetEdits">학생 원문으로 되돌리기</button></div></div>';
  }

  function renderStudent(s) {
    s.edits = loadEdits(s.nick);
    var m = AVP.model(s), sc = AVP.scenePrompts(m), scenes = AVP.scenes(m);
    var st = {}; try { st = JSON.parse(localStorage.getItem(statusKey(s.nick)) || '{}'); } catch (e) { /* ignore */ }
    var qLabel = {}; AV.QUESTIONS.forEach(function (q) { qLabel[q.key] = q.text; });
    qLabel.song = '노래에 넣을 말'; qLabel.line = '주인공 대사'; qLabel.dream = '나의 꿈';
    var ansRows = Object.keys(qLabel).map(function (k) {
      var v = s.answers[k] != null ? s.answers[k] : s.choices[k];
      if (v == null && !s.voices[k]) return '';
      var shown = v;
      ['PLACES', 'FEELINGS', 'STORY_TYPES'].forEach(function (l) { var o = AV.find(l, v); if (o) shown = o.label; });
      if (v === 'unsure') shown = AV.UNSURE;
      return '<tr><th>' + esc(qLabel[k]) + '</th><td>' + esc(shown || '') + (s.voices[k] ? ' <button type="button" class="listen" data-voice="' + s.voices[k] + '" data-name="' + esc(s.nick + '_' + k) + '">목소리</button>' : '') + '</td></tr>';
    }).join('');
    var ch = ['style', 'motion', 'genre'].map(function (k) {
      var l = { style: 'STYLES', motion: 'MOTIONS', genre: 'GENRES' }[k], o = AV.find(l, s.choices[k]);
      return o ? o.label : (s.choices[k] === 'unsure' ? AV.UNSURE : '-');
    });

    var html = '<div class="grid2"><div>' +
      '<div class="card"><h2>' + esc(s.nick) + '</h2>' +
      '<p class="muted">목소리 동의: ' + (s.consent === 'voice_ok' ? '있음' : '없음 — 실제 목소리 사용 금지') + (s.helper ? ' · 보조선생님 입력 포함' : '') + '</p>' +
      '<div id="drawbox">' + (s.drawing ? '<p class="muted">그림 불러오는 중…</p>' : '<p class="muted">손그림 없음</p>') + '</div>' +
      '<div id="animbox"></div>' +
      '<p class="progress">' + progressText(s) + '</p>' +
      '<div class="status">' + STATUS.map(function (x) {
        var auto = x[0] === 'char' ? !!s.photo : x[0] === 'img' ? Object.keys(s.scenes).length === 5 : null;
        return auto === null ? '<label><input type="checkbox" data-st="' + x[0] + '"' + (st[x[0]] ? ' checked' : '') + '> ' + x[1] + '</label>'
          : '<label><input type="checkbox" disabled' + (auto ? ' checked' : '') + '> ' + x[1] + ' (자동)</label>';
      }).join('') + '</div>' +
      '<p class="muted">고른 것: 스타일 ' + esc(ch[0]) + ' · 움직임 ' + esc(ch[1]) + ' · 노래 ' + esc(ch[2]) + '</p>' +
      '<table class="ans">' + ansRows + '</table><div id="voicebox"></div>' +
      '<button type="button" id="delst" class="block">이 학생 자료 지우기</button></div></div>' +
      '<div>' + stepCharacter(s) + storyEditor(scenes, loadLines(s, m)) +
      '<div class="card">' + promptBlock('Claude 검토 요청 (보완 문장 컨펌)', AVP.reviewPrompt(m)) + '</div>' +
      stepScenes(s, m, scenes) +
      stepVideo(s) +
      '<div class="card step"><h2>5. 이야기 책(PDF) 저장</h2><p class="muted">고정 인물과 5장면 그림·문장을 한 장으로 묶습니다. 인쇄 창에서 "PDF로 저장"을 고르세요.</p>' +
      '<button type="button" id="pdfOne" class="primary block">' + esc(s.nick) + ' 이야기 PDF 저장</button></div>' +
      '<details class="more"><summary>자세한 프롬프트·과업지시서 (한 장씩 직접 만들 때)</summary>' +
      '<div class="card"><h2>과업지시서 (CapCut·Dreamina)</h2><p class="muted">스토리를 확정한 뒤 복사하거나 .md로 내려받아 Dreamina AI 캔버스나 Claude에 붙여 넣으세요.</p>' +
      '<button type="button" id="dlOrder" class="block">과업지시서 .md 내려받기</button>' +
      promptBlock('과업지시서 전문', AVP.taskOrder(m, ($('classline').textContent || '').split(' · ')[0])) + '</div>' +
      '<div class="card"><h2>제작 순서</h2>' +
      '<p class="muted">① 손그림 내려받기 → ② ChatGPT에 그림 첨부 + 캐릭터 프롬프트 → ③ 캐릭터를 첨부해 장면 이미지 5장 → ④ 각 장면 이미지를 Sora·Veo에 넣고 영상 프롬프트 → ⑤ Gemini로 노래 → ⑥ CapCut·Vrew로 합치고 내레이션 → ⑦ 파일 이름을 "01_' + esc(s.nick) + '.mp4" 처럼 저장해 상영 모드에서 재생</p>' +
      promptBlock('5칸 이야기 (학생 말 그대로)', AVP.story5(m)) +
      promptBlock('총괄 프롬프트 — ChatGPT·Gemini에 한 번에 (사례 8 방식)', AVP.masterPrompt(m)) +
      promptBlock('② 캐릭터 만들기 — ChatGPT 이미지 (손그림 첨부)', AVP.characterPrompt(m)) +
      promptBlock('②-H 캐릭터 시트 → Higgsfield ' + AVP.elementTag(m) + ' 요소 등록 (캐릭터 첨부)', AVP.characterSheetPrompt(m)) +
      sc.map(function (p, i) {
        return '<h3>장면 ' + (i + 1) + ' · ' + scenes[i].slot + '</h3>' +
          promptBlock('③ 장면 이미지 — ChatGPT (캐릭터 첨부)', p.image) +
          promptBlock('④ 8초 영상 — Sora·Veo (장면 이미지 첨부)', p.video) +
          promptBlock('④-H Higgsfield (' + AVP.elementTag(m) + ' 요소 + 장면 이미지)', AVP.higgsfieldScene(m, i));
      }).join('') +
      promptBlock('⑤ 노래 — Gemini', AVP.songPrompt(m)) +
      promptBlock('⑥ 내레이션·자막 원고', AVP.narration(m)) +
      '</div></details></div></div>';
    $('stbody').innerHTML = html;
    bindCopy($('stbody'));

    $('stbody').querySelectorAll('[data-st]').forEach(function (c) {
      c.addEventListener('change', function () {
        st[c.getAttribute('data-st')] = c.checked;
        try { localStorage.setItem(statusKey(s.nick), JSON.stringify(st)); } catch (e) { /* ignore */ }
      });
    });
    $('stbody').querySelectorAll('[data-edit]').forEach(function (t) {
      t.addEventListener('input', function () { $('stbody').querySelector('[data-len="' + t.getAttribute('data-edit') + '"]').textContent = t.value.length + '자' + (t.value.length > 40 ? ' (40자 넘음)' : ''); });
    });
    $('saveEdits').addEventListener('click', function () {
      var ed = [];
      $('stbody').querySelectorAll('[data-edit]').forEach(function (t) { var i = Number(t.getAttribute('data-edit')); ed[i] = t.value.trim() !== scenes[i].orig ? t.value.trim() : ''; });
      var ln = [];
      $('stbody').querySelectorAll('[data-line]').forEach(function (t) { ln[Number(t.getAttribute('data-line'))] = t.value.trim(); });
      try { localStorage.setItem(editsKey(s.nick), JSON.stringify(ed)); localStorage.setItem(linesKey(s.nick), JSON.stringify(ln)); } catch (e) { /* ignore */ }
      renderStudent(s);
    });
    $('stbody').querySelectorAll('[data-up]').forEach(function (inp) {
      inp.addEventListener('change', function () { if (inp.files && inp.files[0]) upload(s, inp.getAttribute('data-up'), inp.files[0]); });
    });
    $('saveLook').addEventListener('click', function () {
      var v = $('look').value.trim();
      AV.adminSubmit(code, pin, { nick: s.nick, kind: 'character', key: 'look', value: v }).then(function () {
        s.look = v; renderStudent(s); renderCast(); msg($('refmsg'), '모습을 저장했습니다. 아래 프롬프트에 모두 들어갔습니다.', true);
      }).catch(function (e) { msg($('refmsg'), AV.errText(e)); });
    });
    $('pdfOne').addEventListener('click', function () { printStories([s]); });
    $('makeVid').addEventListener('click', function () { makeVideo(s, m, scenes); });
    if (s.photo) getMedia(s.photo).then(function (d) {
      $('refbox').innerHTML = '<img class="thumb" src="' + d + '" alt="' + esc(s.nick) + ' 학생의 고정 인물 기준 사진">';
    }).catch(function () { $('refbox').innerHTML = '<p class="err">사진을 불러오지 못했습니다.</p>'; });
    Object.keys(s.scenes).forEach(function (k) {
      getMedia(s.scenes[k]).then(function (d) {
        var el = $('stbody').querySelector('[data-scimg="' + k + '"]');
        if (el) el.innerHTML = '<img src="' + d + '" alt="' + esc(s.nick) + ' 장면 ' + k.slice(1) + ' 그림">';
      });
    });
    $('dlOrder').addEventListener('click', function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([AVP.taskOrder(m, ($('classline').textContent || '').split(' · ')[0])], { type: 'text/markdown' }));
      a.download = '과업지시서_' + s.nick + '.md'; a.click();
    });
    $('resetEdits').addEventListener('click', function () {
      if (!confirm('보완 문장을 지우고 학생 원문으로 되돌릴까요?')) return;
      try { localStorage.removeItem(editsKey(s.nick)); } catch (e) { /* ignore */ }
      renderStudent(s);
    });
    $('delst').addEventListener('click', function () {
      if (!confirm(s.nick + ' 학생의 자료를 모두 지울까요? 되돌릴 수 없습니다.')) return;
      AV.del(code, pin, s.nick).then(function () { current = null; load(); }).catch(function (e) { alert(AV.errText(e)); });
    });
    if (s.drawing) getMedia(s.drawing).then(function (d) {
      $('drawbox').innerHTML = '<img class="thumb" src="' + d + '" alt="' + esc(s.nick) + ' 학생의 손그림"><a class="btn block" download="' + esc(s.nick) + '_drawing.jpg" href="' + d + '">① 손그림 내려받기</a>';
    }).catch(function () { $('drawbox').innerHTML = '<p class="err">그림을 불러오지 못했습니다.</p>'; });
    if (s.animated) getMedia(s.animated.id).then(function (d) {
      var isVid = /^data:video/.test(d);
      $('animbox').innerHTML = '<h3>Meta 움직이는 그림</h3>' + (isVid ? '<video class="thumb" src="' + d + '" controls loop muted playsinline></video>' : '<img class="thumb" src="' + d + '" alt="움직이는 그림">') +
        '<a class="btn block" download="' + esc(s.nick) + '_animated' + (isVid ? '.mp4' : '.gif') + '" href="' + d + '">움직이는 그림 내려받기</a>';
    });
    $('stbody').querySelectorAll('[data-voice]').forEach(function (b) {
      b.addEventListener('click', function () {
        getMedia(b.getAttribute('data-voice')).then(function (d) {
          var ext = /audio\/mp4/.test(d) ? '.m4a' : '.webm';
          $('voicebox').innerHTML = '<audio controls autoplay src="' + d + '" style="width:100%;margin-top:8px"></audio><a class="btn block" download="' + esc(b.getAttribute('data-name')) + ext + '" href="' + d + '">목소리 내려받기</a>';
        });
      });
    });
  }

  // ---------- 고정 인물 · 장면 그림 · PDF ----------
  function progressText(s) {
    var n = Object.keys(s.scenes).length;
    return '진행: 고정 인물 ' + (s.photo && s.look ? '✓' : (s.photo || s.look ? '반쯤' : '—')) + ' · 장면 그림 ' + n + '/5';
  }

  function stepCharacter(s) {
    return '<div class="card step"><h2>1. 고정 인물 정하기 <span class="badge">AI 그림을 쓸 때</span></h2>' +
      '<p class="muted">막대 인형극만 만들면 건너뛰어도 됩니다(학생 손그림을 그대로 씁니다). AI로 장면 그림을 만들 때는 캐릭터 그림 한 장을 기준 사진으로 올리고, 늘 같아야 하는 모습을 적으세요. 이 문장이 모든 장면 프롬프트에 똑같이 들어가 얼굴·모양이 바뀌지 않습니다.</p>' +
      '<div id="refbox">' + (s.photo ? '<p class="muted">사진 불러오는 중…</p>' : '<p class="muted">아직 기준 사진이 없습니다.</p>') + '</div>' +
      '<label class="btn block upl">' + (s.photo ? '기준 사진 바꾸기' : '기준 사진 올리기') + '<input type="file" accept="image/*" data-up="photo" hidden></label>' +
      '<label for="look">늘 같은 모습 (몸 모양·색·옷·소품)</label>' +
      '<textarea id="look" maxlength="300" placeholder="예: 분홍 코끼리, 둥근 큰 귀, 노란 리본, 파란 장화">' + esc(s.look) + '</textarea>' +
      '<button type="button" id="saveLook" class="block">모습 저장</button><div id="refmsg"></div></div>';
  }

  function stepScenes(s, m, scenes) {
    return '<div class="card step"><h2>3. 장면 그림 <span class="badge">선택</span></h2>' +
      '<p class="muted">비워 두면 영상은 막대 인형극으로 만들어집니다. AI 그림을 쓰려면 아래 지시문을 복사해 기준 사진과 함께 Gemini·ChatGPT·Claude에 붙여 넣고, 나온 그림을 장면 칸에 올립니다. 학생이 학생 앱에서 보낸 그림은 "학생이 보냄"으로 표시됩니다.</p>' +
      '<details class="more"><summary>무료·유료로 AI 그림 만들기 (계정 안내)</summary><div class="card">' +
      '<p><b>무료</b> — 어른(선생님·보조선생님)이 각자 자기 지메일로 로그인합니다. Gemini 그림 하루 약 20장, Google Flow 영상(Veo 3.1 Lite 8초) 하루 약 5개라서 어른 한 명이 하루 학생 한 명 분량을 맡습니다.</p>' +
      '<p><b>학생 계정</b> — 만 14세 이상이고 보호자 동의가 있는 학생만 자기 지메일로 Gemini 그림을 만듭니다(학생 앱 3일차 "AI 그림 보내기"). 만 14세 미만은 계정을 만들지 않습니다. Gemini 앱 활동 기록은 끄고, 얼굴 사진은 올리지 않습니다. Flow·Gemini 영상은 만 18세 이상만 되므로 학생은 그림까지만 합니다.</p>' +
      '<p><b>유료</b> — Google AI Plus(월 11,000원)는 그림 한도가 늘고 Flow 크레딧이 월 200 더해집니다(영상 약 20개). Claude 유료는 이야기 확정·지시문에 쓰고, 영상 생성은 힉스필드 유료 크레딧이 있어야 합니다.</p>' +
      '<p class="muted">한도와 가격은 바뀔 수 있습니다. 2026년 12월 기준이며 각 서비스 안내를 다시 확인하세요.</p></div></details>' +
      promptBlock('Claude·힉스필드 한 번에 만들기 (기준 사진 첨부)', AVP.claudeBatchPrompt(m)) +
      '<div class="scenes">' + scenes.map(function (sc, i) {
        var k = 's' + (i + 1), has = !!s.scenes[k];
        return '<div class="scene"><b>장면 ' + (i + 1) + ' · ' + esc(sc.slot) + '</b>' + (s.fromStudent && s.fromStudent[k] ? ' <span class="badge">학생이 보냄</span>' : '') +
          '<div class="scimg" data-scimg="' + k + '">' + (has ? '<span class="muted">불러오는 중…</span>' : '<span class="muted">아직 없음</span>') + '</div>' +
          '<p>' + esc(sc.text) + '</p>' +
          '<label class="btn block upl">' + (has ? '다시 올리기' : '그림 올리기') + '<input type="file" accept="image/*" data-up="' + k + '" hidden></label></div>';
      }).join('') + '</div><div id="scmsg"></div></div>';
  }

  // ---------- 영상 만들기 (막대 인형극 기본, 올린 장면 그림은 그대로) ----------
  function stepVideo(s) {
    var n = Object.keys(s.scenes).length;
    var faces = ['happy', 'sad'].filter(function (k) { return s.faces[k]; }).map(function (k) { return k === 'happy' ? '기쁜 얼굴' : '슬픈 얼굴'; });
    return '<div class="card step"><h2>4. 영상 만들기</h2>' +
      '<p class="muted">장면 그림을 올린 장면은 그 그림으로, 없는 장면은 학생 손그림을 막대 인형처럼 움직여 만듭니다. ' +
      '이 컴퓨터에서 만들고 서버에는 올리지 않습니다. 만드는 동안(약 30초) 이 탭을 열어 두세요.</p>' +
      '<p class="muted">지금: 장면 그림 ' + n + '/5 · 손그림 ' + (s.drawing ? '있음' : '없음') + (faces.length ? ' · 표정 그림 ' + faces.join(', ') : '') + '</p>' +
      '<div class="row"><div><label for="vnum">상영 순서 번호</label><input id="vnum" type="text" inputmode="numeric" maxlength="2" value="01"></div></div>' +
      '<label class="row" style="align-items:center;font-weight:500"><input id="vmusic" type="checkbox" checked style="flex:0 0 28px;height:28px"> 잔잔한 배경음 넣기</label>' +
      '<button type="button" id="makeVid" class="primary block">영상 만들기</button><div id="vidbox"></div></div>';
  }

  var SAD_FEELINGS = ['sad', 'scared', 'stuck'];
  function makeVideo(s, m, scenes) {
    var box = $('vidbox'), btn = $('makeVid');
    if (!s.drawing && Object.keys(s.scenes).length < 5) { msg(box, '손그림이나 장면 그림 5장 중 하나는 있어야 합니다.'); return; }
    btn.disabled = true; box.innerHTML = '<p class="muted">그림을 불러오는 중…</p>';
    var ids = [s.drawing, s.faces.happy, s.faces.sad, s.photo].concat([1, 2, 3, 4, 5].map(function (i) { return s.scenes['s' + i]; }));
    Promise.all(ids.map(function (id) { return id ? getMedia(id).catch(function () { return null; }) : null; })).then(function () {
      var src = function (id) { return id ? mediaCache[id] || null : null; };
      var gloomy = !!(m.f1 && SAD_FEELINGS.indexOf(m.f1.id) >= 0);
      var main = src(s.drawing), happy = src(s.faces.happy) || main, sad = src(s.faces.sad) || main;
      var studentMove = { wave: 'sway', jump: 'hop', dance: 'dance' }[(m.motion || {}).id] || 'sway';
      // 장면별 막대 인형 움직임과 표정: 누가(들어오기) → 원하는 것(콩콩) → 그런데(축 처짐) → 그래서(걸어가기) → 마침내(학생이 고른 움직임)
      var plan = [['enter', main], ['hop', main], [gloomy ? 'droop' : 'sway', gloomy ? sad : main], ['walk', main], [studentMove, happy]];
      var lines = loadLines(s, m);
      var list = scenes.map(function (sc, i) {
        return { text: sc.text, lines: splitLines(lines[i]), imageSrc: src(s.scenes['s' + (i + 1)]), drawingSrc: plan[i][1], move: plan[i][0], gloomy: i === 2 && gloomy };
      });
      var num = ($('vnum').value || '01').replace(/\D/g, '').padStart(2, '0');
      box.innerHTML = '<p class="muted">영상을 만드는 중… <b id="vpct">0%</b> (이 탭을 열어 두세요)</p>';
      return AVC.make({
        title: m.name + '의 이야기', byline: '그림·이야기: ' + s.nick, place: m.place ? m.place.id : 'sea',
        titleSrc: src(s.photo) || happy || main, scenes: list, music: $('vmusic').checked,
        onProgress: function (f) { var el = $('vpct'); if (el) el.textContent = Math.round(f * 100) + '%'; }
      }).then(function (r) {
        var url = URL.createObjectURL(r.blob), name = num + '_' + s.nick + '.' + r.ext;
        box.innerHTML = '<video class="thumb" src="' + url + '" controls playsinline></video>' +
          '<a class="btn primary block" download="' + esc(name) + '" href="' + url + '">' + esc(name) + ' 내려받기</a>' +
          '<p class="muted">내려받은 파일을 한 폴더에 모아 상영 모드에서 고르면 번호 순서대로 재생됩니다.' + (r.ext === 'webm' ? ' (이 브라우저는 webm으로 저장합니다. 크롬·엣지에서 재생됩니다.)' : '') + '</p>';
      });
    }).catch(function (e) {
      msg(box, /unsupported/.test(String(e && e.message)) ? '이 브라우저는 영상 만들기를 지원하지 않습니다. 크롬이나 엣지에서 열어 주세요.' : '영상을 만들지 못했습니다. (' + (e && e.message || e) + ')');
    }).then(function () { btn.disabled = false; });
  }

  function upload(s, key, file) {
    var box = key === 'photo' ? $('refmsg') : $('scmsg');
    box.innerHTML = '<p class="muted">올리는 중…</p>';
    AV.shrinkImage(file, 1280).then(function (d) {
      if (d.length > AV.MAX_MEDIA) throw new Error('too_big');
      return AV.adminSubmit(code, pin, { nick: s.nick, kind: key === 'photo' ? 'character' : 'scene', key: key, media: d }).then(function (id) {
        mediaCache[id] = d;
        if (key === 'photo') s.photo = id; else s.scenes[key] = id;
        renderStudent(s); renderCast();
      });
    }).catch(function (e) { msg(box, /too_big/.test(String(e.message)) ? '사진이 너무 큽니다. 다른 사진을 골라 주세요.' : AV.errText(e)); });
  }

  function renderCast() {
    var box = $('tab-cast');
    var ready = students.filter(function (s) { return s.photo && s.look; }).length;
    box.innerHTML = '<div class="card"><h2>고정 인물 ' + students.length + '명</h2>' +
      '<p class="muted">학생 한 명에 인물 한 명입니다. 학생이 들어오면 칸이 생기고, 학생 자료를 지우면 칸도 사라집니다. 아직 입장하지 않은 학생은 여기서 먼저 추가할 수 있습니다.</p>' +
      '<div class="row"><input id="newNick" type="text" maxlength="20" placeholder="학생 별명" aria-label="추가할 학생 별명"><button type="button" id="addNick">학생 추가</button></div><div id="addmsg"></div>' +
      (students.length ? '<p class="muted">준비 완료(사진+모습): ' + ready + ' / ' + students.length + '</p>' +
        '<button type="button" id="pdfAll" class="primary block">전체 ' + students.length + '명 이야기 PDF 저장</button>' : '') + '</div>' +
      '<div class="cast">' + students.map(function (s, i) {
        return '<button type="button" class="castcard" data-go="' + i + '">' +
          '<span class="castimg" data-castimg="' + i + '">' + (s.photo ? '' : '<span class="muted">사진 없음</span>') + '</span>' +
          '<b>' + esc(s.nick) + '</b><span class="muted">' + esc(progressText(s).replace('진행: ', '')) + '</span></button>';
      }).join('') + '</div>';
    $('addNick').addEventListener('click', function () {
      var v = $('newNick').value.trim();
      if (!v) { msg($('addmsg'), '별명을 넣어 주세요.'); return; }
      if (students.some(function (s) { return s.nick === v; })) { msg($('addmsg'), '이미 있는 별명입니다.'); return; }
      AV.adminSubmit(code, pin, { nick: v, kind: 'character', key: 'look', value: '' }).then(load).catch(function (e) { msg($('addmsg'), AV.errText(e)); });
    });
    if ($('pdfAll')) $('pdfAll').addEventListener('click', function () { printStories(students); });
    box.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { current = students[Number(b.getAttribute('data-go'))]; showTab('students'); renderStudents(); });
    });
    students.forEach(function (s, i) {
      if (s.photo) getMedia(s.photo).then(function (d) {
        var el = box.querySelector('[data-castimg="' + i + '"]');
        if (el) el.innerHTML = '<img src="' + d + '" alt="">';
      });
    });
  }

  function storyPage(s) {
    s.edits = loadEdits(s.nick);
    var m = AVP.model(s), sc = AVP.scenes(m), st = {}, lines = loadLines(s, m);
    try { st = JSON.parse(localStorage.getItem(statusKey(s.nick)) || '{}'); } catch (e) { /* ignore */ }
    var ref = s.photo || s.drawing, refSrc = ref && mediaCache[ref];
    var n = Object.keys(s.scenes).length;
    // 캐릭터·장면 이미지는 올린 파일로 자동 판단하고, 나머지(영상·노래·편집)만 선생님 체크를 씁니다
    var steps = ['고정 인물 ' + (s.photo && s.look ? '✓' : '—'), '이야기 ' + (s.edits.some(Boolean) ? '선생님 보완' : '학생 원문'), '장면 그림 ' + n + '/5']
      .concat(STATUS.filter(function (x) { return x[0] !== 'char' && x[0] !== 'img'; }).map(function (x) { return x[1] + (st[x[0]] ? ' ✓' : ' —'); }));
    return '<section class="pbook"><div class="phead"><h1>' + esc(m.name) + '의 이야기</h1>' +
      '<p class="psmall">' + esc(classTitle) + ' · 별명 ' + esc(s.nick) + ' · ' + new Date().toISOString().slice(0, 10) + '</p></div>' +
      '<div class="pref">' + (refSrc ? '<img src="' + refSrc + '" alt="">' : '<div class="pempty">기준 사진 없음</div>') +
      '<div><h2>고정 인물' + (s.photo ? '' : ' (손그림)') + '</h2><p>' + esc(m.look || '모습 설명 없음') + '</p>' +
      '<p class="psmall">스타일 ' + esc(m.style.label) + ' · 장소 ' + esc(m.place ? m.place.label : '-') + (m.likes ? ' · 좋아하는 것 ' + esc(m.likes) : '') + '</p></div></div>' +
      '<div class="pscenes">' + sc.map(function (x, i) {
        var id = s.scenes['s' + (i + 1)], src = id && mediaCache[id];
        return '<figure>' + (src ? '<img src="' + src + '" alt="">' : '<div class="pempty">장면 ' + (i + 1) + ' 그림 없음</div>') +
          '<figcaption><b>' + (i + 1) + '. ' + esc(x.slot) + '</b> ' + esc(x.text) +
          splitLines(lines[i]).map(function (l) { return '<br><span class="pline">' + esc(l) + '</span>'; }).join('') +
          (x.orig !== x.text ? '<br><span class="psmall">학생 원문: ' + esc(x.orig) + '</span>' : '') + '</figcaption></figure>';
      }).join('') + '</div>' +
      '<p class="psmall">제작 과정: ' + esc(steps.join(' · ')) + '</p></section>';
  }

  function printStories(list) {
    var area = $('printArea'), jobs = [];
    list.forEach(function (s) {
      [s.photo || s.drawing].concat([1, 2, 3, 4, 5].map(function (i) { return s.scenes['s' + i]; }))
        .forEach(function (id) { if (id) jobs.push(getMedia(id).catch(function () { return null; })); });
    });
    Promise.all(jobs).then(function () {
      area.innerHTML = list.map(storyPage).join('');
      return Promise.all([].slice.call(area.querySelectorAll('img')).map(function (im) {
        return im.complete ? 1 : new Promise(function (r) { im.onload = im.onerror = r; });
      }));
    }).then(function () { window.print(); });
  }

  function bindCopy(root) {
    root.querySelectorAll('.prompt .copy').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.parentNode.querySelector('.body').textContent;
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
          b.textContent = '복사됨'; setTimeout(function () { b.textContent = '복사'; }, 1500);
        }).catch(function () {
          var r = document.createRange(); r.selectNodeContents(b.parentNode.querySelector('.body'));
          var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); b.textContent = 'Ctrl+C';
        });
      });
    });
  }

  // ---------- 꿈 모음 (사례 9) ----------
  function renderDreams() {
    var list = students.map(function (s) { var m = AVP.model(s); return { nick: s.nick, name: m.name, dream: m.dream }; })
      .filter(function (d) { return d.dream; });
    var box = $('tab-dreams');
    if (!list.length) { box.innerHTML = '<div class="card"><p>4일차 "나의 꿈" 대답이 아직 없습니다.</p></div>'; return; }
    var p = AVP.dreamsPrompt(list);
    box.innerHTML = '<div class="card"><h2>우리 반의 꿈 (' + list.length + '명)</h2>' +
      promptBlock('학생 꿈 목록', p.text) +
      promptBlock('엔딩 장면 이미지 — ChatGPT (모든 캐릭터 첨부)', p.image) +
      promptBlock('엔딩 10초 영상 — Sora·Veo', p.video) +
      promptBlock('엔딩 자막 (한 줄씩)', p.captions) +
      promptBlock('상영회 포스터 — 단체 그림에 제목만 넣기', AVP.posterPrompt('우리들의 그림 영상 상영회', new Date().toISOString().slice(0, 10).replace(/-/g, '.'))) + '</div>';
    bindCopy(box);
  }

  // ---------- 설정 ----------
  function renderSetup(info) {
    var url = AV.joinUrl(code);
    var box = $('tab-setup');
    box.innerHTML = '<div class="row"><div class="card"><h2>학생 입장 QR</h2><div class="qr" id="qr"></div>' +
      '<p><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url) + '</a></p><p class="muted">교실 화면에 띄우거나 인쇄해 두세요. 학생은 별명만 넣고 들어옵니다.</p></div>' +
      '<div class="card"><h2>학급 관리</h2>' +
      '<button type="button" id="toggle" class="block">' + (info.is_open ? '자료 받기 닫기' : '자료 받기 다시 열기') + '</button>' +
      '<button type="button" id="export" class="block">글 자료 내보내기 (JSON, Claude 스킬용)</button>' +
      '<button type="button" id="wipe" class="block">수업 끝: 학급 자료 전부 지우기</button>' +
      '<p class="muted">영상 파일은 서버에 올리지 않고 선생님 컴퓨터에만 둡니다. 수업이 끝나면 전부 지우기를 눌러 학생 그림·목소리를 서버에서 없애 주세요.</p></div></div>';
    if (window.qrcode) { var q = window.qrcode(0, 'M'); q.addData(url); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
    $('toggle').addEventListener('click', function () { AV.setOpen(code, pin, !info.is_open).then(load); });
    $('wipe').addEventListener('click', function () {
      if (!confirm('학급의 모든 학생 자료(그림·대답·목소리)를 지웁니다. 되돌릴 수 없습니다. 계속할까요?')) return;
      AV.del(code, pin, null).then(function (n) { alert(n + '건을 지웠습니다.'); mediaCache = {}; load(); }).catch(function (e) { alert(AV.errText(e)); });
    });
    $('export').addEventListener('click', function () {
      var data = { class: info.title, code: code, exported_at: new Date().toISOString(),
        students: students.map(function (s) {
          s.edits = loadEdits(s.nick); var m = AVP.model(s), ln = loadLines(s, m);
          return { nick: s.nick, voice_consent: s.consent === 'voice_ok', answers: s.answers, choices: s.choices,
            scenes: AVP.scenes(m).map(function (x, i) { return { beat: x.slot, student: x.orig, teacher: x.text, lines: splitLines(ln[i]) }; }) };
        }) };
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = 'aivideo-' + code + '.json'; a.click();
    });
  }

  if (code && pin) load(); else showLogin();
})();
