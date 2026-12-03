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
