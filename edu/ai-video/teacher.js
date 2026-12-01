/* teacher.js — 선생님 대시보드: 학급 로그인, 학생별 자료 모아보기, 프롬프트 복사, 꿈 모음, QR·삭제. */
(function () {
  'use strict';
  var esc = AV.esc;
  var $ = function (id) { return document.getElementById(id); };
  var code = '', pin = '', rows = [], students = [], current = null, mediaCache = {};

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
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      ['students', 'dreams', 'setup'].forEach(function (t) { $('tab-' + t).classList.toggle('hidden', t !== b.getAttribute('data-tab')); });
    });
  });

  // ---------- 데이터 ----------
  function group(list) {
    var by = {};
    list.forEach(function (r) {
      var s = by[r.nick] || (by[r.nick] = { nick: r.nick, answers: {}, choices: {}, voices: {}, drawing: null, animated: null, consent: '', helper: false, last: r.created_at });
      if (r.kind === 'answer') s.answers[r.key] = r.value;
      else if (r.kind === 'choice') s.choices[r.key] = r.value;
      else if (r.kind === 'voice') s.voices[r.key] = r.id;
      else if (r.kind === 'drawing') s.drawing = r.id;
      else if (r.kind === 'animated') s.animated = { id: r.id, type: r.media_type };
      else if (r.kind === 'profile' && r.key === 'consent') s.consent = r.value;
      if (r.by_helper) s.helper = true;
      if (r.created_at > s.last) s.last = r.created_at;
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
      renderStudents(); renderDreams(); renderSetup(info);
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

  function storyEditor(scenes) {
    return '<div class="card"><h2>스토리 다듬기</h2>' +
      '<p class="muted">학생 원문을 보고 보완 문장을 적으세요. 저장하면 아래 모든 프롬프트가 보완 문장으로 바뀝니다. 다 적은 뒤 "Claude 검토 요청"을 복사해 Claude에 붙여 넣고 확정을 받으세요.</p>' +
      scenes.map(function (sc, i) {
        return '<h3>장면 ' + (i + 1) + ' · ' + sc.slot + '</h3>' +
          '<p class="muted">학생 원문: ' + esc(sc.orig) + '</p>' +
          '<textarea data-edit="' + i + '" maxlength="120">' + esc(sc.text) + '</textarea>' +
          '<p class="muted" data-len="' + i + '">' + sc.text.length + '자</p>' +
          '<ul class="muted">' + AVP.guide(i).map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>';
      }).join('') +
      '<div class="row"><button type="button" id="saveEdits" class="primary">보완 문장 저장</button><button type="button" id="resetEdits">학생 원문으로 되돌리기</button></div></div>';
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
      '<div class="status">' + STATUS.map(function (x) { return '<label><input type="checkbox" data-st="' + x[0] + '"' + (st[x[0]] ? ' checked' : '') + '> ' + x[1] + '</label>'; }).join('') + '</div>' +
      '<p class="muted">고른 것: 스타일 ' + esc(ch[0]) + ' · 움직임 ' + esc(ch[1]) + ' · 노래 ' + esc(ch[2]) + '</p>' +
      '<table class="ans">' + ansRows + '</table><div id="voicebox"></div>' +
      '<button type="button" id="delst" class="block">이 학생 자료 지우기</button></div></div>' +
      '<div>' + storyEditor(scenes) +
      '<div class="card">' + promptBlock('Claude 검토 요청 (보완 문장 컨펌)', AVP.reviewPrompt(m)) + '</div>' +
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
      '</div></div></div>';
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
      try { localStorage.setItem(editsKey(s.nick), JSON.stringify(ed)); } catch (e) { /* ignore */ }
      renderStudent(s);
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
          s.edits = loadEdits(s.nick); var m = AVP.model(s);
          return { nick: s.nick, voice_consent: s.consent === 'voice_ok', answers: s.answers, choices: s.choices,
            scenes: AVP.scenes(m).map(function (x) { return { beat: x.slot, student: x.orig, teacher: x.text }; }) };
        }) };
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = 'aivideo-' + code + '.json'; a.click();
    });
  }

  if (code && pin) load(); else showLogin();
})();
