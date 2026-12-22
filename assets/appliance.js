/* 전기요금 계산소 — 가전제품 전기요금 계산기 UI */
(function () {
  "use strict";

  var core = window.PowerCore;
  if (!core) return;

  function nf(n) {
    return Math.round(n).toLocaleString("ko-KR");
  }

  function num(el, fallback) {
    if (!el) return fallback;
    var v = Number(el.value);
    return Number.isFinite(v) ? v : fallback;
  }

  var els = {
    presets: document.getElementById("apPresets"),
    activeName: document.getElementById("apActiveName"),
    w: document.getElementById("apW"),
    hours: document.getElementById("apHours"),
    days: document.getElementById("apDays"),
    base: document.getElementById("apBase"),
    type: document.getElementById("apType"),
    season: document.getElementById("apSeason"),
    kwh: document.getElementById("apKwh"),
    kwhSub: document.getElementById("apKwhSub"),
    delta: document.getElementById("apDelta"),
    deltaSub: document.getElementById("apDeltaSub"),
    before: document.getElementById("apBefore"),
    beforeSub: document.getElementById("apBeforeSub"),
    after: document.getElementById("apAfter"),
    afterSub: document.getElementById("apAfterSub"),
    avg: document.getElementById("apAvg"),
    avgSub: document.getElementById("apAvgSub"),
    warn: document.getElementById("apWarn"),
    breakdown: document.getElementById("apBreakdown"),
    addBtn: document.getElementById("apAddBtn"),
    list: document.getElementById("apList"),
    basketSummary: document.getElementById("apBasketSummary"),
    basketEmpty: document.getElementById("apBasketEmpty")
  };

  var presets = core.APPLIANCE_PRESETS;
  var activePresetId = "ac";
  var basket = [];

  function seasonForMonth() {
    return core.seasonForMonth(new Date().getMonth() + 1);
  }

  // 기본값: 에어컨 프리셋 + 이번 달 계절
  if (els.type) els.type.value = "low";
  if (els.season) els.season.value = seasonForMonth();
  if (els.base) els.base.value = "350";
  var first = presets[0];
  if (els.w) els.w.value = String(first.w);
  if (els.hours) els.hours.value = String(first.hours);
  if (els.days) els.days.value = String(first.days);

  function activePreset() {
    for (var i = 0; i < presets.length; i++) {
      if (presets[i].id === activePresetId) return presets[i];
    }
    return null;
  }

  function itemName() {
    var p = activePreset();
    if (p) return p.name;
    return "직접 입력 가전";
  }

  function renderPresets() {
    if (!els.presets) return;
    els.presets.innerHTML = presets
      .map(function (p) {
        return (
          '<button type="button" class="preset-btn" data-id="' + p.id + '" aria-pressed="' +
          (p.id === activePresetId ? "true" : "false") + '">' +
          '<span class="pb-name">' + p.icon + " " + p.name + "</span>" +
          '<span class="pb-meta">' + p.w + "W · " + p.note + "</span>" +
          "</button>"
        );
      })
      .join("");
  }

  function opts() {
    return {
      type: els.type ? els.type.value : "low",
      season: els.season ? els.season.value : seasonForMonth(),
      discount: "none"
    };
  }

  function renderBreakdown(before, after) {
    if (!els.breakdown) return;
    var rows = [
      ["기본요금", before.baseFee, after.baseFee],
      ["전력량요금", before.energyCharge, after.energyCharge],
      ["기후환경요금", before.climateCharge, after.climateCharge],
      ["연료비조정요금", before.fuelCharge, after.fuelCharge],
      ["부가가치세 (10%)", before.vat, after.vat],
      ["전력산업기반기금 (2.7%)", before.fund, after.fund]
    ];
    var html = rows
      .map(function (r) {
        var diff = r[2] - r[1];
        return (
          "<tr><td>" + r[0] + "</td><td>" + nf(r[1]) + "원</td><td>" + nf(r[2]) +
          '원</td><td class="diff">' + (diff > 0 ? "+" : "") + nf(diff) + "원</td></tr>"
        );
      })
      .join("");
    var totalDiff = after.total - before.total;
    html +=
      '<tr class="total-row"><td>청구 예상액</td><td>' + nf(before.total) + "원</td><td>" + nf(after.total) +
      '원</td><td class="diff">' + (totalDiff > 0 ? "+" : "") + nf(totalDiff) + "원</td></tr>";
    els.breakdown.innerHTML = html;
  }

  function render() {
    renderPresets();
    var p = activePreset();
    if (els.activeName) els.activeName.textContent = p ? p.icon + " " + p.name : "✏️ 직접 입력 가전";

    var w = Math.max(0, Math.min(100000, num(els.w, 0)));
    var hours = Math.max(0, Math.min(24, num(els.hours, 0)));
    var days = Math.max(0, Math.min(31, num(els.days, 0)));
    var baseKwh = Math.max(0, Math.min(10000, Math.round(num(els.base, 0))));

    var item = core.calcAppliance({ w: w, hours: hours, days: days });
    var itemKwh = Math.round(item.kwh);
    var before = core.calcBill(baseKwh, opts());
    var after = core.calcBill(baseKwh + itemKwh, opts());
    var delta = after.total - before.total;
    var avg = itemKwh > 0 ? delta / itemKwh : 0;

    if (els.kwh) els.kwh.textContent = item.kwh.toFixed(1);
    if (els.kwhSub) {
      els.kwhSub.textContent = nf(w) + "W × " + hours + "시간 × " + days + "일 ÷ 1,000";
    }
    if (els.delta) els.delta.textContent = "+" + nf(delta);
    if (els.deltaSub) {
      els.deltaSub.textContent = "현재 " + nf(baseKwh) + " kWh → " + nf(baseKwh + itemKwh) + " kWh";
    }
    if (els.before) els.before.textContent = nf(before.total);
    if (els.beforeSub) {
      els.beforeSub.textContent = before.tierLabel + " · " + before.seasonShort;
    }
    if (els.after) els.after.textContent = nf(after.total);
    if (els.afterSub) {
      els.afterSub.textContent = after.tierLabel + " · " + after.seasonShort;
    }
    if (els.avg) els.avg.textContent = avg.toFixed(1);
    if (els.avgSub) {
      els.avgSub.textContent = itemKwh > 0 ? "증가액 ÷ " + nf(itemKwh) + " kWh" : "전력량을 입력해 주세요";
    }

    // 누진 경계 경고
    if (els.warn) {
      if (itemKwh <= 0) {
        els.warn.className = "callout";
        els.warn.innerHTML = "소비전력·사용시간·사용일수를 넣으면 추가 전기요금이 계산돼요.";
      } else if (after.tier > before.tier) {
        els.warn.className = "callout amber";
        els.warn.innerHTML =
          "<strong>누진 단계가 " + before.tierLabel + " → " + after.tierLabel + "로 올라가요.</strong> " +
          "경계(" + (after.tier === 4 ? "1,000" : after.tier === 3 ? after.b2 : after.b1) +
          " kWh)를 넘으면서 기본요금과 다음 구간 단가가 함께 붙어 추가 요금이 커집니다.";
      } else if (after.tier === 4) {
        els.warn.className = "callout";
        els.warn.innerHTML = "<strong>슈퍼유저 구간</strong> 사용량이에요. 1,000 kWh 초과분에는 kWh당 " + after.rates.superRate + "원이 적용돼요.";
      } else if (after.tier === 3) {
        els.warn.className = "callout";
        els.warn.innerHTML =
          "이미 <strong>3단계 구간</strong>이라 추가 전력량에는 kWh당 " + after.rates.energy[2] +
          "원(저압 기준)이 붙어요.";
      } else {
        els.warn.className = "callout green";
        els.warn.innerHTML =
          "현재 " + before.tierLabel + " 구간 안에 있어요. 같은 단계 안에서는 추가 전력량에 kWh당 " +
          after.rates.energy[after.tier - 1] + "원이 적용됩니다.";
      }
    }

    renderBreakdown(before, after);
    renderBasket(baseKwh, before);

    if (els.addBtn) {
      els.addBtn.disabled = itemKwh <= 0;
    }
  }

  function roundTotalBasketKwh() {
    var total = 0;
    for (var i = 0; i < basket.length; i++) total += basket[i].kwh;
    return total;
  }

  function renderBasket(baseKwh, before) {
    if (!els.list) return;
    if (basket.length === 0) {
      els.list.innerHTML = "";
      if (els.basketEmpty) els.basketEmpty.style.display = "block";
      if (els.basketSummary) {
        els.basketSummary.innerHTML =
          "현재 입력한 가전 1대 기준으로 먼저 계산해 보고, 여러 대를 쓸 때는 <strong>목록에 추가</strong>로 합산해 보세요.";
      }
      return;
    }
    if (els.basketEmpty) els.basketEmpty.style.display = "none";
    els.list.innerHTML = basket
      .map(function (b, i) {
        return (
          "<li>" +
          '<span class="il-name">' + b.name + "</span>" +
          '<span class="il-kwh">' + b.kwh.toFixed(1) + " kWh</span>" +
          '<button type="button" class="il-remove" data-index="' + i + '" aria-label="' + b.name + ' 삭제">✕</button>' +
          "</li>"
        );
      })
      .join("");

    var total = roundTotalBasketKwh();
    var totalKwh = Math.round(total);
    var after = core.calcBill(baseKwh + totalKwh, opts());
    var delta = after.total - before.total;
    if (els.basketSummary) {
      els.basketSummary.innerHTML =
        "목록 합계 <strong>" + total.toFixed(1) + " kWh</strong> · 현재 " + nf(baseKwh) +
        " kWh에 더하면 청구액이 약 <strong>+" + nf(delta) + "원</strong> (" +
        nf(after.total) + "원 · " + after.tierLabel + ") 늘어나요.";
    }
  }

  if (els.presets) {
    els.presets.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      var preset = null;
      for (var i = 0; i < presets.length; i++) if (presets[i].id === id) preset = presets[i];
      if (!preset) return;
      activePresetId = id;
      els.w.value = String(preset.w);
      els.hours.value = String(preset.hours);
      els.days.value = String(preset.days);
      render();
    });
  }

  function onManualInput() {
    activePresetId = null;
    render();
  }

  ["w", "hours", "days", "base"].forEach(function (key) {
    if (els[key]) els[key].addEventListener("input", onManualInput);
  });
  if (els.type) els.type.addEventListener("change", render);
  if (els.season) els.season.addEventListener("change", render);

  if (els.addBtn) {
    els.addBtn.addEventListener("click", function () {
      var w = Math.max(0, Math.min(100000, num(els.w, 0)));
      var hours = Math.max(0, Math.min(24, num(els.hours, 0)));
      var days = Math.max(0, Math.min(31, num(els.days, 0)));
      var item = core.calcAppliance({ w: w, hours: hours, days: days });
      if (item.kwh <= 0) return;
      basket.push({
        name: itemName() + " " + nf(w) + "W·" + hours + "h×" + days + "일",
        kwh: item.kwh,
        w: w,
        hours: hours,
        days: days
      });
      render();
    });
  }

  if (els.list) {
    els.list.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".il-remove") : null;
      if (!btn) return;
      var idx = Number(btn.getAttribute("data-index"));
      if (Number.isFinite(idx)) {
        basket.splice(idx, 1);
        render();
      }
    });
  }

  render();
})();
