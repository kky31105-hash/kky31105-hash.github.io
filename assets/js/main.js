/* 용쌤 요양보호사 정보 — main.js (외부 라이브러리 없음) */
(function () {
  "use strict";

  /* ---------- 모바일 메뉴 ---------- */
  var toggle = document.querySelector(".menu-toggle");
  var mobileMenu = document.getElementById("mobile-menu");
  if (toggle && mobileMenu) {
    toggle.addEventListener("click", function () {
      var open = mobileMenu.hidden;
      mobileMenu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !mobileMenu.hidden) {
        mobileMenu.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }

  /* ---------- 맨 위로 ---------- */
  var toTop = document.querySelector(".to-top");
  if (toTop) {
    var onScrollTop = function () {
      toTop.classList.toggle("is-visible", window.scrollY > 600);
    };
    window.addEventListener("scroll", onScrollTop, { passive: true });
    onScrollTop();
    toTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ---------- 읽기 진행률 ---------- */
  var progress = document.querySelector(".reading-progress");
  if (progress) {
    var updateProgress = function () {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      progress.style.width = (ratio * 100).toFixed(1) + "%";
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    updateProgress();
  }

  /* ---------- 목차 현재 위치 표시 ---------- */
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".toc--desktop a[href^='#']"));
  if (tocLinks.length && "IntersectionObserver" in window) {
    var linkById = {};
    tocLinks.forEach(function (a) {
      linkById[a.getAttribute("href").slice(1)] = a;
    });
    var targets = Object.keys(linkById)
      .map(function (id) { return document.getElementById(id); })
      .filter(Boolean);
    var setCurrent = function (id) {
      tocLinks.forEach(function (a) { a.classList.remove("is-current"); });
      if (id && linkById[id]) linkById[id].classList.add("is-current");
    };
    var visible = {};
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (en) {
          visible[en.target.id] = en.isIntersecting;
        });
        var current = null;
        for (var i = 0; i < targets.length; i++) {
          if (visible[targets[i].id]) { current = targets[i].id; break; }
        }
        setCurrent(current);
      },
      { rootMargin: "-120px 0px -70% 0px", threshold: 0 }
    );
    targets.forEach(function (t) { io.observe(t); });
  }

  /* ---------- 절별 미니테스트 최고점 표시 (localStorage) ---------- */
  var bestEls = document.querySelectorAll("[data-quiz-best]");
  if (bestEls.length && !document.getElementById("quiz-app")) {
    var reg = {};
    try { reg = JSON.parse(window.localStorage.getItem("yongssam_quiz_v1") || "{}") || {}; } catch (e) { reg = {}; }
    Array.prototype.forEach.call(bestEls, function (el) {
      var sid = el.getAttribute("data-quiz-best");
      var r = reg[sid];
      if (!r) {
        if (!el.classList.contains("best") && el.textContent.indexOf("불러오는 중") !== -1) {
          el.textContent = "아직 응시 기록이 없습니다. 첫 테스트를 시작해 보세요.";
        }
        return;
      }
      var total = r.total || 10;
      var wrongN = (r.wrong || []).length;
      if (el.classList.contains("best")) {
        el.textContent = "최고 " + r.best + "/" + total + (wrongN ? " · 오답 " + wrongN : " · 만점");
        el.classList.add("has-score");
        if (r.best === total) el.classList.add("is-perfect");
      } else {
        el.textContent = "최고 " + r.best + "/" + total + " · 지난 응시 " + r.last + "/" + total + (wrongN ? " · 오답 " + wrongN + "개" : " · 오답 없음");
      }
    });
  }

  /* ---------- 스크롤 리빌 (경량 IntersectionObserver, prefers-reduced-motion 존중) ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  if (revealEls.length) {
    var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || !("IntersectionObserver" in window)) {
      revealEls.forEach(function (el) { el.classList.add("is-in"); });
    } else {
      document.documentElement.classList.add("has-reveal");
      var revealIo = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) {
              en.target.classList.add("is-in");
              revealIo.unobserve(en.target);
            }
          });
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
      );
      revealEls.forEach(function (el) { revealIo.observe(el); });
    }
  }

  /* ---------- 홈 히어로 배너 캐러셀 (자동/수동 전환 · 일시정지 · 이전/다음 · 도트) ---------- */
  var carousel = document.querySelector("[data-carousel]");
  if (carousel) {
    var cTrack = carousel.querySelector(".carousel__track");
    var cSlides = Array.prototype.slice.call(carousel.querySelectorAll(".carousel__slide"));
    var cDots = Array.prototype.slice.call(carousel.querySelectorAll("[data-carousel-dot]"));
    var cPrev = carousel.querySelector("[data-carousel-prev]");
    var cNext = carousel.querySelector("[data-carousel-next]");
    var cPause = carousel.querySelector("[data-carousel-pause]");
    var cCurrent = carousel.querySelector("[data-carousel-current]");
    var cTotal = cSlides.length;
    var cIndex = 0;
    var cTimer = null;
    var cReduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var cInterval = parseInt(carousel.getAttribute("data-autoplay"), 10) || 6000;
    var cPaused = !!cReduce;

    var cRender = function () {
      if (cTrack) cTrack.style.transform = "translate3d(" + (-cIndex * 100) + "%,0,0)";
      cSlides.forEach(function (s, i) {
        var on = i === cIndex;
        s.classList.toggle("is-active", on);
        s.setAttribute("aria-hidden", on ? "false" : "true");
        var link = s.querySelector("a");
        if (link) link.setAttribute("tabindex", on ? "0" : "-1");
      });
      cDots.forEach(function (d, i) {
        var on = i === cIndex;
        d.classList.toggle("is-active", on);
        if (on) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current");
      });
      if (cCurrent) cCurrent.textContent = String(cIndex + 1);
      if (cPause) {
        cPause.classList.toggle("is-paused", cPaused);
        cPause.setAttribute("aria-pressed", cPaused ? "true" : "false");
        cPause.setAttribute("aria-label", cPaused ? "자동 넘김 시작" : "자동 넘김 일시정지");
      }
    };
    var cStop = function () {
      if (cTimer) { window.clearInterval(cTimer); cTimer = null; }
    };
    var cStart = function () {
      cStop();
      if (!cPaused && cTotal > 1) {
        cTimer = window.setInterval(function () { cGo(cIndex + 1); }, cInterval);
      }
    };
    var cGo = function (n) {
      cIndex = ((n % cTotal) + cTotal) % cTotal;
      cRender();
    };

    if (cPrev) cPrev.addEventListener("click", function () { cGo(cIndex - 1); cStart(); });
    if (cNext) cNext.addEventListener("click", function () { cGo(cIndex + 1); cStart(); });
    if (cPause) {
      cPause.addEventListener("click", function () {
        cPaused = !cPaused;
        cRender();
        cStart();
      });
    }
    cDots.forEach(function (d) {
      d.addEventListener("click", function () {
        cGo(parseInt(d.getAttribute("data-carousel-dot"), 10) || 0);
        cStart();
      });
    });
    carousel.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowLeft") { cGo(cIndex - 1); cStart(); }
      if (ev.key === "ArrowRight") { cGo(cIndex + 1); cStart(); }
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) cStop(); else cStart();
    });

    cRender();
    cStart();
  }

  /* ---------- 용쌤 빠른 도우미 (정적 FAQ 챗봇 UI, 서버 없음) ---------- */
  var qaWidget = document.getElementById("qa-widget");
  if (qaWidget) {
    var qaFab = qaWidget.querySelector(".qa-fab");
    var qaPanel = document.getElementById("qa-panel");
    var qaClose = qaWidget.querySelector(".qa-close");
    var qaMessages = document.getElementById("qa-messages");
    var qaDataEl = document.getElementById("qa-data");
    var qaItems = [];
    try { qaItems = JSON.parse(qaDataEl ? qaDataEl.textContent : "[]") || []; } catch (e) { qaItems = []; }
    var qaById = {};
    qaItems.forEach(function (it) { qaById[it.id] = it; });

    var qaScroll = function () { qaMessages.scrollTop = qaMessages.scrollHeight; };
    var openQa = function () {
      qaPanel.hidden = false;
      qaFab.setAttribute("aria-expanded", "true");
      qaWidget.classList.add("is-open");
      qaScroll();
    };
    var closeQa = function (returnFocus) {
      qaPanel.hidden = true;
      qaFab.setAttribute("aria-expanded", "false");
      qaWidget.classList.remove("is-open");
      if (returnFocus) qaFab.focus();
    };
    var addBubble = function (cls, text) {
      var b = document.createElement("div");
      b.className = "qa-bubble " + cls;
      b.textContent = text;
      qaMessages.appendChild(b);
      qaScroll();
      return b;
    };
    var askQa = function (id) {
      var it = qaById[id];
      if (!it) return;
      if (qaPanel.hidden) openQa();
      addBubble("qa-bubble--user", it.q);
      var answer = addBubble("qa-bubble--bot qa-bubble--typing", "답을 찾는 중…");
      window.setTimeout(function () {
        answer.classList.remove("qa-bubble--typing");
        answer.textContent = it.a;
        if (it.links && it.links.length) {
          var box = document.createElement("div");
          box.className = "qa-links";
          it.links.forEach(function (lk) {
            var a = document.createElement("a");
            a.className = "qa-link";
            a.href = lk.href;
            a.textContent = lk.label + " →";
            if (lk.external) {
              a.target = "_blank";
              a.rel = lk.href.indexOf("http://") === 0 ? "noopener noreferrer" : "noopener";
            }
            box.appendChild(a);
          });
          answer.appendChild(box);
        }
        qaScroll();
      }, 220);
    };

    if (qaFab) {
      qaFab.addEventListener("click", function () {
        if (qaPanel.hidden) openQa(); else closeQa();
      });
    }
    if (qaClose) qaClose.addEventListener("click", function () { closeQa(true); });
    if (qaPanel) {
      qaPanel.addEventListener("click", function (ev) {
        var chip = ev.target.closest ? ev.target.closest("[data-qa]") : null;
        if (chip) askQa(chip.getAttribute("data-qa"));
      });
    }
    document.addEventListener("click", function (ev) {
      var opener = ev.target.closest ? ev.target.closest("[data-qa-open]") : null;
      if (opener) askQa(opener.getAttribute("data-qa-open"));
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && qaPanel && !qaPanel.hidden) closeQa(true);
    });
  }

  /* ---------- 검색 ---------- */
  var app = document.getElementById("search-app");
  if (!app) return;

  var indexUrl = app.getAttribute("data-index") || "../search-index.json";
  var rootPrefix = app.getAttribute("data-root") || "../";
  var form = document.getElementById("search-form");
  var input = document.getElementById("search-q");
  var catSelect = document.getElementById("search-cat");
  var statusEl = document.getElementById("search-status");
  var resultsEl = document.getElementById("search-results");
  var posts = [];

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlight(text, tokens) {
    var safe = escapeHtml(text);
    if (!tokens.length) return safe;
    var re = new RegExp("(" + tokens.map(escapeRegExp).join("|") + ")", "gi");
    return safe.replace(re, "<mark>$1</mark>");
  }

  function excerpt(text, tokens, pad) {
    if (!tokens.length) return text.slice(0, pad * 2) + (text.length > pad * 2 ? "…" : "");
    var lower = text.toLowerCase();
    var pos = -1;
    for (var i = 0; i < tokens.length; i++) {
      var p = lower.indexOf(tokens[i].toLowerCase());
      if (p !== -1 && (pos === -1 || p < pos)) pos = p;
    }
    if (pos === -1) return text.slice(0, pad * 2) + (text.length > pad * 2 ? "…" : "");
    var start = Math.max(0, pos - pad);
    var end = Math.min(text.length, pos + pad * 2);
    return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
  }

  function normalize(s) {
    return String(s || "").toLowerCase().replace(/\s+/g, " ");
  }

  function runSearch(query, cat) {
    var tokens = normalize(query).split(" ").filter(Boolean);
    var catSlug = cat || "";
    var scored = [];

    posts.forEach(function (p) {
      if (catSlug && p.category !== catSlug) return;
      var title = normalize(p.title);
      var summary = normalize(p.summary);
      var body = normalize(p.body);
      var tags = normalize((p.tags || []).join(" "));
      var catName = normalize(p.catName);
      var score = 0;
      var allMatch = true;
      tokens.forEach(function (t) {
        var hit = false;
        if (title.indexOf(t) !== -1) { score += 6; hit = true; }
        if (tags.indexOf(t) !== -1) { score += 4; hit = true; }
        if (catName.indexOf(t) !== -1) { score += 3; hit = true; }
        if (summary.indexOf(t) !== -1) { score += 2; hit = true; }
        if (body.indexOf(t) !== -1) { score += 1; hit = true; }
        if (!hit) allMatch = false;
      });
      if (tokens.length ? allMatch : true) {
        scored.push({ post: p, score: tokens.length ? score : 0 });
      }
    });

    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.post.date < b.post.date ? 1 : -1;
    });

    resultsEl.innerHTML = "";
    if (!scored.length) {
      statusEl.textContent = "‘" + query + "’에 맞는 글을 찾지 못했습니다. 다른 키워드로 검색해 보세요.";
      var emptyBox = document.createElement("div");
      emptyBox.className = "empty";
      emptyBox.innerHTML =
        "검색 결과가 없습니다.<br>예: <a href=\"?q=" + encodeURIComponent("시험 일정") + "\">시험 일정</a> · " +
        "<a href=\"?q=" + encodeURIComponent("급여") + "\">급여</a> · " +
        "<a href=\"?q=" + encodeURIComponent("보수교육") + "\">보수교육</a>";
      resultsEl.appendChild(emptyBox);
      return;
    }

    statusEl.textContent = tokens.length
      ? "‘" + query + "’ 검색 결과 " + scored.length + "편"
      : (catSlug ? "" : "전체 글 ") + scored.length + "편";

    scored.forEach(function (item) {
      var p = item.post;
      var card = document.createElement("article");
      card.className = "search-result";
      var tagHtml = (p.tags || [])
        .map(function (t) { return '<span class="tag">#' + escapeHtml(t) + "</span>"; })
        .join("");
      card.innerHTML =
        '<div class="search-result__meta">' +
        '<span class="chip" style="--chip-color:' + escapeHtml(p.catColor || "#0A7F76") + '">' + escapeHtml(p.catName) + "</span>" +
        "<time>" + escapeHtml(p.date.replace(/-/g, ". ")) + ".</time></div>" +
        '<h2><a href="' + rootPrefix + "posts/" + encodeURIComponent(p.url) + 'index.html">' + highlight(p.title, tokens) + "</a></h2>" +
        "<p>" + highlight(excerpt(p.summary + " " + p.body, tokens, 70), tokens) + "</p>" +
        '<div class="search-result__tags">' + tagHtml + "</div>";
      resultsEl.appendChild(card);
    });
  }

  function syncUrl(query, cat) {
    if (!window.history || !window.history.replaceState) return;
    var params = new URLSearchParams();
    if (query) params.set("q", query);
    if (cat) params.set("cat", cat);
    var qs = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : ""));
  }

  function applyFromControls(updateUrl) {
    var query = input.value.trim();
    var cat = catSelect.value;
    runSearch(query, cat);
    if (updateUrl) syncUrl(query, cat);
  }

  if (form) {
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      applyFromControls(true);
    });
  }
  if (catSelect) {
    catSelect.addEventListener("change", function () { applyFromControls(true); });
  }
  if (input) {
    var timer = null;
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { applyFromControls(true); }, 180);
    });
  }

  fetch(indexUrl)
    .then(function (res) { return res.json(); })
    .then(function (data) {
      posts = Array.isArray(data) ? data : [];
      var params = new URLSearchParams(window.location.search);
      var q = params.get("q") || "";
      var cat = params.get("cat") || "";
      if (input) input.value = q;
      if (catSelect) catSelect.value = cat;
      runSearch(q.trim(), cat);
    })
    .catch(function () {
      statusEl.textContent = "검색 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
    });
})();
