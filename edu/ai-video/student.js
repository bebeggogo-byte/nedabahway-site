/* student.js — 학생·보조선생님 화면. 한 화면에 한 가지 활동만 보여 줍니다.
   모든 자료는 AV.submit() 으로 "올리기"만 하며, 기기에는 진행 위치와 입력 초안만 남습니다. */
(function () {
  'use strict';
  var esc = AV.esc;
  var view = document.getElementById('view');
  var whoEl = document.getElementById('who');
  var leaveBtn = document.getElementById('leave');
  var S = loadSession();

  function loadSession() { try { return JSON.parse(localStorage.getItem('av:session') || 'null'); } catch (e) { return null; } }
  function saveSession() { try { localStorage.setItem('av:session', JSON.stringify(S)); } catch (e) { /* 개인 모드 */ } }
  function draftKey(k) { return 'av:draft:' + (S ? S.code + ':' + S.nick : '') + ':' + k; }
  function getDraft(k) { try { return localStorage.getItem(draftKey(k)) || ''; } catch (e) { return ''; } }
  function setDraft(k, v) { try { localStorage.setItem(draftKey(k), v); } catch (e) { /* ignore */ } }
  function doneKey() { return 'av:done:' + S.code + ':' + S.nick; }
  function getDone() { try { return JSON.parse(localStorage.getItem(doneKey()) || '{}'); } catch (e) { return {}; } }
  function markDone(k) { var d = getDone(); d[k] = 1; try { localStorage.setItem(doneKey(), JSON.stringify(d)); } catch (e) { /* ignore */ } }

  function send(kind, key, value, media) {
    return AV.submit({ code: S.code, nick: S.nick, kind: kind, key: key, value: value, media: media, helper: S.helper })
      .then(function () { markDone(kind + ':' + key); });
  }

  function status(box, p, okText) {
    box.innerHTML = '<p class="muted">보내는 중…</p>';
    return p.then(function () { box.innerHTML = '<p class="saved">' + esc(okText || '보냈어요!') + '</p>'; return true; })
      .catch(function (e) { box.innerHTML = '<p class="err">' + esc(AV.errText(e)) + '</p>'; return false; });
  }

  if (!AV.ready) { document.getElementById('notready').classList.remove('hidden'); return; }

  leaveBtn.addEventListener('click', function () {
    if (!confirm('이 기기에서 나갈까요? (보낸 자료는 선생님께 그대로 남아요)')) return;
    S = null; try { localStorage.removeItem('av:session'); } catch (e) { /* ignore */ }
    renderJoin();
  });

  // ---------- 입장 ----------
  function renderJoin() {
    leaveBtn.classList.add('hidden'); whoEl.textContent = '';
    var code = (new URLSearchParams(location.search).get('c') || '').toUpperCase();
    view.innerHTML =
      '<div class="card">' +
      '<label for="code">학급 코드</label><input id="code" type="text" inputmode="latin" autocomplete="off" maxlength="4" value="' + esc(code) + '" placeholder="예: AB3K">' +
      '<label for="nick">별명 <span class="muted">(진짜 이름 말고)</span></label><input id="nick" type="text" maxlength="20" placeholder="예: 바다고래">' +
      '<label>누가 입력하나요?</label>' +
      '<div class="chips"><button type="button" class="chip" data-m="self" aria-pressed="true">내가 할게요</button>' +
      '<button type="button" class="chip" data-m="helper" aria-pressed="false">보조선생님이 도와줘요</button></div>' +
      '<label class="row" style="align-items:center;font-weight:500"><input id="consent" type="checkbox" style="flex:0 0 28px;height:28px"> 보호자 동의를 받아서 목소리 녹음을 써도 돼요</label>' +
      '<p class="muted">동의가 없으면 목소리 녹음 버튼이 나오지 않아요. 글이나 고르기로 대답해요.</p>' +
      '<button type="button" id="join" class="primary block">시작하기</button><div id="jmsg"></div></div>';
    var mode = 'self';
    view.querySelectorAll('[data-m]').forEach(function (b) {
      b.addEventListener('click', function () {
        mode = b.getAttribute('data-m');
        view.querySelectorAll('[data-m]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
    document.getElementById('join').addEventListener('click', function () {
      var c = document.getElementById('code').value.trim().toUpperCase();
      var n = document.getElementById('nick').value.trim();
      var msg = document.getElementById('jmsg');
      if (c.length !== 4) { msg.innerHTML = '<p class="err">학급 코드 4글자를 넣어 주세요.</p>'; return; }
      if (!n) { msg.innerHTML = '<p class="err">별명을 넣어 주세요.</p>'; return; }
      msg.innerHTML = '<p class="muted">확인 중…</p>';
      AV.classInfo(c).then(function (info) {
        if (!info) { msg.innerHTML = '<p class="err">학급 코드를 다시 확인해 주세요.</p>'; return; }
        if (!info.is_open) { msg.innerHTML = '<p class="err">지금은 학급이 닫혀 있어요.</p>'; return; }
        S = { code: c, nick: n, title: info.title, helper: mode === 'helper', voice: document.getElementById('consent').checked };
        saveSession();
        send('profile', 'consent', S.voice ? 'voice_ok' : 'no_voice').catch(function () { /* 다음 저장 때 다시 */ });
        renderDays();
      }).catch(function (e) { msg.innerHTML = '<p class="err">' + esc(AV.errText(e)) + '</p>'; });
    });
  }

  // ---------- 날짜 고르기 ----------
  var DAYS = [
    { n: 1, title: '1일차', sub: '그림 그리고 움직이기' },
    { n: 2, title: '2일차', sub: '이야기 만들기' },
    { n: 3, title: '3일차', sub: '노래와 목소리' },
    { n: 4, title: '4일차', sub: '나의 꿈, 상영회' }
  ];
  function renderDays() {
    leaveBtn.classList.remove('hidden');
    whoEl.innerHTML = esc(S.title) + ' · <b>' + esc(S.nick) + '</b>' + (S.helper ? ' <span class="badge">보조선생님 입력</span>' : '');
    view.innerHTML = '<div class="card"><h2>오늘은 몇 일차예요?</h2><div class="days">' +
      DAYS.map(function (d) { return '<button type="button" data-d="' + d.n + '">' + d.title + '<small>' + d.sub + '</small></button>'; }).join('') +
      '</div></div>';
    view.querySelectorAll('[data-d]').forEach(function (b) {
      b.addEventListener('click', function () { runDay(Number(b.getAttribute('data-d')), 0); });
    });
  }

  // ---------- 활동 단계 ----------
  function stepsFor(day) {
    var qs = AV.QUESTIONS.filter(function (q) { return q.day === day; });
    var list = [];
    if (day === 1) {
      list.push(stepDrawing);
      list.push(stepFaces);
      list.push(function (box) { stepChoice(box, 'style', '어떤 느낌으로 바꿀까?', 'STYLES'); });
    }
    qs.forEach(function (q) {
      list.push(function (box) { q.choices ? stepChoice(box, q.key, q.text, q.choices) : stepAnswer(box, q); });
    });
    if (day === 1) {
      list.push(function (box) { stepChoice(box, 'motion', '그림이 어떻게 움직이면 좋을까?', 'MOTIONS'); });
      list.push(stepMeta);
    }
    if (day === 3) {
      list.push(function (box) { stepChoice(box, 'genre', '어떤 노래가 좋아?', 'GENRES'); });
      list.push(function (box) { stepAnswer(box, { key: 'song', text: '노래에 넣고 싶은 말이 있어?', hint: '예: 뿌뿌야 같이 놀자' }); });
      list.push(function (box) { stepAnswer(box, { key: 'line', text: '주인공이 하는 말을 한마디 해 줄래?', hint: '예: 안녕! 나는 뿌뿌야', voiceFirst: true }); });
      list.push(stepAiScenes);
    }
    if (day === 4) {
      list.push(function (box) { stepAnswer(box, AV.DREAM); });
      list.push(function (box) {
        box.innerHTML = '<h2>잘했어요!</h2><p>선생님이 영상을 만들고 있어요. 상영회에서 같이 봐요.</p>';
      });
    }
    return list;
  }

  function runDay(day, i) {
    var steps = stepsFor(day);
    if (i >= steps.length) { renderDays(); return; }
    view.innerHTML = '<p class="muted">' + day + '일차 · ' + (i + 1) + ' / ' + steps.length + '</p>' +
      '<div class="steps">' + steps.map(function (_, k) { return '<span class="' + (k <= i ? 'on' : '') + '"></span>'; }).join('') + '</div>' +
      '<div class="card" id="stepbox"></div>' +
      '<div class="row"><button type="button" id="prev">이전</button><button type="button" id="next" class="primary">' + (i === steps.length - 1 ? '끝' : '다음') + '</button></div>';
    steps[i](document.getElementById('stepbox'));
    document.getElementById('prev').addEventListener('click', function () { i === 0 ? renderDays() : runDay(day, i - 1); });
    document.getElementById('next').addEventListener('click', function () { stopAll(); runDay(day, i + 1); });
    window.scrollTo(0, 0);
  }

  function qHead(text) {
    return '<p class="q">' + esc(text) + '</p><button type="button" class="listen" data-say="' + esc(text) + '">소리로 듣기</button>';
  }
  function bindListen(box) {
    box.querySelectorAll('[data-say]').forEach(function (b) { b.addEventListener('click', function () { AV.speak(b.getAttribute('data-say')); }); });
  }

  // 손그림 사진
  function stepDrawing(box) {
    box.innerHTML = qHead('내 그림을 사진으로 찍어요') +
      '<p class="muted">종이를 밝은 곳에 놓고, 그림이 화면에 꽉 차게 찍어요. 얼굴 사진은 찍지 않아요.</p>' +
      '<label class="btn primary block" for="pic">사진 찍기 / 고르기</label>' +
      '<input id="pic" type="file" accept="image/*" capture="environment" class="hidden">' +
      '<img id="pv" class="preview hidden" alt="내가 찍은 손그림 미리보기"><div id="st"></div>';
    bindListen(box);
    box.querySelector('#pic').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      var st = box.querySelector('#st');
      AV.shrinkImage(f).then(function (dataUrl) {
        var pv = box.querySelector('#pv'); pv.src = dataUrl; pv.classList.remove('hidden');
        status(st, send('drawing', 'main', '', dataUrl), '그림을 보냈어요!');
      }).catch(function () { st.innerHTML = '<p class="err">사진을 읽지 못했어요. 다시 찍어 주세요.</p>'; });
    });
  }

  // 같은 친구의 표정 그림 (선택). 영상에서 장면 기분에 맞게 바뀝니다.
  function stepFaces(box) {
    var FACES = [['happy', '기쁜 얼굴'], ['sad', '슬픈 얼굴']];
    box.innerHTML = qHead('표정 그림도 찍어요') +
      '<p class="muted">같은 친구를 기쁜 얼굴, 슬픈 얼굴로 한 장씩 더 그려서 찍어요. 안 해도 괜찮아요. 흰 종이에 진하게 그리면 영상에서 예쁘게 오려져요.</p>' +
      FACES.map(function (f) {
        return '<label class="btn block" for="face_' + f[0] + '">' + f[1] + ' 찍기</label>' +
          '<input id="face_' + f[0] + '" type="file" accept="image/*" capture="environment" class="hidden" data-face="' + f[0] + '">' +
          '<img class="preview hidden" data-pv="' + f[0] + '" alt="' + f[1] + ' 그림 미리보기">';
      }).join('') + '<div id="st"></div>';
    bindListen(box);
    box.querySelectorAll('[data-face]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0], k = inp.getAttribute('data-face'), st = box.querySelector('#st');
        if (!f) return;
        AV.shrinkImage(f).then(function (dataUrl) {
          var pv = box.querySelector('[data-pv="' + k + '"]'); pv.src = dataUrl; pv.classList.remove('hidden');
          status(st, send('drawing', k, '', dataUrl), '표정 그림을 보냈어요!');
        }).catch(function () { st.innerHTML = '<p class="err">사진을 읽지 못했어요. 다시 찍어 주세요.</p>'; });
      });
    });
  }

  // (선택) Gemini 로 만든 장면 그림 보내기 — 만 14세 이상, 보호자 동의, 내 구글 계정이 있는 학생만
  function stepAiScenes(box) {
    var name = getDraft('q1') || '내 친구';
    var said = function (k) { var v = getDraft(k); return v && v !== AV.UNSURE ? v : ''; };
    var place = AV.find('PLACES', getDraft('q3'));
    var ga = AV.josa(name, '이/가'), reul = AV.josa(name, '을/를');
    var beats = [
      ga + (place ? ' ' + place.label + '에 있는 모습' : ' 웃으며 인사하는 모습') + (said('q2') ? ', 옆에 ' + said('q2') : ''),
      ga + ' 하고 싶은 것을 생각하는 모습' + (said('q4') ? ': ' + said('q4') : ''),
      said('q5') ? name + '에게 생긴 일: ' + said('q5') : ga + ' 조금 속상한 모습',
      said('q7') ? reul + ' 도와준 일: ' + said('q7') : reul + ' 친구가 도와주는 모습',
      said('q8') ? '마지막: ' + said('q8') : ga + ' 기뻐하는 모습'
    ];
    var prompt = function (b) { return '첨부한 그림 속 친구를 모양과 색 그대로 써서, 이 장면을 그려 줘: ' + b + '. 단순한 색, 부드러운 느낌, 글자 없이, 가로 그림(16:9).'; };
    box.innerHTML = qHead('AI로 그린 장면 그림 보내기') +
      '<p class="muted"><b>안 해도 돼요.</b> 선생님이 막대 인형극으로 영상을 만들어 줘요. ' +
      '내 구글 계정으로 Gemini를 쓰는 친구만 해요(만 14세 이상, 보호자 동의). 얼굴 사진은 올리지 않아요.</p>' +
      '<ol class="muted"><li>Gemini 앱을 열어요.</li><li>내 손그림 사진을 첨부해요.</li><li>아래 "복사"를 눌러 붙여 넣어요.</li><li>나온 그림을 저장하고 여기서 보내요.</li></ol>' +
      '<a class="btn block" href="https://gemini.google.com/app" target="_blank" rel="noopener">Gemini 열기</a>' +
      beats.map(function (b, i) {
        return '<h3>장면 ' + (i + 1) + '</h3><p>' + esc(b) + '</p>' +
          '<div class="row"><button type="button" data-copy="' + i + '">문장 복사</button>' +
          '<label class="btn primary" for="ai' + (i + 1) + '">그림 보내기</label></div>' +
          '<input id="ai' + (i + 1) + '" type="file" accept="image/*" class="hidden" data-ai="' + (i + 1) + '">' +
          '<img class="preview hidden" data-aipv="' + (i + 1) + '" alt="장면 ' + (i + 1) + ' 그림 미리보기">';
      }).join('') + '<div id="st"></div>';
    bindListen(box);
    box.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = prompt(beats[Number(b.getAttribute('data-copy'))]);
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = '복사했어요'; })
          .catch(function () { window.prompt('길게 눌러 복사해요', t); });
      });
    });
    box.querySelectorAll('[data-ai]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0], k = inp.getAttribute('data-ai'), st = box.querySelector('#st');
        if (!f) return;
        AV.shrinkImage(f).then(function (dataUrl) {
          var pv = box.querySelector('[data-aipv="' + k + '"]'); pv.src = dataUrl; pv.classList.remove('hidden');
          status(st, send('drawing', 'ai' + k, '', dataUrl), '장면 ' + k + ' 그림을 보냈어요!');
        }).catch(function () { st.innerHTML = '<p class="err">사진을 읽지 못했어요.</p>'; });
      });
    });
  }

  // 고르기 (3개 + 잘 모르겠어요)
  function stepChoice(box, key, text, listName) {
    var list = AV.LISTS[listName];
    var prev = getDraft(key);
    box.innerHTML = qHead(text) + '<div class="chips">' +
      list.map(function (o) { return '<button type="button" class="chip" data-v="' + o.id + '" aria-pressed="' + (prev === o.id) + '">' + esc(o.label) + '</button>'; }).join('') +
      '<button type="button" class="chip unsure" data-v="unsure" aria-pressed="' + (prev === 'unsure') + '">' + AV.UNSURE + '</button>' +
      '</div><div id="st"></div>';
    bindListen(box);
    box.querySelectorAll('[data-v]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-v');
        box.querySelectorAll('[data-v]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        setDraft(key, v);
        var label = v === 'unsure' ? AV.UNSURE : AV.find(listName, v).label;
        status(box.querySelector('#st'), send('choice', key, v), '"' + label + '" 보냈어요!');
      });
    });
  }

  // 말하기·쓰기 대답
  var recorder = null, recStream = null, recTimer = null;
  function stopAll() {
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) { /* ignore */ }
    if (recStream) recStream.getTracks().forEach(function (t) { t.stop(); });
    recorder = null; recStream = null; clearInterval(recTimer);
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }

  function stepAnswer(box, q) {
    var canRec = S.voice && window.MediaRecorder && navigator.mediaDevices;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var recHtml = canRec ? '<h3>목소리로 대답하기</h3><div class="row"><button type="button" class="rec" id="rec">녹음 시작</button><span class="timer" id="rt"></span></div><audio id="ap" controls class="hidden" style="width:100%;margin-top:8px"></audio><div id="rst"></div>' : '';
    var typeHtml = '<h3>' + (S.helper ? '학생 대답 받아 적기' : '글로 대답하기') + '</h3>' +
      (S.helper ? '<button type="button" id="wait" class="listen">10초 기다리기</button> <span class="timer" id="wt"></span><p class="muted">먼저 답을 말해 주지 말고 "네 생각은?" 하고 물어봐 주세요. 학생 말 그대로 적어요.</p>' : '') +
      '<textarea id="tx" maxlength="300" placeholder="' + esc(q.hint || '') + '">' + esc(getDraft(q.key)) + '</textarea>' +
      (SR ? '<button type="button" id="stt" class="listen">말로 받아쓰기</button> ' : '') +
      '<div class="row" style="margin-top:10px"><button type="button" id="save" class="primary">보내기</button><button type="button" id="uns" class="unsure">' + AV.UNSURE + '</button></div><div id="st"></div>';
    box.innerHTML = qHead(q.text) + (q.voiceFirst ? recHtml + typeHtml : typeHtml + recHtml);
    bindListen(box);
    var tx = box.querySelector('#tx');
    tx.addEventListener('input', function () { setDraft(q.key, tx.value); });
    box.querySelector('#save').addEventListener('click', function () {
      var v = tx.value.trim();
      if (!v) { box.querySelector('#st').innerHTML = '<p class="err">대답을 적어 주세요. 어려우면 "잘 모르겠어요"를 눌러요.</p>'; return; }
      status(box.querySelector('#st'), send('answer', q.key, v));
    });
    box.querySelector('#uns').addEventListener('click', function () {
      tx.value = AV.UNSURE; setDraft(q.key, AV.UNSURE);
      status(box.querySelector('#st'), send('answer', q.key, AV.UNSURE), '괜찮아요! 보냈어요.');
    });
    var wait = box.querySelector('#wait');
    if (wait) wait.addEventListener('click', function () {
      var n = 10, wt = box.querySelector('#wt'); wt.textContent = n;
      var t = setInterval(function () { n -= 1; wt.textContent = n > 0 ? n : '이제 물어봐요'; if (n <= 0) clearInterval(t); }, 1000);
    });
    var stt = box.querySelector('#stt');
    if (stt) stt.addEventListener('click', function () {
      try {
        var r = new SR(); r.lang = 'ko-KR'; r.interimResults = false; r.maxAlternatives = 1;
        stt.textContent = '듣고 있어요…';
        r.onresult = function (ev) { var t = ev.results[0][0].transcript; tx.value = (tx.value ? tx.value + ' ' : '') + t; setDraft(q.key, tx.value); };
        r.onend = function () { stt.textContent = '말로 받아쓰기'; };
        r.onerror = function () { stt.textContent = '다시 눌러 주세요'; };
        r.start();
      } catch (e) { stt.textContent = '이 기기에서는 안 돼요'; }
    });
    if (canRec) bindRecorder(box, q.key);
  }

  function bindRecorder(box, key) {
    var btn = box.querySelector('#rec'), rt = box.querySelector('#rt'), ap = box.querySelector('#ap'), rst = box.querySelector('#rst');
    btn.addEventListener('click', function () {
      if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        recStream = stream;
        var chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        recorder.onstop = function () {
          clearInterval(recTimer); btn.classList.remove('on'); btn.textContent = '다시 녹음';
          stream.getTracks().forEach(function (t) { t.stop(); });
          var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          ap.src = URL.createObjectURL(blob); ap.classList.remove('hidden');
          AV.blobToDataUrl(blob).then(function (d) {
            if (d.length > AV.MAX_MEDIA) { rst.innerHTML = '<p class="err">너무 길어요. 짧게 다시 녹음해 주세요.</p>'; return; }
            // MIME 의 ;codecs=... 는 서버 검사에 맞게 정리
            d = d.replace(/^data:([^;,]+)[^,]*?;base64,/, 'data:$1;base64,');
            status(rst, send('voice', key, '', d), '목소리를 보냈어요!');
          });
        };
        recorder.start();
        btn.classList.add('on'); btn.textContent = '녹음 멈추기';
        var s = 0; rt.textContent = '0초';
        recTimer = setInterval(function () { s += 1; rt.textContent = s + '초'; if (s >= 30) recorder.stop(); }, 1000);
      }).catch(function () { rst.innerHTML = '<p class="err">마이크를 쓸 수 없어요. 글로 대답해 주세요.</p>'; });
    });
  }

  // Meta Animated Drawings 연결
  function stepMeta(box) {
    box.innerHTML = qHead('내 그림을 움직이게 해 봐요') +
      '<ol><li>아래 버튼을 눌러 Meta 그림 움직이기 사이트를 열어요.</li>' +
      '<li>내 손그림 사진을 올리고, 몸 위치 점을 확인해요. (어른이 도와줘요)</li>' +
      '<li>움직임을 고르고, 완성된 영상을 저장해요.</li>' +
      '<li>여기로 돌아와서 저장한 영상을 올려요.</li></ol>' +
      '<a class="btn block" href="' + AV.META_URL + '" target="_blank" rel="noopener">Meta 그림 움직이기 열기</a>' +
      '<label class="btn primary block" for="anim">움직이는 그림 올리기</label>' +
      '<input id="anim" type="file" accept="image/gif,video/*" class="hidden">' +
      '<p class="muted">사이트가 열리지 않으면 건너뛰어도 돼요. 선생님이 다른 방법으로 움직이게 해 줄 거예요.</p><div id="st"></div>';
    bindListen(box);
    box.querySelector('#anim').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      var st = box.querySelector('#st');
      if (!f) return;
      AV.blobToDataUrl(f).then(function (d) {
        if (d.length > AV.MAX_MEDIA) { st.innerHTML = '<p class="err">파일이 너무 커요(약 3MB까지). 선생님께 파일을 직접 주세요.</p>'; return; }
        status(st, send('animated', 'main', f.type, d), '움직이는 그림을 보냈어요!');
      });
    });
  }

  if (S && S.code && S.nick) renderDays(); else renderJoin();
})();
