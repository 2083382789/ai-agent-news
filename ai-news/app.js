(function () {
  "use strict";

  var WEEK = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  var STALE_HOURS = 36;

  var el = {
    content: document.getElementById("content"),
    issueDate: document.getElementById("issueDate"),
    updateTime: document.getElementById("updateTime"),
    statTotal: document.getElementById("statTotal"),
    statDomestic: document.getElementById("statDomestic"),
    statOverseas: document.getElementById("statOverseas"),
    statDays: document.getElementById("statDays"),
    tabs: document.getElementById("tabs"),
    calToggle: document.getElementById("calToggle"),
    calPanel: document.getElementById("calPanel"),
    calTitle: document.getElementById("calTitle"),
    calPrev: document.getElementById("calPrev"),
    calNext: document.getElementById("calNext"),
    calGrid: document.getElementById("calGrid"),
    viewBanner: document.getElementById("viewBanner"),
    bannerText: document.getElementById("bannerText"),
    backToday: document.getElementById("backToday"),
    footerFresh: document.getElementById("footerFresh")
  };

  var dateMap = {};
  var todayKey = null;
  var maxKey = null;
  var selectedKey = null;
  var currentFilter = "all";
  var cal = { year: 0, month: 0 };

  /* ---------- 工具函数 ---------- */

  function pad2(n) {
    return n < 10 ? "0" + n : "" + n;
  }

  function keyOf(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function keyToDate(k) {
    var p = String(k).split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function parseDate(iso) {
    if (!iso) return null;
    var d = new Date(iso);
    return isNaN(d.getTime()) ? null : d;
  }

  function formatIssueDate(d) {
    return d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日 " + WEEK[d.getDay()];
  }

  function formatClock(d) {
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function relativeTime(d) {
    var diff = Date.now() - d.getTime();
    if (diff < 0) return "刚刚更新";
    var min = Math.floor(diff / 60000);
    if (min < 1) return "刚刚更新";
    if (min < 60) return min + " 分钟前更新";
    var hour = Math.floor(min / 60);
    if (hour < 24) return hour + " 小时前更新";
    return Math.floor(hour / 24) + " 天前更新";
  }

  function countOf(entry) {
    return (entry.domestic || []).length + (entry.overseas || []).length;
  }

  /* ---------- 有用 / 没用 ---------- */

  var VOTE_NS = "ai-agent-news-2083382789";
  var VOTE_STORE = "agentdaily.votes.v1";
  var VOTE_TIMEOUT = 4000;
  var voteState = readVotes();
  var voteQueue = Promise.resolve();
  var voteObserver = null;

  function readVotes() {
    try {
      var raw = window.localStorage.getItem(VOTE_STORE);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === "object" ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function saveVotes() {
    try {
      window.localStorage.setItem(VOTE_STORE, JSON.stringify(voteState));
    } catch (e) {}
  }

  function hashId(str) {
    var h = 2166136261;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  /* 用原文链接做指纹：改标题、调整顺序都不会让票数串位 */
  function voteId(item) {
    var seed = item.url || ((item.date || "") + "|" + (item.title || ""));
    var day = (item.date || "").replace(/-/g, "");
    return day + "-" + hashId(seed);
  }

  function counter(kind, dir, id) {
    return new Promise(function (resolve, reject) {
      var url = "https://abacus.jasoncameron.dev/" + kind + "/" + VOTE_NS + "/" + id + "-" + dir;
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (ctrl) ctrl.abort();
      }, VOTE_TIMEOUT);
      fetch(url, ctrl ? { signal: ctrl.signal } : {})
        .then(function (r) {
          if (!r.ok) throw new Error("http " + r.status);
          return r.json();
        })
        .then(function (data) {
          clearTimeout(timer);
          resolve(Number(data && data.value) || 0);
        })
        .catch(function (err) {
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  /* 串行排队，避免一次滚动打出几十个并发请求被限流 */
  function queued(task) {
    voteQueue = voteQueue
      .then(function () {
        return new Promise(function (r) {
          setTimeout(r, 240);
        });
      })
      .then(task)
      .catch(function () {});
    return voteQueue;
  }

  function makeVoteBtn(dir, label) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vote-btn";
    btn.dataset.vote = dir;
    btn.setAttribute("aria-pressed", "false");

    var txt = document.createElement("span");
    txt.textContent = label;

    var cnt = document.createElement("span");
    cnt.className = "vote-count";
    cnt.hidden = true;

    btn.appendChild(txt);
    btn.appendChild(cnt);

    return { btn: btn, count: cnt };
  }

  function paintCount(v, n) {
    if (typeof n === "number" && isFinite(n) && n > 0) {
      v.count.textContent = String(n);
      v.count.hidden = false;
    } else {
      v.count.hidden = true;
    }
  }

  function applyVoted(up, down, choice, counts) {
    [up, down].forEach(function (v) {
      v.btn.setAttribute("aria-pressed", v.btn.dataset.vote === choice ? "true" : "false");
      v.btn.disabled = true;
    });
    paintCount(up, counts.up);
    paintCount(down, counts.down);
  }

  function loadCounts(id, up, down) {
    var rec = voteState[id];
    if (rec && rec.counts) {
      paintCount(up, rec.counts.up);
      paintCount(down, rec.counts.down);
      return;
    }
    queued(function () {
      return Promise.all([counter("get", "up", id), counter("get", "down", id)])
        .then(function (vals) {
          paintCount(up, vals[0]);
          paintCount(down, vals[1]);
        })
        .catch(function () {});
    });
  }

  function castVote(id, dir, up, down) {
    if (voteState[id]) return;
    voteState[id] = { choice: dir, counts: {} };
    saveVotes();
    applyVoted(up, down, dir, {});

    // 用户主动点击不再排队：先读票数（几乎瞬时）与写票并行不值得，直接写入
    counter("hit", dir, id)
      .then(function (n) {
        var rec = voteState[id];
        if (!rec) return;
        rec.counts = rec.counts || {};
        rec.counts[dir] = n;
        saveVotes();
        paintCount(dir === "up" ? up : down, n);
      })
      .catch(function () {
        var v = dir === "up" ? up : down;
        v.btn.title = "网络未同步，这一票只记在本机";
      });
  }

  function buildVote(item) {
    var id = voteId(item);
    var wrap = document.createElement("div");
    wrap.className = "vote";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "这条新闻对你有用吗");

    var up = makeVoteBtn("up", "有用");
    var down = makeVoteBtn("down", "没用");
    wrap.appendChild(up.btn);
    wrap.appendChild(down.btn);

    var rec = voteState[id];
    if (rec) {
      applyVoted(up, down, rec.choice, rec.counts || {});
      return wrap;
    }

    up.btn.addEventListener("click", function () {
      castVote(id, "up", up, down);
    });
    down.btn.addEventListener("click", function () {
      castVote(id, "down", up, down);
    });

    var load = function () {
      loadCounts(id, up, down);
    };

    if (!("IntersectionObserver" in window)) {
      load();
      return wrap;
    }
    if (!voteObserver) {
      voteObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting) return;
            voteObserver.unobserve(en.target);
            if (typeof en.target.__loadVote === "function") en.target.__loadVote();
          });
        },
        { rootMargin: "200px 0px" }
      );
    }
    wrap.__loadVote = load;
    voteObserver.observe(wrap);

    return wrap;
  }

  /* ---------- 初始化数据 ---------- */

  function initData() {
    var archive = window.NEWS_ARCHIVE || {};
    Object.keys(archive).forEach(function (k) {
      var entry = archive[k];
      if (entry && (Array.isArray(entry.domestic) || Array.isArray(entry.overseas))) {
        dateMap[k] = {
          domestic: Array.isArray(entry.domestic) ? entry.domestic : [],
          overseas: Array.isArray(entry.overseas) ? entry.overseas : []
        };
      }
    });

    var today = window.NEWS_DATA;
    var tu = today ? parseDate(today.updatedAt) : null;

    if (tu) {
      todayKey = keyOf(tu);
      dateMap[todayKey] = {
        domestic: Array.isArray(today.domestic) ? today.domestic : [],
        overseas: Array.isArray(today.overseas) ? today.overseas : []
      };
    }

    var keys = Object.keys(dateMap).sort();
    if (!todayKey) {
      todayKey = keys.length ? keys[keys.length - 1] : keyOf(new Date());
    }

    var maxKeys = keys.concat([keyOf(new Date()), todayKey]).sort();
    maxKey = maxKeys[maxKeys.length - 1];

    selectedKey = todayKey;
    var sd = keyToDate(selectedKey);
    cal.year = sd.getFullYear();
    cal.month = sd.getMonth();
  }

  /* ---------- 卡片与栏目 ---------- */

  function buildCard(item, index) {
    var card = document.createElement("article");
    card.className = "card";

    var no = document.createElement("div");
    no.className = "card-no";
    no.textContent = pad2(index + 1);

    var body = document.createElement("div");
    body.className = "card-body";

    var h3 = document.createElement("h3");
    h3.className = "card-title";

    var a = document.createElement("a");
    a.href = item.url || "#";
    if (item.url) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    a.textContent = item.title || "（无标题）";
    h3.appendChild(a);

    var p = document.createElement("p");
    p.className = "card-summary";
    p.textContent = item.summary || "";

    var meta = document.createElement("div");
    meta.className = "card-meta";

    if (item.hot) {
      var hot = document.createElement("span");
      hot.className = "tag hot";
      hot.textContent = "重点";
      meta.appendChild(hot);
    }

    if (item.source) {
      var src = document.createElement("span");
      src.className = "tag";
      src.textContent = item.source;
      meta.appendChild(src);
    }

    if (item.date) {
      var dot = document.createElement("span");
      dot.className = "meta-dot";
      meta.appendChild(dot);

      var dt = document.createElement("span");
      dt.textContent = item.date;
      meta.appendChild(dt);
    }

    body.appendChild(h3);
    if (item.summary) body.appendChild(p);
    body.appendChild(meta);
    body.appendChild(buildVote(item));

    card.appendChild(no);
    card.appendChild(body);
    return card;
  }

  function buildSection(title, cn, items, key) {
    var section = document.createElement("section");
    section.className = "section";
    section.dataset.key = key;

    var head = document.createElement("div");
    head.className = "section-head";

    var t = document.createElement("h2");
    t.className = "section-title";
    t.textContent = title;

    var c = document.createElement("span");
    c.className = "section-cn";
    c.textContent = cn;

    var rule = document.createElement("span");
    rule.className = "section-rule";

    var count = document.createElement("span");
    count.className = "section-count";
    count.textContent = items.length + " 条";

    head.appendChild(t);
    head.appendChild(c);
    head.appendChild(rule);
    head.appendChild(count);
    section.appendChild(head);

    if (!items.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.innerHTML = "<b>当日该栏目暂无内容</b>可以换个日期看看";
      section.appendChild(empty);
      return section;
    }

    var list = document.createElement("div");
    list.className = "list";
    items.forEach(function (item, i) {
      list.appendChild(buildCard(item, i));
    });
    section.appendChild(list);

    return section;
  }

  /* ---------- 日历 ---------- */

  function renderCalendar() {
    var y = cal.year;
    var m = cal.month;

    el.calTitle.textContent = y + "年" + (m + 1) + "月";

    var maxD = keyToDate(maxKey);
    var atMax = (y > maxD.getFullYear()) || (y === maxD.getFullYear() && m >= maxD.getMonth());
    el.calNext.disabled = atMax;
    el.calNext.classList.toggle("is-disabled", atMax);

    var first = new Date(y, m, 1);
    var offset = (first.getDay() + 6) % 7;
    var start = new Date(y, m, 1 - offset);
    var realToday = keyOf(new Date());

    el.calGrid.innerHTML = "";

    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var k = keyOf(d);
      var cell = document.createElement("div");
      cell.className = "cal-cell";
      cell.textContent = String(d.getDate());

      if (d.getMonth() !== m) cell.classList.add("is-other");
      if (k === realToday) cell.classList.add("is-today");
      if (k === selectedKey) cell.classList.add("is-selected");

      if (dateMap[k] && countOf(dateMap[k]) > 0) {
        cell.classList.add("has-data");
        cell.title = (d.getMonth() + 1) + "月" + d.getDate() + "日 · " + countOf(dateMap[k]) + " 条";

        var dot = document.createElement("span");
        dot.className = "cal-dot";
        cell.appendChild(dot);

        (function (key) {
          cell.addEventListener("click", function () {
            selectDate(key);
            closeCalendar();
          });
        })(k);
      }

      el.calGrid.appendChild(cell);
    }
  }

  function openCalendar() {
    el.calPanel.hidden = false;
    el.calToggle.setAttribute("aria-expanded", "true");
    el.calToggle.classList.add("is-open");
    renderCalendar();
  }

  function closeCalendar() {
    el.calPanel.hidden = true;
    el.calToggle.setAttribute("aria-expanded", "false");
    el.calToggle.classList.remove("is-open");
  }

  function selectDate(key) {
    selectedKey = key;
    var d = keyToDate(key);
    cal.year = d.getFullYear();
    cal.month = d.getMonth();
    renderAll();
    renderCalendar();
  }

  /* ---------- 渲染 ---------- */

  function applyFilter(filter) {
    currentFilter = filter;
    var sections = el.content.querySelectorAll(".section");
    Array.prototype.forEach.call(sections, function (s) {
      var show = filter === "all" || s.dataset.key === filter;
      s.style.display = show ? "" : "none";
    });
  }

  function renderHeader() {
    var d = keyToDate(selectedKey);
    var entry = dateMap[selectedKey] || { domestic: [], overseas: [] };
    var isToday = selectedKey === todayKey;

    el.issueDate.textContent = formatIssueDate(d);

    var tu = window.NEWS_DATA ? parseDate(window.NEWS_DATA.updatedAt) : null;
    if (isToday && tu && keyOf(tu) === selectedKey) {
      el.updateTime.textContent = formatClock(tu) + " 更新";
    } else {
      el.updateTime.textContent = "历史归档 · 共 " + countOf(entry) + " 条";
    }

    el.statTotal.textContent = countOf(entry);
    el.statDomestic.textContent = (entry.domestic || []).length;
    el.statOverseas.textContent = (entry.overseas || []).length;
    el.statDays.textContent = Object.keys(dateMap).filter(function (k) {
      return countOf(dateMap[k]) > 0;
    }).length;
  }

  function renderBanner() {
    if (selectedKey === todayKey) {
      el.viewBanner.hidden = true;
      el.bannerText.textContent = "";
      return;
    }
    var d = keyToDate(selectedKey);
    el.viewBanner.hidden = false;
    el.bannerText.textContent =
      "正在查看 " + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日的往期内容";
  }

  function renderFooter() {
    var tu = window.NEWS_DATA ? parseDate(window.NEWS_DATA.updatedAt) : null;
    if (!tu) {
      el.footerFresh.textContent = "";
      return;
    }
    var hours = (Date.now() - tu.getTime()) / 3600000;
    if (hours > STALE_HOURS) {
      el.footerFresh.textContent =
        "提示：最新一批数据更新于 " + formatIssueDate(tu) + " " + formatClock(tu) +
        "，已超过 " + Math.floor(hours) + " 小时，可能尚未更新到今日。";
    } else {
      el.footerFresh.textContent = "数据状态：" + relativeTime(tu) + "。";
    }
  }

  function renderAll() {
    var entry = dateMap[selectedKey];

    if (!entry) {
      el.content.innerHTML =
        '<div class="empty"><b>这一天没有内容</b>请从日历中选择有圆点的日期</div>';
      return;
    }

    renderHeader();
    renderBanner();

    el.content.innerHTML = "";
    el.content.appendChild(buildSection("国内动态", "China", entry.domestic || [], "domestic"));
    el.content.appendChild(buildSection("海外动态", "Global", entry.overseas || [], "overseas"));

    applyFilter(currentFilter);
  }

  /* ---------- 事件 ---------- */

  el.tabs.addEventListener("click", function (e) {
    var btn = e.target.closest(".tab");
    if (!btn) return;
    Array.prototype.forEach.call(el.tabs.querySelectorAll(".tab"), function (b) {
      b.classList.remove("is-active");
    });
    btn.classList.add("is-active");
    applyFilter(btn.dataset.filter);
  });

  el.calToggle.addEventListener("click", function () {
    if (el.calPanel.hidden) {
      openCalendar();
    } else {
      closeCalendar();
    }
  });

  el.calPrev.addEventListener("click", function () {
    cal.month -= 1;
    if (cal.month < 0) {
      cal.month = 11;
      cal.year -= 1;
    }
    renderCalendar();
  });

  el.calNext.addEventListener("click", function () {
    if (el.calNext.disabled) return;
    cal.month += 1;
    if (cal.month > 11) {
      cal.month = 0;
      cal.year += 1;
    }
    renderCalendar();
  });

  el.backToday.addEventListener("click", function () {
    selectDate(todayKey);
  });

  /* ---------- 启动 ---------- */

  function boot() {
    if (!window.NEWS_DATA) {
      el.content.innerHTML =
        '<div class="empty"><b>没读到数据文件</b>请确认 data/news.js 与 data/archive.js 是否存在，并通过 index.html 打开本页</div>';
      return;
    }
    initData();
    renderAll();
    renderFooter();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
