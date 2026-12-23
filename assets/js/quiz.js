/* 절별 미니테스트 — quiz.js (외부 라이브러리 없음)
   · 보기 클릭 → 즉시 채점 표시(정답 0.5초 / 오답 2초) → 자동으로 다음 문항
   · 화면 아무 곳이나 탭하면 즉시 다음 문항
   · 진행 표시 "3 / 10", 일시정지, 결과·오답 노트 로컬 저장
*/
(function () {
  "use strict";

  var STORAGE_KEY = "yongssam_quiz_v1";

  /* ---------- 저장 계층 (지금은 localStorage, 나중에 로그인/서버로 교체) ---------- */
  var QuizStore = {
    loadAll: function () {
      try {
        return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}") || {};
      } catch (e) {
        return {};
      }
    },
    saveAll: function (data) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) { /* 저장 불가 환경은 조용히 무시 */ }
    },
    get: function (sectionId) {
      return this.loadAll()[sectionId] || null;
    },
    saveAttempt: function (sectionId, result) {
      var all = this.loadAll();
      var prev = all[sectionId] || { best: 0, attempts: 0, wrong: [] };
      all[sectionId] = {
        best: Math.max(prev.best || 0, result.score),
        last: result.score,
        total: result.total,
        attempts: (prev.attempts || 0) + 1,
        wrong: result.wrongQuestionIds || [],
        updated: new Date().toISOString()
      };
      this.saveAll(all);
      return all[sectionId];
    }
  };
  window.QuizStore = QuizStore; // 다른 스크립트(main.js의 최고점 표시)에서 사용

  var app = document.getElementById("quiz-app");
  if (!app) return;

  var quizUrl = app.getAttribute("data-quiz") || "../../../data/section-quiz.json";
  var testIndexUrl = app.getAttribute("data-test-index") || "../../index.html";
  var guideRoot = app.getAttribute("data-guide-root") || "../../../";
  var enrollUrl = app.getAttribute("data-enroll-url") || (guideRoot + "enroll/index.html");
  var enrollLabel = app.getAttribute("data-enroll-label") || "수강신청 안내";
  var enrollBlank = app.getAttribute("data-enroll-blank") === "1";
  var enrollRel = app.getAttribute("data-enroll-rel") || "";
  var enrollNote = app.getAttribute("data-enroll-note") || "";
  var params = new URLSearchParams(window.location.search);
  var sectionId = params.get("section") || "";

  var data = null;
  var section = null;
  var questions = [];
  var current = 0;
  var answers = []; // {choice: 1-based|0, correct: bool}
  var locked = false;
  var advanceTimer = null;
  var finished = false;
  var onlyWrong = false;
  var wrongPool = [];

  var els = {};

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* 원문 제시문(보기 박스: 가·나·다·라 순서 / ㄱ·ㄴ·ㄷ 보기 / 대화 / 지문) */
  function boxHtml(q) {
    var b = q.box;
    if (!b) return "";
    if (b.kind === "bullets") {
      return '<div class="quiz-box quiz-box--bullets" aria-label="제시문">' + (b.items || []).map(function (t) {
        return '<p class="quiz-box__item">' + esc(t) + '</p>';
      }).join("") + '</div>';
    }
    if (b.kind === "steps") {
      return '<div class="quiz-box quiz-box--steps" aria-label="제시문">' + (b.items || []).map(function (t) {
        return '<p class="quiz-box__line">' + esc(t) + '</p>';
      }).join("") + '</div>';
    }
    if (b.kind === "dialogue") {
      return '<div class="quiz-box quiz-box--dialogue" aria-label="제시문">' + (b.lines || []).map(function (t) {
        return '<p class="quiz-box__line">' + esc(t) + '</p>';
      }).join("") + '</div>';
    }
    if (b.kind === "passage") {
      return '<div class="quiz-box quiz-box--passage" aria-label="제시문"><p>' + esc(b.text || "") + '</p></div>';
    }
    return "";
  }

  /* 원문 그림(세탁표시·복지용구·응급처치 자세 등) */
  function figureHtml(q) {
    if (!q.figures || !q.figures.length) return "";
    return q.figures.map(function (f) {
      return '<figure class="quiz-figure"><img src="' + esc(guideRoot + f) + '" alt="문제 그림"></figure>';
    }).join("");
  }

  /* 원문 A/B 연결표(두 열을 짝지어 고르는 표 형식 보기) */
  function optText(q, i) {
    if (q.table && q.table.rows && q.table.rows[i - 1]) return q.table.rows[i - 1][0] + ' · ' + q.table.rows[i - 1][1];
    return q.options[i - 1];
  }
  function tableRowsHtml(q, answered, interactive) {
    return (q.table.rows || []).map(function (row, i) {
      var n = i + 1;
      var cls = "quiz-opt quiz-opt--row";
      var mark = "";
      if (answered) {
        if (n === q.answer) { cls += " is-correct"; mark = '<span class="quiz-opt__mark">정답 ✓</span>'; }
        if (answered.choice === n && !answered.correct) { cls += " is-wrong"; mark = '<span class="quiz-opt__mark">오답 ✕</span>'; }
      }
      var inner = '<span class="quiz-opt__num">' + n + '</span>' +
        '<span class="quiz-mt__cell">' + esc(row[0]) + '</span>' +
        '<span class="quiz-mt__cell">' + esc(row[1]) + mark + '</span>';
      if (!interactive) return '<li><div class="' + cls + '">' + inner + '</div></li>';
      return '<li><button type="button" class="' + cls + '" data-choice="' + n + '"' + (answered ? ' disabled' : '') +
        ' aria-label="' + esc(n + '번 ' + row[0] + ', ' + row[1]) + '">' + inner + '</button></li>';
    }).join("");
  }
  function tableHtml(q, answered, interactive) {
    return '<div class="quiz-table"' + (interactive ? ' id="q-options" role="group" aria-labelledby="q-text"' : '') + '>' +
      '<div class="quiz-table__head" aria-hidden="true"><span></span><span>' + esc(q.table.head[0]) + '</span><span>' + esc(q.table.head[1]) + '</span></div>' +
      '<ol class="quiz-options quiz-options--table">' + tableRowsHtml(q, answered, interactive) + '</ol>' +
    '</div>';
  }
  function optionsHtml(q, answered) {
    if (q.table) return tableHtml(q, answered, true);
    return '<ol class="quiz-options" id="q-options" role="group" aria-labelledby="q-text">' +
      q.options.map(function (opt, i) {
        var cls = "quiz-opt";
        var mark = "";
        if (answered) {
          if ((i + 1) === q.answer) { cls += " is-correct"; mark = '<span class="quiz-opt__mark">정답 ✓</span>'; }
          if ((i + 1) === answered.choice && !answered.correct) { cls += " is-wrong"; mark = '<span class="quiz-opt__mark">오답 ✕</span>'; }
        }
        return '<li><button type="button" class="' + cls + '" data-choice="' + (i + 1) + '"' + (answered ? " disabled" : "") + '>' +
          '<span class="quiz-opt__num">' + (i + 1) + '</span><span>' + esc(opt) + '</span>' + mark + '</button></li>';
      }).join("") +
    '</ol>';
  }

  function registry() {
    var reg = QuizStore.loadAll();
    var totalEls = document.querySelectorAll("[data-quiz-best]");
    totalEls.forEach(function (el) {
      var sid = el.getAttribute("data-quiz-best");
      var r = reg[sid];
      if (!r) {
        if (el.classList.contains("best")) el.textContent = "미응시";
        else el.textContent = "아직 응시 기록이 없습니다. 첫 테스트를 시작해 보세요.";
        return;
      }
      var wrongN = (r.wrong || []).length;
      if (el.classList.contains("best")) {
        el.textContent = "최고 " + r.best + "/" + (r.total || 10) + (wrongN ? " · 오답 " + wrongN : " · 만점");
        el.classList.add("has-score");
        if (r.best === (r.total || 10)) el.classList.add("is-perfect");
      } else {
        el.textContent = "최고 " + r.best + "/" + (r.total || 10) + " · 지난 응시 " + r.last + "/" + (r.total || 10) + (wrongN ? " · 오답 " + wrongN + "개" : " · 오답 없음");
      }
    });
  }

  function start() {
    if (!sectionId || !data || !data.sections[sectionId]) {
      app.innerHTML = '<div class="empty">절을 찾을 수 없습니다. <a href="' + testIndexUrl + '">절별 테스트 목록으로 돌아가기</a></div>';
      return;
    }
    section = data.sections[sectionId];
    questions = data.questions.filter(function (q) { return q.section_id === sectionId; });
    if (!questions.length) {
      app.innerHTML = '<div class="empty">이 절의 문제가 아직 준비되지 않았습니다. <a href="' + testIndexUrl + '">절별 테스트 목록으로 돌아가기</a></div>';
      return;
    }
    if (questions.length > 10) questions = questions.slice(0, 10);
    document.title = section.title + " 미니테스트 | 용쌤 요양보호사 정보";
    resetRun(false);
    render();
  }

  function resetRun(pool) {
    clearTimeout(advanceTimer);
    locked = false;
    finished = false;
    current = 0;
    onlyWrong = !!pool;
    wrongPool = pool || [];
    var list = onlyWrong ? wrongPool.slice() : questions.slice();
    answers = list.map(function () { return null; });
    questionsRun = list;
  }
  var questionsRun = [];

  function render() {
    if (finished) return renderResult();
    var q = questionsRun[current];
    var answered = answers[current];
    var total = questionsRun.length;
    var pct = Math.round((current / total) * 100);

    var html = '' +
      '<div class="quiz-shell">' +
      '<div class="quiz-top">' +
        '<div class="quiz-top__row">' +
          '<div class="quiz-top__title">' + esc(section.title) + '<small>' + esc(section.part_name) + ' · 제' + section.chapter + '장 ' + esc(section.chapter_title) + '</small></div>' +
          '<div class="quiz-count" aria-live="polite"><span id="q-num">' + (current + 1) + '</span> / ' + total + '</div>' +
        '</div>' +
        '<div class="quiz-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + current + '"><div class="quiz-progress__bar" id="q-bar" style="width:' + pct + '%"></div></div>' +
        '<div class="quiz-actions-top">' +
          '<button type="button" class="quiz-mini-btn" id="q-pause">일시정지</button>' +
          '<a class="quiz-mini-btn" href="' + testIndexUrl + '">목록으로</a>' +
        '</div>' +
      '</div>' +
      '<div class="quiz-card" id="q-card">' +
        '<div class="quiz-tags">' +
          '<span class="quiz-tag' + (q.source === "자체출제" ? " quiz-tag--own" : "") + '">' + esc(q.source) + '</span>' +
          '<span class="quiz-tag quiz-tag--diff">난이도 ' + esc(q.difficulty || "중") + '</span>' +
          '<span class="quiz-tag quiz-tag--diff">' + esc(q.source_detail || "") + '</span>' +
        '</div>' +
        '<p class="quiz-q" id="q-text">' + esc(q.question) + '</p>' +
        boxHtml(q) + figureHtml(q) +
        optionsHtml(q, answered) +
        '<div id="q-feedback">' + feedbackHtml(q, answered) + '</div>' +
        '<p class="quiz-hint">' + (answered ? '화면을 탭하면 바로 다음 문항으로 넘어갑니다' : '보기를 클릭(탭)하면 바로 채점됩니다 · 키보드 <kbd>1</kbd>~<kbd>' + q.options.length + '</kbd> 선택') + '</p>' +
      '</div>' +
      '</div>';

    app.innerHTML = html;
    els.card = document.getElementById("q-card");
    bindCard();
    registry();
  }

  function feedbackHtml(q, answered) {
    if (!answered) return "";
    if (answered.correct) {
      return '<div class="quiz-feedback quiz-feedback--correct"><strong>정답입니다 ✓</strong>' + esc(q.explanation || "") + '</div>';
    }
    return '<div class="quiz-feedback quiz-feedback--wrong"><strong>오답입니다 ✕ 정답은 ' + q.answer + '번' + (q.table ? ' (' + esc(optText(q, q.answer)) + ')' : '') + '</strong>' + esc(q.explanation || "") + '</div>';
  }

  function bindCard() {
    var card = document.getElementById("q-card");
    var opts = document.getElementById("q-options");
    if (opts) {
      opts.querySelectorAll(".quiz-opt").forEach(function (btn) {
        btn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          choose(parseInt(btn.getAttribute("data-choice"), 10));
        });
      });
    }
    card.addEventListener("click", function () {
      if (answers[current]) nextNow();
    });
    var pauseBtn = document.getElementById("q-pause");
    if (pauseBtn) pauseBtn.addEventListener("click", function (ev) { ev.stopPropagation(); pause(); });
  }

  /* 화면 아무 곳이나 탭하면 즉시 다음 문항 (비활성화된 보기 위 탭도 포함) */
  document.addEventListener("pointerdown", function (ev) {
    if (finished || !answers[current]) return;
    var t = ev.target;
    if (t && t.closest && t.closest("#q-pause, a, button.quiz-mini-btn, #qz-resume, #qz-quit")) return;
    nextNow();
  }, true);

  function choose(choice) {
    if (locked || answers[current]) return;
    var q = questionsRun[current];
    var correct = choice === q.answer;
    answers[current] = { choice: choice, correct: correct };
    locked = true;
    // 즉시 채점 결과 표시
    render();
    locked = true; // render() 재구성 후에도 잠금 유지
    var delay = correct ? 500 : 2000;
    advanceTimer = setTimeout(function () { nextNow(); }, delay);
  }

  function nextNow() {
    if (!answers[current]) return; // 아직 답하지 않음
    clearTimeout(advanceTimer);
    locked = false;
    if (current + 1 >= questionsRun.length) {
      finish();
    } else {
      current += 1;
      render();
    }
  }

  function finish() {
    finished = true;
    var score = answers.filter(function (a) { return a && a.correct; }).length;
    var wrongIds = [];
    answers.forEach(function (a, i) {
      if (!a || !a.correct) wrongIds.push(questionsRun[i].id);
    });
    var result = { score: score, total: questionsRun.length, wrongQuestionIds: wrongIds, fullRun: !onlyWrong };
    lastResult = result;

    // 전체 10문항 응시일 때만 최고점 기록 업데이트
    if (onlyWrong) {
      // 틀린 문제만 다시 풀기: 오답 노트 갱신(남은 오답만 저장)
      var prev = QuizStore.get(sectionId) || { best: score, last: score, total: questionsRun.length, attempts: 1, wrong: [] };
      var newWrong = wrongIds.slice();
      var all = QuizStore.loadAll();
      all[sectionId] = {
        best: prev.best || 0,
        last: prev.last || 0,
        total: prev.total || 10,
        attempts: prev.attempts || 1,
        wrong: newWrong,
        updated: new Date().toISOString()
      };
      QuizStore.saveAll(all);
    } else {
      QuizStore.saveAttempt(sectionId, result);
    }
    renderResult();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  var lastResult = null;

  function renderResult() {
    var r = lastResult;
    var pct = Math.round((r.score / r.total) * 100);
    var msg = pct === 100 ? "만점입니다! 이 절은 완전히 잡았습니다." : (pct >= 80 ? "잘하고 있습니다. 틀린 개념만 다시 보면 충분합니다." : (pct >= 60 ? "합격선(60%)은 넘었습니다. 틀린 개념을 다시 확인해 보세요." : "틀린 개념을 먼저 다시 보고, 틀린 문제만 다시 풀어 보세요."));

    var reviewItems = answers.map(function (a, i) {
      var q = questionsRun[i];
      var correctText = optText(q, q.answer);
      var myText = a && a.choice ? optText(q, a.choice) : "(미응답)";
      var ok = a && a.correct;
      var anchor = (q.anchor || "#sec1").replace("#", "");
      var guideHref = guideRoot + section.guide_url + "#" + anchor;
      return '<li class="' + (ok ? "is-right" : "is-wrong") + '">' +
        '<q>' + esc(q.question) + '</q>' +
        boxHtml(q) + figureHtml(q) +
        (q.table ? tableHtml(q, { choice: a && a.choice ? a.choice : 0, correct: !!ok }, false) : "") +
        '<div class="rv-ans">정답 <b>' + q.answer + '. ' + esc(correctText) + '</b>' + (ok ? '' : ' · 내 답 ' + esc(myText)) + '</div>' +
        '<div class="rv-ans">' + esc(q.explanation || "") + '</div>' +
        (ok ? '' : '<a class="rv-link" href="' + guideHref + '">틀린 개념 다시 보기 → ' + esc(section.title) + '</a>') +
        '</li>';
    }).join("");

    app.innerHTML = '' +
      '<div class="quiz-shell">' +
      '<div class="quiz-result">' +
        '<p class="eyebrow">' + esc(section.title) + ' 미니테스트 결과</p>' +
        '<div class="quiz-result__score"><strong>' + r.score + '</strong><span>/ ' + r.total + '문항 · 정답률 ' + pct + '%</span></div>' +
        '<p class="quiz-result__msg">' + msg + '</p>' +
        '<div class="quiz-result__stats">' +
          '<div class="quiz-stat"><strong>' + r.score + '</strong><span>맞힌 문항</span></div>' +
          '<div class="quiz-stat"><strong>' + (r.total - r.score) + '</strong><span>틀린 문항</span></div>' +
          '<div class="quiz-stat"><strong>' + pct + '%</strong><span>정답률</span></div>' +
        '</div>' +
        '<div class="quiz-result__actions">' +
          (r.total - r.score > 0 ? '<button type="button" class="btn btn--primary" id="rv-retry-wrong">틀린 문제만 다시 풀기</button>' : '') +
          '<button type="button" class="btn btn--ghost" id="rv-retry-all">10문항 다시 풀기</button>' +
          '<a class="btn btn--ghost" href="' + guideRoot + section.guide_url + '">이 절 가이드로 돌아가기</a>' +
          '<a class="btn btn--ghost" href="' + testIndexUrl + '">절별 테스트 목록</a>' +
          '<a class="btn btn--amber" href="' + esc(enrollUrl) + '"' + (enrollBlank ? ' target="_blank"' : '') + (enrollRel ? ' rel="' + esc(enrollRel) + '"' : '') + '>' + esc(enrollLabel) + '</a>' +
          (enrollNote ? '<p class="enroll-external-note">' + esc(enrollNote) + '</p>' : '') +
        '</div>' +
        '<div class="quiz-review"><h3>문항별 정답·해설</h3><ol>' + reviewItems + '</ol></div>' +
      '</div>' +
      '</div>';

    var rw = document.getElementById("rv-retry-wrong");
    if (rw) rw.addEventListener("click", function () {
      var wrongQ = questionsRun.filter(function (q, i) { return !(answers[i] && answers[i].correct); });
      resetRun(wrongQ);
      render();
    });
    var ra = document.getElementById("rv-retry-all");
    if (ra) ra.addEventListener("click", function () { resetRun(null); render(); });
  }

  function pause() {
    if (finished) return;
    clearTimeout(advanceTimer);
    var done = answers.filter(function (a) { return a !== null; }).length;
    var card = document.getElementById("q-card");
    if (card) card.style.display = "none";
    var top = document.querySelector(".quiz-top");
    if (top) top.style.display = "none";
    var box = document.createElement("div");
    box.className = "quiz-paused";
    box.innerHTML = '<h2>일시정지</h2><p>지금까지 ' + done + '문항을 풀었습니다. 계속 이어서 풀거나, 여기서 멈추고 나중에 다시 시작할 수 있습니다.</p>' +
      '<div class="quiz-result__actions" style="justify-content:center">' +
      '<button type="button" class="btn btn--primary" id="qz-resume">계속 풀기</button>' +
      '<button type="button" class="btn btn--ghost" id="qz-quit">중단하고 목록으로 (기록 저장)</button>' +
      '</div>';
    app.querySelector(".quiz-shell").appendChild(box);
    document.getElementById("qz-resume").addEventListener("click", function () {
      box.remove();
      if (card) card.style.display = "";
      if (top) top.style.display = "";
    });
    document.getElementById("qz-quit").addEventListener("click", function () {
      if (!onlyWrong && done > 0) {
        var score = answers.filter(function (a) { return a && a.correct; }).length;
        var wrongIds = [];
        answers.forEach(function (a, i) { if (a && !a.correct) wrongIds.push(questionsRun[i].id); });
        QuizStore.saveAttempt(sectionId, { score: score, total: questionsRun.length, wrongQuestionIds: wrongIds });
      }
      window.location.href = testIndexUrl;
    });
  }

  /* ---------- 키보드: 1~5 선택, Enter/Space 다음 ---------- */
  document.addEventListener("keydown", function (ev) {
    if (finished) return;
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if (ev.key >= "1" && ev.key <= "5") {
      var n = parseInt(ev.key, 10);
      var q = questionsRun[current];
      if (q && n <= q.options.length && !answers[current]) { choose(n); }
      return;
    }
    if (ev.key === "Enter" || ev.key === " ") {
      if (answers[current]) { ev.preventDefault(); nextNow(); }
      return;
    }
    if (ev.key === "Escape") { pause(); }
  });

  fetch(quizUrl)
    .then(function (res) { return res.json(); })
    .then(function (json) {
      data = json;
      start();
    })
    .catch(function () {
      app.innerHTML = '<div class="empty">문제 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요. <a href="' + testIndexUrl + '">목록으로</a></div>';
    });

  registry();
})();
