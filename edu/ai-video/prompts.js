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
      storyType: opt('STORY_TYPES', c.q0), edits: st.edits || []
    };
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
      '- 흰 배경, 정면, 전신 한 명만. 글자는 넣지 마.\n' +
      '- ' + CALM;
  }

  function scenePrompts(m) {
    return scenes(m).map(function (s, i) {
      return {
        image: 'Use the attached character exactly as it looks (same shape and colors). Create scene ' + (i + 1) + ' of 5 for a short picture-book video, 16:9.\n' +
          'Scene goal: ' + s.en + '.\n' +
          'Setting: ' + (m.place ? m.place.en : 'a warm friendly place') + '.\n' +
          'Style: ' + m.style.en + '. ' + CALM + '\n' +
          '장면 내용(학생 이야기): ' + s.text,
        video: 'Animate the attached image into an 8-second clip.\n' +
          'The character ' + s.act + '.\n' +
          'Slow gentle movement, steady camera (slow push-in at most), no cuts, no flashing, no text on screen, calm pace suitable for children with sensory sensitivity. Keep the character design identical.\n' +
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
  function higgsfieldScene(m, i) {
    var s = scenes(m)[i], tag = elementTag(m);
    return 'Use image 1 (the student\'s hand-drawn scene or the previous scene image) as the base image and use the ' + tag + ' element only as the character identity reference.\n' +
      'Keep the character exactly as the ' + tag + ' element: same body shape, line thickness, colors and proportions of the hand drawing. Do not add new limbs, clothes, accessories or a realistic face.\n' +
      'In this shot the character ' + s.act + '.\n' +
      'Keep the composition, background, colors and lighting of image 1 unchanged. Do not add text, logos or extra characters. ' + CALM + '\n' +
      'Slow gentle motion, steady camera, 5 seconds, no flashing.\n' +
      '장면 내용(학생 이야기): ' + s.text;
  }
  function posterPrompt(title, dateText) {
    return 'Use image 1 (the class group picture or ending scene) as the base image. Keep every character, color, composition and drawing texture of image 1 completely unchanged.\n' +
      'Add only a clean title at the bottom: "' + title + '" and a small date line under it: "' + dateText + '". Use rounded bold Korean lettering, high contrast, no other text.\n' +
      'Do not regenerate or modify any area outside the title band. Poster ratio 2:3.';
  }

  return { model: model, guide: guide, reviewPrompt: reviewPrompt, higgsfieldScene: higgsfieldScene, posterPrompt: posterPrompt, elementTag: elementTag, scenes: scenes, story5: story5, characterPrompt: characterPrompt, scenePrompts: scenePrompts,
    songPrompt: songPrompt, masterPrompt: masterPrompt, narration: narration, dreamsPrompt: dreamsPrompt, TODO: TODO };
})();
