/* prompts.js — 학생 자료 → 5칸 이야기, 장면 내레이션, ChatGPT·Gemini(이미지·영상·노래) 프롬프트.
   원칙: 학생 말은 고치지 않고 그대로 넣습니다. 모르는 칸은 [선생님 확인] 으로 남깁니다.
   화면 자극을 줄이려고 모든 시각 프롬프트에 "단순한 색·느린 움직임·번쩍임 없음"을 붙입니다. */
window.AVP = (function () {
  'use strict';
  var J = AV.josa, U = AV.UNSURE;
  var TODO = '[선생님 확인]';
  var CALM = 'Simple shapes, at most 4 main colors, soft pastel tones, plain uncluttered background, no text or letters, no flashing lights, no scary elements.';

  function said(v) { return v && v !== U ? String(v).trim() : ''; }
  function sentence(v) { v = said(v); if (!v) return ''; return /[.!?…~요다]$/.test(v) ? v : v + '.'; }
  function opt(list, id) { return id && id !== 'unsure' ? AV.find(list, id) : null; }

  // 학생 자료 묶음 → 이야기 모델
  function model(st) {
    var a = st.answers, c = st.choices;
    var style = opt('STYLES', c.style) || AV.STYLES[0];
    var motion = opt('MOTIONS', c.motion) || AV.MOTIONS[0];
    var place = opt('PLACES', a.q3 || c.q3);
    var genre = opt('GENRES', c.genre) || AV.GENRES[0];
    var f1 = opt('FEELINGS', a.q6 || c.q6), f2 = opt('FEELINGS', a.q9 || c.q9);
    var name = said(a.q1) || (st.nick + '의 친구');
    return {
      nick: st.nick, name: name, likes: said(a.q2), place: place, want: said(a.q4), but: said(a.q5),
      so: said(a.q7), fin: said(a.q8), f1: f1, f2: f2, style: style, motion: motion, genre: genre,
      song: said(a.song), line: said(a.line), dream: said(a.dream),
      storyType: opt('STORY_TYPES', c.q0), edits: st.edits || [], voiceOk: st.consent === 'voice_ok',
      look: said(st.look), hasRef: !!st.photo
    };
  }

  // 얼굴·모양이 바뀌지 않게: 선생님이 등록한 고정 외모 문장을 모든 프롬프트에 똑같이 반복합니다.
  function lockLine(m) {
    return 'Fixed character look (repeat exactly, never change): ' + (m.look || 'same shape, colors and proportions as the reference image') + '.' +
      (m.hasRef ? ' Use the attached fixed character reference image as the only source of identity.' : '');
  }
  // 앞 장면의 마지막 장면과 이어지게(시작·끝 프레임 연결)
  function linkLine(i) {
    return i === 0 ? 'This is the first scene; end on a calm still pose.' :
      'Continue from the last frame of scene ' + i + ' (same character, light and setting)' +
      (i < 4 ? ', and end on a calm still pose so scene ' + (i + 2) + ' can start from it.' : ', and end on a calm happy still pose.');
  }

  // 5장면 내레이션 (학생 말 그대로 + 짧은 연결 문장)
  function scenes(m) {
    var n = m.name;
    var s1 = J(n, '은/는') + ' ' + (m.place ? m.place.label + '에 살아요.' : TODO + ' 살아요.') +
      (m.likes ? ' ' + J(m.likes, '을/를') + ' 좋아해요.' : '');
    var s2 = J(n, '은/는') + ' 하고 싶은 게 있어요. ' + (m.want ? '"' + m.want + '"' : TODO);
    // 감정 라벨은 이미 "~요" 형태(신나요, 속상해요)라 그대로 문장 끝에 붙입니다
    var s3 = '그런데 ' + (sentence(m.but) || TODO) + (m.f1 ? ' ' + J(n, '은/는') + ' 마음이 ' + m.f1.label + '.' : '');
    var s4 = '그래서 ' + (sentence(m.so) || TODO);
    var s5 = '마침내 ' + (sentence(m.fin) || TODO) + (m.f2 ? ' 지금 ' + J(n, '은/는') + ' ' + m.f2.label + '.' : '');
    var list = [
      { slot: '누가', text: s1, act: m.motion.en, en: 'introduce the character in its home' },
      { slot: '원하는 것', text: s2, act: 'looks up with hopeful eyes, thinking about a wish', en: 'the character wishes for something' },
      { slot: '그런데', text: s3, act: 'pauses and looks a little worried, then takes a breath', en: 'a small problem happens (keep it gentle, not scary)' },
      { slot: '그래서', text: s4, act: 'tries again with help, moving slowly and carefully', en: 'the character tries to solve it, maybe with a friend' },
      { slot: '마침내', text: s5, act: m.motion.en + ', surrounded by soft light', en: 'happy ending' }
    ];
    // 선생님이 보완한 문장이 있으면 그 문장으로 모든 프롬프트를 만듭니다. 학생 원문은 orig 에 남깁니다.
    list.forEach(function (s, i) { s.orig = s.text; if (m.edits && m.edits[i]) s.text = m.edits[i]; });
    if (m.storyType) list.forEach(function (s) { s.en += '; overall tone: ' + m.storyType.en; });
    return list;
  }

  // 문장마다 보완 가이드: 무엇을 넣으면 화면으로 만들기 쉬운지
  var GUIDE = [
    ['주인공 이름을 문장 맨 앞에 둡니다.', '어디인지 보이는 장소 하나(바다, 숲, 학교)를 넣습니다.', '좋아하는 것을 화면에 보이는 물건으로 바꿉니다. 예: 노래 → 노래하는 마이크'],
    ['하고 싶은 것을 학생 말 그대로 따옴표 안에 둡니다.', '그 마음이 보이는 행동 하나를 덧붙입니다. 예: 창밖을 바라봐요.'],
    ['무슨 일이 생겼는지 눈에 보이는 사건 하나로 씁니다. 예: 비가 와요, 길을 잃어요.', '무섭거나 다치는 장면은 부드럽게 바꿉니다.', '감정은 한 가지만 씁니다.'],
    ['누가, 무엇으로 도와줬는지 씁니다.', '움직임 동사 하나를 넣습니다. 예: 우산을 씌워 줘요.'],
    ['처음 하고 싶던 것이 이루어지는 장면으로 끝냅니다.', '마지막 감정을 한 가지로 씁니다.', '주인공 대사가 있으면 여기에 넣습니다.']
  ];
  var COMMON = ['학생이 한 말은 지우거나 바꾸지 않습니다. 덧붙이기만 합니다.', '한 문장은 40자 안쪽, 한 장면에 행동 하나.', '학생에게 "이렇게 바꿔도 될까?" 하고 읽어 주고 고개를 끄덕이면 확정합니다.'];

  function guide(i) { return GUIDE[i].concat(COMMON); }

  // 선생님 보완 문장 → Claude 컨펌 요청
  function reviewPrompt(m) {
    var sc = scenes(m);
    return '특수학급 AI 영상 수업의 스토리 검토를 부탁해. 학생 "' + m.nick.trim() + '"의 원래 문장과 선생님이 보완한 문장이야.\n' +
      '각 장면마다 확인해 줘: (1) 학생 말이 빠지거나 바뀌지 않았나 (2) 화면으로 보이는 행동이 하나 있나 (3) 감정은 하나인가 (4) 40자 안쪽인가 (5) 무섭거나 자극적인 표현이 없나 (6) 조사(이/가, 은/는, 을/를)가 맞나.\n' +
      '통과는 "확정", 고칠 곳은 고친 문장 하나만 제안해 줘. 학생 말을 더 멋지게 바꾸지는 마.\n' +
      (m.storyType ? '학생이 원한 이야기: ' + m.storyType.label + '\n' : '') + '\n' +
      sc.map(function (s, i) { return (i + 1) + '. [' + s.slot + ']\n   학생 원문: ' + s.orig + '\n   보완 문장: ' + s.text; }).join('\n');
  }

  function story5(m) {
    return scenes(m).map(function (s, i) { return (i + 1) + '. [' + s.slot + '] ' + s.text; }).join('\n');
  }

  function characterPrompt(m) {
    return '첨부한 손그림을 캐릭터로 바꿔 줘.\n' +
      '- 학생이 그린 모양, 선, 색, 비율을 최대한 그대로 살려 줘. 새 팔다리나 장식을 더하지 마.\n' +
      '- 스타일: ' + m.style.label + ' (' + m.style.en + ')\n' +
      '- 캐릭터 이름: ' + m.name + (m.likes ? ' / 좋아하는 것: ' + m.likes : '') + '\n' +
      (m.look ? '- 고정 외모(앞으로 모든 장면에서 똑같이 유지): ' + m.look + '\n' : '') +
      '- 흰 배경, 정면, 전신 한 명만. 글자는 넣지 마.\n' +
      '- ' + CALM;
  }

  function scenePrompts(m) {
    return scenes(m).map(function (s, i) {
      return {
        image: 'Use the attached character exactly as it looks (same shape and colors). Create scene ' + (i + 1) + ' of 5 for a short picture-book video, 16:9.\n' +
          lockLine(m) + '\n' +
          'Scene goal: ' + s.en + '.\n' + linkLine(i) + '\n' +
          'Setting: ' + (m.place ? m.place.en : 'a warm friendly place') + '.\n' +
          'Style: ' + m.style.en + '. ' + CALM + '\n' +
          '장면 내용(학생 이야기): ' + s.text,
        video: 'Animate the attached image into an 8-second clip.\n' +
          'The character ' + s.act + '.\n' +
          'Slow gentle movement, steady camera (slow push-in at most), no cuts, no flashing, no text on screen, calm pace suitable for children with sensory sensitivity. Keep the character design identical.\n' +
          lockLine(m) + ' ' + linkLine(i) + '\n' +
          '장면 내용(학생 이야기): ' + s.text
      };
    });
  }

  function songPrompt(m) {
    return '30초 길이의 한국어 어린이 노래를 만들어 줘.\n' +
      '- 분위기: ' + m.genre.label + ' (' + m.genre.en + ')\n' +
      '- 가사는 짧은 4줄, 쉬운 낱말, 같은 말을 반복해 따라 부르기 쉽게.\n' +
      '- 주인공: ' + m.name + (m.likes ? ', 좋아하는 것: ' + m.likes : '') + '\n' +
      (m.song ? '- 꼭 넣을 말(학생 말 그대로): "' + m.song + '"\n' : '') +
      '- 이야기 요약: ' + story5(m).replace(/\n/g, ' ');
  }

  // 사례 8 방식: ChatGPT·Gemini 에 한 번에 붙여 넣는 총괄 프롬프트
  function masterPrompt(m) {
    return '너는 특수학급 AI 영상 수업의 제작 보조야. 아래는 발달장애 학생 "' + m.nick.trim() + '"' + J(m.nick, '이/가').slice(-1) + ' 손그림과 함께 말한 이야기야.\n' +
      '규칙: 학생이 한 말은 고치거나 더 멋지게 바꾸지 마. 빈칸([선생님 확인])만 학생 말과 어울리게 아주 짧게 제안하고 표시해 줘. 무섭거나 슬픈 장면은 부드럽게.\n\n' +
      '[5칸 이야기]\n' + story5(m) + '\n\n' +
      '[고른 것] 스타일: ' + m.style.label + ' / 움직임: ' + m.motion.label + ' / 노래: ' + m.genre.label + '\n' +
      (m.line ? '[주인공 대사] "' + m.line + '"\n' : '') +
      '\n해 줄 일:\n1) 장면 5개 각각: 내레이션 한 문장(학생 말 유지), 이미지 프롬프트, 8초 영상 프롬프트(느린 움직임·번쩍임 없음).\n' +
      '2) 30초 노래 가사 4줄.\n3) 전체 영상 제목 1개.\n표로 정리해 줘.';
  }

  function narration(m) {
    return scenes(m).map(function (s) { return s.text; }).join('\n') + (m.line ? '\n' + m.name + ': "' + m.line + '"' : '');
  }

  // 사례 9 방식: 학급 꿈 모음 → 엔딩 장면
  function dreamsPrompt(list) {
    var lines = list.map(function (d) { return '- ' + d.nick + ' (' + d.name + '): ' + d.dream; }).join('\n');
    return {
      text: lines,
      image: 'Create one wide 16:9 ending scene for a class video: all the attached student characters stand together happily on a gentle hill by the sea in Jeju, ' +
        'each one holding or near a small symbol of their dream. Keep every character exactly as designed. ' + CALM + '\n학생들의 꿈:\n' + lines,
      video: 'Animate the attached ending scene for 10 seconds: the characters wave slowly together, soft clouds drift, very slow camera pull-back. No text, no flashing, calm pace.',
      captions: list.map(function (d) { return d.nick + '의 꿈: ' + d.dream; }).join('\n')
    };
  }

  // Higgsfield "@요소" 방식: 기준 이미지 1장 + 캐릭터 요소는 정체성 참고용으로만, 나머지는 그대로 둡니다.
  // 사람 얼굴 바꾸기에는 쓰지 않습니다(학생 얼굴·실존 인물 금지). 그림 캐릭터 일관성 유지에만 씁니다.
  function elementTag(m) { return '@' + m.name.replace(/\s+/g, '_'); }
  // 손그림 캐릭터 시트(여러 각도) → Higgsfield Element 등록용. 사람 얼굴 사진은 쓰지 않습니다.
  function characterSheetPrompt(m) {
    return 'Create a character reference sheet (model sheet) of the exact same drawn character as the attached image (a student\'s hand drawing or its character version).\n' +
      'LAYOUT\n- One single image, 2 rows x 4 columns = 8 equal panels, thin white gutters\n- Full body in every panel, identical character size and ground line in all 8 panels\n' +
      'ANGLES\nRow 1: (1) front (2) three-quarter left (3) left side (4) back\nRow 2: (5) front, waving (6) three-quarter right (7) right side (8) front, happy jump\n' +
      'IDENTITY LOCK - must be identical in every panel\nSame body shape, same proportions, same line thickness, same colors and patterns as the drawing. Keep the hand-drawn charm; do not add new limbs, clothes, accessories or a realistic face.\n' +
      'STYLE\n' + m.style.en + '. Simple shapes, at most 4 main colors.\n' +
      'SET\nSeamless medium gray backdrop (#B0B0B0), flat even soft lighting, no shadows clutter.\n' +
      'DO NOT INCLUDE\nNo text, no labels, no numbers, no arrows, no watermark, no props, no background objects.\n\n' +
      '완성되면 Higgsfield [Element] → [My Element] → [추가]에 이 시트를 올리고 이름을 "' + elementTag(m).slice(1) + '"로 저장하세요. 이후 프롬프트에서 ' + elementTag(m) + ' 로 부릅니다.';
  }

  // 노션 가이드의 LOCKED / AUTO-DIRECT 구조를 수업 규칙(느림·단순·번쩍임 없음)에 맞춘 장면 영상 프롬프트
  function higgsfieldScene(m, i) {
    var s = scenes(m)[i], tag = elementTag(m);
    return 'Create a short animated clip of the ' + tag + ' element character. Use the ' + tag + ' element (and the attached scene image, if any) as the strict and only source of the character\'s identity.\n\n' +
      '■ DURATION — 5s: setup -> action -> small payoff. One continuous shot, no cuts.\n\n' +
      '■ IDENTITY — LOCKED\nSame body shape, line thickness, colors and proportions as the student\'s drawing. Never substitute a generic character. No realistic human face.\n' + lockLine(m) + '\n\n' +
      '■ CONTINUITY\n' + linkLine(i) + '\n\n' +
      '■ ART STYLE — LOCKED\n' + m.style.en + '. ' + CALM + '\n\n' +
      '■ CHARACTER SCALE — LOCKED\nCharacter about 30-40% of frame height, medium-wide shot, calm space around it.\n\n' +
      '■ SCENE (student story, keep the meaning exactly)\n' + s.text + '\nAction: the character ' + s.act + '. Setting: ' + (m.place ? m.place.en : 'a warm friendly place') + '. Goal: ' + s.en + '.\n\n' +
      '■ AUTO-DIRECT\nAdd gentle secondary motion (blinking, small head bob). Soft warm light. Camera locked-off or very slow push-in.\n\n' +
      '■ NEGATIVE\nNo text, captions, logos or UI. No flashing, flicker, strobe or fast motion. No scary elements. No extra characters unless the scene names a friend. No distorted or extra limbs. No identity drift.';
  }
  // Claude(+Higgsfield 연결)에 한 번에 붙여 넣는 인물별 일괄 제작 지시문. 대괄호 변수만 바꿔 다시 쓸 수 있습니다.
  function claudeBatchPrompt(m) {
    var sc = scenes(m), tag = elementTag(m);
    return '너는 특수학급 AI 영상 수업의 제작 보조야. Higgsfield가 연결돼 있으면 직접 생성하고, 아니면 단계별 프롬프트만 정리해 줘.\n\n' +
      '[변수 — 이 부분만 바꿔서 다시 쓸 수 있어]\n' +
      '- 주인공: ' + m.name + ' (학생 별명: ' + m.nick.trim() + ')\n' +
      '- 고정 외모: ' + (m.look || TODO) + '\n' +
      '- 기준 이미지: ' + (m.hasRef ? '첨부한 고정 인물 사진' : TODO + ' (대시보드 "고정 인물" 탭에서 등록)') + '\n' +
      '- 스타일: ' + m.style.label + ' (' + m.style.en + ') / 움직임: ' + m.motion.label + ' / 장소: ' + (m.place ? m.place.label : TODO) + '\n' +
      '- Higgsfield 요소 이름: ' + tag + '\n\n' +
      '[순서]\n' +
      '1) 기준 이미지로 캐릭터 시트를 만들어 ' + tag + ' 요소로 등록한다 (얼굴·모양 고정).\n' +
      '2) 아래 5장면 이미지를 ' + tag + ' 요소와 고정 외모 문장을 넣어 하나씩 만든다. 한 번에 한 가지만 바꾼다.\n' +
      '3) 장면 이미지마다 5~8초 영상을 만든다. 앞 장면의 마지막 프레임에서 다음 장면이 시작되게 이어 붙인다.\n' +
      '4) 장면마다 결과를 보여 주고, 얼굴·색이 기준과 달라지면 다시 만든다.\n\n' +
      '[규칙] 학생 문장은 바꾸지 마. 색 4가지 안쪽, 느린 움직임, 번쩍임·무서운 요소·글자 없음. 사람 얼굴 사진·실명 사용 금지.\n\n' +
      '[5장면]\n' + sc.map(function (s, i) { return (i + 1) + '. [' + s.slot + '] ' + s.text + ' — 움직임: ' + s.act; }).join('\n');
  }

  function posterPrompt(title, dateText) {
    return 'Use image 1 (the class group picture or ending scene) as the base image. Keep every character, color, composition and drawing texture of image 1 completely unchanged.\n' +
      'Add only a clean title at the bottom: "' + title + '" and a small date line under it: "' + dateText + '". Use rounded bold Korean lettering, high contrast, no other text.\n' +
      'Do not regenerate or modify any area outside the title band. Poster ratio 2:3.';
  }

  // CapCut·Dreamina AI 캔버스용 과업지시서 (사용자 제공 양식의 항목 순서를 그대로 따름)
  function taskOrder(m, classTitle, owner) {
    var today = new Date().toISOString().slice(0, 10);
    var sc = scenes(m), sp = scenePrompts(m);
    return '# 과업지시서 (클로드 협업용)\n\n' +
      '## 1. 기본 과업 정보\n\n| 항목 | 내용 |\n| --- | --- |\n' +
      '| 과업 제목 | ' + m.name + ' 그림 동화 영상 (학생 별명: ' + m.nick.trim() + ') |\n' +
      '| 요청일 | ' + today + ' |\n| 예상 완료일 | 4일차 상영회 전 |\n' +
      '| 담당자 | ' + (owner || '담당 선생님') + ' |\n| 협업 대상 | 클로드 AI 어시스턴트, CapCut·Dreamina AI 캔버스 |\n\n' +
      '## 2. 과업 배경 및 목표\n\n### 과업 배경\n\n' + (classTitle || '특수학급') + ' 4일 AI 영상 수업. 학생이 손그림을 그리고 질문에 답한 내용(학생 말 그대로)을 선생님이 보완해 확정한 5장면 이야기로 짧은 영상을 만든다. 학생은 재료(그림·말·고르기)를 맡고, AI 조작은 선생님이 한다.\n\n' +
      '### 최종 목표\n\n' +
      '- [ ] 목표 1: 손그림 모양과 색이 알아보이는 캐릭터로 5장면 영상(장면당 5~8초, 전체 30~40초) 완성\n' +
      '- [ ] 목표 2: 학생 문장이 내레이션·자막에 빠짐없이 들어가고, 화면 자극(번쩍임·복잡한 색·빠른 컷)이 없을 것\n' +
      '- [ ] 목표 3: 4일차 상영회에서 학급 합본으로 재생 (파일명 NN_' + m.nick.trim() + '.mp4, 16:9)\n\n' +
      '## 3. 작업 범위\n\n### 포함 사항\n\n1. 손그림 → 캐릭터 이미지 1장 (스타일: ' + m.style.label + ')\n2. 장면 이미지 5장과 장면 영상 5개\n3. 30초 노래(' + m.genre.label + '), 내레이션·자막, 합본 편집\n\n' +
      '### 제외 사항\n\n1. 사람 얼굴 사진·실명·학교 이름 사용\n2. 학생 문장을 바꾸거나 새 줄거리 추가\n3. 동의 없는 학생 실제 목소리 사용' + (m.voiceOk ? ' (이 학생은 보호자 동의 있음)' : ' (이 학생은 동의 없음: 자막 또는 AI 음성만)') + '\n\n' +
      '## 4. 상세 요구사항\n\n### 필수 준수 조건\n\n' +
      '- 캐릭터는 손그림과 같은 모양·선·색·비율을 유지하고 팔다리·장식을 새로 더하지 않는다\n' +
      '- 색은 4가지 안쪽, 배경 단순, 글자 넣지 않기, 번쩍임·무서운 요소 금지, 느린 움직임과 고정 카메라\n' +
      '- 문제 장면은 부드럽게, 끝은 행복하게. 톤: ' + (m.storyType ? m.storyType.label : '따뜻한 이야기') + '\n' +
      '- 참고: 대시보드 프롬프트, 스킬 .claude/skills/aivideo-studio/SKILL.md\n\n' +
      '### 확정된 5장면\n\n| 장면 | 내레이션(확정 문장) | 움직임 |\n| --- | --- | --- |\n' +
      sc.map(function (s, i) { return '| ' + (i + 1) + ' ' + s.slot + ' | ' + s.text.replace(/\|/g, '/') + ' | ' + s.act + ' |'; }).join('\n') + '\n\n' +
      '### 장면별 생성 프롬프트\n\n' + sp.map(function (p, i) { return '**장면 ' + (i + 1) + ' 이미지**\n\n```\n' + p.image + '\n```\n\n**장면 ' + (i + 1) + ' 영상**\n\n```\n' + p.video + '\n```\n'; }).join('\n') + '\n' +
      '### 결과물 요건\n\n| 결과물 종류 | 예시 | 요구 사항 | 개수 |\n| --- | --- | --- | --- |\n' +
      '| 이미지 | 캐릭터, 장면 | 16:9, 단순한 색, 글자 없음 | 캐릭터 1 + 장면 5 |\n' +
      '| 영상 | 장면 클립 | 5~8초, 느린 움직임, 번쩍임 없음 | 5 |\n' +
      '| 오디오 | 노래, 내레이션 | 노래 30초, 쉬운 4줄 가사 | 각 1 |\n' +
      '| 기타 | 합본 | 자막 포함 mp4, 30~40초 | 1 |\n\n' +
      '## 5. 작업 진행 가이드\n\n1. 전체 흐름을 분석해 초기 계획을 제안한다\n2. 캐릭터 이미지가 나오면 손그림과 비교해 확인을 받는다 (주요 의사결정 지점)\n3. 생성 실패·크레딧 부족·모양 변형이 생기면 즉시 알리고 대안을 제시한다\n4. 합본 시사 후 수정 요청을 반영해 최종본을 만든다\n\n' +
      '## 6. 참고 자료\n\n- 학생 손그림: ' + m.nick.trim() + '_drawing.jpg (대시보드에서 내려받아 첨부)\n- 움직이는 그림(있으면): ' + m.nick.trim() + '_animated\n- 노래 프롬프트: 대시보드 ⑤\n';
  }

  return { model: model, claudeBatchPrompt: claudeBatchPrompt, guide: guide, taskOrder: taskOrder, characterSheetPrompt: characterSheetPrompt, reviewPrompt: reviewPrompt, higgsfieldScene: higgsfieldScene, posterPrompt: posterPrompt, elementTag: elementTag, scenes: scenes, story5: story5, characterPrompt: characterPrompt, scenePrompts: scenePrompts,
    songPrompt: songPrompt, masterPrompt: masterPrompt, narration: narration, dreamsPrompt: dreamsPrompt, TODO: TODO };
})();
