/* 전기요금 계산소 — 전력·전류·차단기 용량 변환 계산기 UI */
(function () {
  "use strict";

  var core = window.PowerCore;
  if (!core) return;

  function nf(n, digits) {
    var d = digits === undefined ? 1 : digits;
    return Number(n).toLocaleString("ko-KR", {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    });
  }

  var els = {
    phaseGroup: document.getElementById("pwPhase"),
    voltage: document.getElementById("pwVoltage"),
    modeGroup: document.getElementById("pwMode"),
    value: document.getElementById("pwValue"),
    valueLabel: document.getElementById("pwValueLabel"),
    valueUnit: document.getElementById("pwValueUnit"),
    pf: document.getElementById("pwPf"),
    pfVal: document.getElementById("pwPfVal"),
    pfChips: document.getElementById("pwPfChips"),
    examples: document.getElementById("pwExamples"),
    kw: document.getElementById("pwKw"),
    kva: document.getElementById("pwKva"),
    amps: document.getElementById("pwAmps"),
    breaker: document.getElementById("pwBreaker"),
    breakerSub: document.getElementById("pwBreakerSub"),
    designAmps: document.getElementById("pwDesignAmps"),
    formula: document.getElementById("pwFormula"),
    tableHead: document.getElementById("pwTableHead"),
    tableBody: document.getElementById("pwTableBody")
  };

  var state = {
    phase: "single",
    voltage: 220,
    mode: "kw",
    value: 2,
    pf: 1
  };

  var EXAMPLES = [
    { label: "3상 380V · 5kW 모터", phase: "three", voltage: 380, mode: "kw", value: 5, pf: 0.85 },
    { label: "단상 220V · 2kW 히터", phase: "single", voltage: 220, mode: "kw", value: 2, pf: 1 },
    { label: "3상 380V · 30A", phase: "three", voltage: 380, mode: "a", value: 30, pf: 0.9 },
    { label: "단상 220V · 3kVA", phase: "single", voltage: 220, mode: "kva", value: 3, pf: 0.9 }
  ];

  function setPressed(group, attr, value) {
    if (!group) return;
    var btns = group.querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-pressed", btns[i].getAttribute(attr) === value ? "true" : "false");
    }
  }

  function unitFor(mode) {
    if (mode === "a") return "A";
    if (mode === "kva") return "kVA";
    return "kW";
  }

  function render() {
    var result = core.calcPower(state);

    setPressed(els.phaseGroup, "data-value", state.phase);
    setPressed(els.modeGroup, "data-value", state.mode);

    if (document.activeElement !== els.voltage) els.voltage.value = String(state.voltage);
    if (document.activeElement !== els.value) els.value.value = String(state.value);
    if (els.valueUnit) els.valueUnit.textContent = unitFor(state.mode);
    if (els.valueLabel) {
      els.valueLabel.textContent = state.mode === "a" ? "전류" : state.mode === "kva" ? "피상전력" : "전력";
    }
    if (els.value) {
      els.value.setAttribute("step", state.mode === "a" ? "1" : "0.1");
      els.value.setAttribute("min", "0");
    }

    if (els.pf) els.pf.value = state.pf.toFixed(2);
    if (els.pfVal) els.pfVal.textContent = state.pf.toFixed(2);
    if (els.pfChips) {
      var pfBtns = els.pfChips.querySelectorAll("button");
      for (var i = 0; i < pfBtns.length; i++) {
        pfBtns[i].setAttribute(
          "aria-pressed",
          Math.abs(Number(pfBtns[i].getAttribute("data-pf")) - state.pf) < 0.001 ? "true" : "false"
        );
      }
    }

    if (els.kw) els.kw.textContent = nf(result.kw, 2);
    if (els.kva) els.kva.textContent = nf(result.kva, 2);
    if (els.amps) els.amps.textContent = nf(result.amps, 1);
    if (els.designAmps) els.designAmps.textContent = nf(result.designAmps, 1);
    var isEmpty = result.amps <= 0;
    if (els.breaker) {
      els.breaker.textContent = isEmpty
        ? "—"
        : result.recommendedBreaker
          ? result.recommendedBreaker + " A"
          : "1,000A 초과";
    }
    if (els.breakerSub) {
      els.breakerSub.textContent = isEmpty
        ? "부하 값을 입력하면 권장 차단기를 계산합니다"
        : result.recommendedBreaker
          ? "부하전류 × 1.25 = " + nf(result.designAmps, 1) + " A 이상 → 표준 정격 " + result.recommendedBreaker + " A"
          : "부하전류가 커서 개별 수배전 설계가 필요해요";
    }

    var phasePrefix = state.phase === "three" ? "√3 × " : "";
    var phaseName = state.phase === "three" ? "3상" : "단상";
    if (els.formula) {
      var f;
      if (state.mode === "kw") {
        f =
          "전류 I = P × 1,000 ÷ (" + phasePrefix + "V × PF) = " + nf(result.kw, 2) + "kW × 1,000 ÷ (" +
          phasePrefix + state.voltage + "V × " + result.pf.toFixed(2) + ") = " + nf(result.amps, 1) + " A";
      } else if (state.mode === "kva") {
        f =
          "전류 I = S × 1,000 ÷ (" + phasePrefix + "V) = " + nf(result.kva, 2) + "kVA × 1,000 ÷ (" +
          phasePrefix + state.voltage + "V) = " + nf(result.amps, 1) + " A · 유효전력 P = S × PF = " + nf(result.kw, 2) + " kW";
      } else {
        f =
          "유효전력 P = " + phasePrefix + "V × I × PF ÷ 1,000 = " + nf(result.kw, 2) + "kW · 피상전력 S = " +
          phasePrefix + "V × I ÷ 1,000 = " + nf(result.kva, 2) + " kVA";
      }
      els.formula.textContent = f;
    }

    if (els.tableHead) {
      els.tableHead.textContent =
        phaseName + " " + state.voltage + "V · 역률 " + result.pf.toFixed(2) + " 기준 (연속부하 80%)";
    }
    if (els.tableBody) {
      els.tableBody.innerHTML = result.breakerTable
        .map(function (r) {
          var here = r.rating === result.recommendedBreaker;
          return (
            '<tr class="' + (here ? "here" : "") + '"><td>' + r.rating + " A" +
            (here ? " <small>현재 권장</small>" : "") + "</td><td>" + nf(r.continuousAmps, 0) +
            " A</td><td>" + nf(r.maxKw, 1) + " kW</td></tr>"
          );
        })
        .join("");
    }
  }

  function renderExamples() {
    if (!els.examples) return;
    els.examples.innerHTML = EXAMPLES.map(function (ex, i) {
      return '<button type="button" class="chip" data-ex="' + i + '">' + ex.label + "</button>";
    }).join("");
  }

  if (els.phaseGroup) {
    els.phaseGroup.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      var next = btn.getAttribute("data-value");
      if (!next) return;
      var prev = state.phase;
      state.phase = next;
      if (prev !== next) {
        state.voltage = next === "three" ? 380 : 220;
        if (next === "three" && state.pf === 1) state.pf = 0.85;
        if (next === "single" && state.pf === 0.85) state.pf = 1;
      }
      render();
    });
  }

  if (els.modeGroup) {
    els.modeGroup.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      var next = btn.getAttribute("data-value");
      if (!next) return;
      state.mode = next;
      render();
    });
  }

  if (els.voltage) {
    els.voltage.addEventListener("input", function () {
      var v = Number(els.voltage.value);
      if (els.voltage.value === "" || !Number.isFinite(v) || v <= 0) return;
      state.voltage = Math.min(100000, v);
      render();
    });
  }

  if (els.value) {
    els.value.addEventListener("input", function () {
      var v = Number(els.value.value);
      state.value = Number.isFinite(v) && v >= 0 ? v : 0;
      render();
    });
  }

  if (els.pf) {
    els.pf.addEventListener("input", function () {
      state.pf = Number(els.pf.value);
      render();
    });
  }

  if (els.pfChips) {
    els.pfChips.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      state.pf = Number(btn.getAttribute("data-pf"));
      render();
    });
  }

  if (els.examples) {
    els.examples.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      var ex = EXAMPLES[Number(btn.getAttribute("data-ex"))];
      if (!ex) return;
      state.phase = ex.phase;
      state.voltage = ex.voltage;
      state.mode = ex.mode;
      state.value = ex.value;
      state.pf = ex.pf;
      render();
    });
  }

  renderExamples();
  render();
})();
