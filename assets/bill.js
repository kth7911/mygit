/* 전기요금 계산소 — 메인: 한전 주택용 전기요금·누진세 계산기 UI */
(function () {
  "use strict";

  var core = window.PowerCore;
  if (!core) return;

  var STORAGE_KEY = "powercalc_bill_v1";
  var MAX_RANGE = 1500;
  var USAGE_SCALE_MAX = core.RATES.superThreshold; // 1,000 kWh

  function nf(n) {
    return Math.round(n).toLocaleString("ko-KR");
  }

  function pct(v, max) {
    if (max <= 0) return 0;
    return Math.max(0, Math.min(100, (v / max) * 100));
  }

  function defaultState() {
    var month = new Date().getMonth() + 1;
    return {
      type: "low",
      season: core.seasonForMonth(month),
      kwh: 350,
      discount: "none"
    };
  }

  function loadState() {
    var s = defaultState();
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return s;
      var saved = JSON.parse(raw);
      if (saved && core.RATES[saved.type]) s.type = saved.type;
      if (saved && core.SEASONS[saved.season]) s.season = saved.season;
      if (saved && Number.isFinite(Number(saved.kwh))) {
        s.kwh = Math.max(0, Math.min(10000, Math.round(Number(saved.kwh))));
      }
      if (saved && core.DISCOUNTS[saved.discount]) s.discount = saved.discount;
    } catch (e) {
      /* localStorage 사용 불가 시 기본값 유지 */
    }
    return s;
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* 무시 */
    }
  }

  var state = loadState();

  var els = {
    typeGroup: document.getElementById("billType"),
    seasonGroup: document.getElementById("billSeason"),
    kwhInput: document.getElementById("billKwh"),
    kwhRange: document.getElementById("billKwhRange"),
    presets: document.getElementById("billPresets"),
    discount: document.getElementById("billDiscount"),
    seasonHint: document.getElementById("seasonHint"),
    resultTotal: document.getElementById("resultTotal"),
    resultTier: document.getElementById("resultTier"),
    resultMeta: document.getElementById("resultMeta"),
    resultNext: document.getElementById("resultNext"),
    stackBar: document.getElementById("stackBar"),
    tierLegend: document.getElementById("tierLegend"),
    energyTotalLabel: document.getElementById("energyTotalLabel"),
    usageTrack: document.getElementById("usageTrack"),
    usageLabel: document.getElementById("usageLabel"),
    receiptBody: document.getElementById("receiptBody"),
    copyBtn: document.getElementById("copyResult")
  };

  function setPressed(group, attr, value) {
    if (!group) return;
    var btns = group.querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute("aria-pressed", b.getAttribute(attr) === value ? "true" : "false");
    }
  }

  function tierClass(tier) {
    return "tier-badge tier-" + tier;
  }

  function renderStack(bill) {
    var shareTotal = bill.energyCharge;
    var segs = [
      { label: "1단계", kwh: bill.k1, amt: bill.e1, rate: bill.rates.energy[0], cls: "seg-1", color: "#18a058" },
      { label: "2단계", kwh: bill.k2, amt: bill.e2, rate: bill.rates.energy[1], cls: "seg-2", color: "#f0a020" },
      { label: "3단계", kwh: bill.k3, amt: bill.e3, rate: bill.rates.energy[2], cls: "seg-3", color: "#e5484d" },
      { label: "슈퍼유저", kwh: bill.kSuper, amt: bill.eSuper, rate: bill.rates.superRate, cls: "seg-4", color: "#7c4dff", super: true }
    ];

    var barHtml = "";
    if (shareTotal <= 0) {
      els.stackBar.className = "stackbar empty";
      els.stackBar.setAttribute("aria-label", "사용량이 0kWh라 구간별 요금 막대가 없습니다");
      barHtml = "";
    } else {
      els.stackBar.className = "stackbar";
      segs.forEach(function (s) {
        if (s.amt <= 0) return;
        var w = (s.amt / shareTotal) * 100;
        barHtml +=
          '<div class="' + s.cls + '" style="width:' + w.toFixed(2) + '%" title="' +
          s.label + " " + nf(s.amt) + '원"></div>';
      });
      els.stackBar.setAttribute(
        "aria-label",
        "구간별 전력량요금 비율: " +
          segs
            .filter(function (s) { return s.amt > 0; })
            .map(function (s) { return s.label + " " + Math.round((s.amt / shareTotal) * 100) + "%"; })
            .join(", ")
      );
    }
    els.stackBar.innerHTML = barHtml;

    var legendHtml = segs
      .filter(function (s) { return !s.super || bill.kSuper > 0; })
      .map(function (s) {
        return (
          '<li class="' + (s.amt > 0 ? "" : "zero") + '">' +
          '<span class="dot" style="background:' + s.color + '"></span>' +
          '<span class="tl-name">' + s.label + "</span>" +
          '<span class="tl-detail">' + nf(s.kwh) + " kWh × " + s.rate + "원</span>" +
          '<span class="tl-amt">' + nf(s.amt) + "원</span>" +
          "</li>"
        );
      })
      .join("");
    els.tierLegend.innerHTML = legendHtml;
    els.energyTotalLabel.textContent = "전력량요금 " + nf(bill.energyCharge) + "원";
  }

  function renderUsageScale(bill) {
    var b1 = bill.b1;
    var b2 = bill.b2;
    var markerLeft = pct(Math.min(bill.kwh, USAGE_SCALE_MAX), USAGE_SCALE_MAX);
    var fillLeft = markerLeft;
    var html = '<div class="usage-fill" style="width:' + fillLeft.toFixed(2) + '%"></div>';

    var ticks = [
      { v: b1, label: nf(b1) },
      { v: b2, label: nf(b2) },
      { v: USAGE_SCALE_MAX, label: "1,000", end: true }
    ];
    ticks.forEach(function (t) {
      html +=
        '<div class="usage-tick' + (t.end ? " end" : "") + '" style="left:' + pct(t.v, USAGE_SCALE_MAX).toFixed(2) +
        '%"><span>' + t.label + "</span></div>";
    });

    var edge = markerLeft > 88 ? " edge" : "";
    html +=
      '<div class="usage-marker' + edge + '" style="left:' + markerLeft.toFixed(2) + '%"><span>' +
      nf(bill.kwh) + " kWh</span></div>";
    els.usageTrack.innerHTML = html;

    var extra = "";
    if (!bill.superUser) extra = " · 슈퍼유저 미적용(" + bill.seasonShort + ")";
    els.usageLabel.textContent = "현재 " + nf(bill.kwh) + " kWh" + extra;
  }

  function renderReceipt(bill) {
    var rows = [];
    rows.push(
      row("기본요금 (" + bill.tierLabel + ")", "", nf(bill.baseFee) + "원")
    );
    rows.push(
      row(
        "전력량요금 1단계",
        nf(bill.k1) + " kWh × " + bill.rates.energy[0] + "원",
        nf(bill.e1) + "원"
      )
    );
    rows.push(
      row(
        "전력량요금 2단계",
        nf(bill.k2) + " kWh × " + bill.rates.energy[1] + "원",
        nf(bill.e2) + "원"
      )
    );
    if (bill.k3 > 0) {
      rows.push(
        row(
          "전력량요금 3단계",
          nf(bill.k3) + " kWh × " + bill.rates.energy[2] + "원",
          nf(bill.e3) + "원"
        )
      );
    }
    if (bill.kSuper > 0) {
      rows.push(
        row(
          "슈퍼유저 요금",
          nf(bill.kSuper) + " kWh × " + bill.rates.superRate + "원",
          nf(bill.eSuper) + "원"
        )
      );
    }
    rows.push(
      row("기후환경요금", nf(bill.kwh) + " kWh × " + bill.rates.climate + "원", nf(bill.climateCharge) + "원")
    );
    rows.push(
      row("연료비조정요금 (2026년 4분기)", nf(bill.kwh) + " kWh × +" + bill.rates.fuel + "원", nf(bill.fuelCharge) + "원")
    );
    if (bill.discountAmount > 0) {
      rows.push(
        '<tr class="discount"><td class="lbl">복지할인<small>' + bill.discountLabel +
          "</small></td><td>−" + nf(bill.discountAmount) + "원</td></tr>"
      );
    }
    rows.push(
      (bill.discountAmount > 0 || bill.minApplied ? '<tr class="subtotal">' : '<tr class="subtotal">') +
        '<td class="lbl">전기요금계' +
        (bill.minApplied ? "<small>최저요금 1,000원 적용</small>" : "") +
        "</td><td>" + nf(bill.subtotal) + "원</td></tr>"
    );
    rows.push(
      row("부가가치세 (10%)", "원 미만 반올림", nf(bill.vat) + "원")
    );
    rows.push(
      row("전력산업기반기금 (2.7%)", "10원 미만 절사", nf(bill.fund) + "원")
    );
    rows.push(
      '<tr class="total"><td>청구 예상액 (10원 미만 절사)</td><td>' + nf(bill.total) + "원</td></tr>"
    );
    els.receiptBody.innerHTML = rows.join("");

    function row(label, sub, value) {
      return (
        '<tr><td class="lbl">' + label + (sub ? "<small>" + sub + "</small>" : "") +
        "</td><td>" + value + "</td></tr>"
      );
    }
  }

  function render() {
    var month = new Date().getMonth() + 1;
    var autoSeason = core.seasonForMonth(month);
    var bill = core.calcBill(state.kwh, state);
    var info = core.nextTierInfo(bill, state);

    // 입력 컨트롤 동기화
    setPressed(els.typeGroup, "data-value", state.type);
    setPressed(els.seasonGroup, "data-value", state.season);
    if (document.activeElement !== els.kwhInput) {
      els.kwhInput.value = String(state.kwh);
    }
    els.kwhRange.value = String(Math.min(state.kwh, MAX_RANGE));
    els.discount.value = state.discount;
    if (els.presets) {
      var chips = els.presets.querySelectorAll("button");
      for (var i = 0; i < chips.length; i++) {
        chips[i].setAttribute(
          "aria-pressed",
          Number(chips[i].getAttribute("data-kwh")) === state.kwh ? "true" : "false"
        );
      }
    }

    if (els.seasonHint) {
      els.seasonHint.innerHTML =
        "하계(7~8월)는 누진 구간이 <strong>300 / 450 kWh</strong>로 넓어지고, " +
        "동계(12~2월)에는 <strong>1,000 kWh 초과분에 슈퍼유저 요금</strong>이 붙어요. " +
        (state.season === autoSeason
          ? "지금(" + month + "월)에 적용되는 구분이에요."
          : "지금(" + month + "월)은 <strong>" + core.SEASONS[autoSeason].short + "</strong> 구분이에요.");
    }

    // 결과 히어로
    els.resultTotal.textContent = nf(bill.total);
    els.resultTier.className = tierClass(bill.tier);
    els.resultTier.textContent = bill.tierLabel;
    els.resultMeta.textContent =
      "월 " + nf(bill.kwh) + " kWh · kWh당 평균 " + bill.avgPerKwh.toFixed(1) + "원 · " +
      bill.typeLabel + " · " + bill.seasonLabel;

    els.resultNext.className = "result-next";
    if (info.kind === "warning") els.resultNext.className += " warn";
    else if (info.kind === "super") els.resultNext.className += " super";
    else if (info.nextTier === 3) els.resultNext.className += " warn";
    else if (info.nextTier === 4) els.resultNext.className += " danger";
    els.resultNext.innerHTML = info.message;

    renderStack(bill);
    renderUsageScale(bill);
    renderReceipt(bill);
    saveState();
  }

  function bindGroup(group, key, stateKey) {
    if (!group) return;
    group.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      var value = btn.getAttribute(key);
      if (!value) return;
      state[stateKey] = value;
      render();
    });
  }

  bindGroup(els.typeGroup, "data-value", "type");
  bindGroup(els.seasonGroup, "data-value", "season");

  var usageLine = document.getElementById("usageLine");
  var applyUsage = document.getElementById("applyUsage");
  var usageMessage = document.getElementById("usageMessage");

  function readUsage() {
    var line = usageLine.value.normalize("NFKC").trim();
    var match = /^(?:(?:당월|이번\s*달|월)?\s*(?:전기|전력)?\s*사용(?:전력)?량\s*:?\s*)?(\d{1,5}|\d{1,2},\d{3})\s*(?:kwh)?$/i.exec(line);
    if (!match) return null;
    var value = Number(match[1].replace(",", ""));
    return value <= 10000 ? value : null;
  }

  if (usageLine && applyUsage && usageMessage) {
    usageLine.addEventListener("input", function () {
      var value = readUsage();
      applyUsage.disabled = value === null;
      applyUsage.textContent = value === null ? "사용량 적용" : nf(value) + " kWh 적용";
      usageMessage.textContent = value === null && usageLine.value.trim()
        ? "0~10,000 kWh 범위의 정수 한 개만 입력해 주세요." : "";
    });
    applyUsage.addEventListener("click", function () {
      var value = readUsage();
      if (value === null) return;
      state.kwh = value;
      els.kwhInput.value = String(value);
      render();
      usageLine.value = "";
      applyUsage.disabled = true;
      applyUsage.textContent = "사용량 적용";
      usageMessage.textContent = "사용량을 적용했어요. 조회한 달에 맞게 계절을 선택해 주세요.";
      els.kwhInput.focus();
    });
  }

  if (els.kwhRange) {
    els.kwhRange.addEventListener("input", function () {
      state.kwh = Number(els.kwhRange.value);
      render();
    });
  }

  if (els.kwhInput) {
    els.kwhInput.addEventListener("input", function () {
      var v = Number(els.kwhInput.value);
      if (!Number.isFinite(v)) v = 0;
      state.kwh = Math.max(0, Math.min(10000, Math.round(v)));
      render();
    });
    els.kwhInput.addEventListener("blur", function () {
      els.kwhInput.value = String(state.kwh);
      render();
    });
  }

  if (els.presets) {
    els.presets.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      state.kwh = Number(btn.getAttribute("data-kwh")) || 0;
      render();
    });
  }

  if (els.discount) {
    els.discount.addEventListener("change", function () {
      state.discount = els.discount.value;
      render();
    });
  }

  if (els.copyBtn) {
    els.copyBtn.addEventListener("click", function () {
      var bill = core.calcBill(state.kwh, state);
      var info = core.nextTierInfo(bill, state);
      var lines = [
        "[전기요금 계산소] 예상 청구금액 " + nf(bill.total) + "원",
        "· 월 사용량: " + nf(bill.kwh) + " kWh (" + bill.typeLabel + " · " + bill.seasonLabel + ")",
        "· 누진 단계: " + bill.tierLabel,
        "· 기본요금 " + nf(bill.baseFee) + "원 + 전력량요금 " + nf(bill.energyCharge) +
          "원 + 기후환경요금 " + nf(bill.climateCharge) + "원 + 연료비조정요금 " + nf(bill.fuelCharge) + "원",
        bill.discountAmount > 0 ? "· 복지할인 −" + nf(bill.discountAmount) + "원" : null,
        "· 부가가치세 " + nf(bill.vat) + "원 + 전력산업기반기금 " + nf(bill.fund) + "원",
        "· 구간 안내: " + info.message.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
      ].filter(Boolean);
      var text = lines.join("\n");
      var done = function () {
        var original = els.copyBtn.textContent;
        els.copyBtn.textContent = "복사됨 ✓";
        window.setTimeout(function () {
          els.copyBtn.textContent = original;
        }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else {
        fallbackCopy(text, done);
      }
    });
  }

  function fallbackCopy(text, cb) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      cb();
    } catch (e) {
      /* 복사 실패 시 조용히 무시 */
    }
  }

  render();
})();
