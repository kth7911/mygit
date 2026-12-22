/* ==========================================================================
   전기요금 계산소 — 계산 핵심 로직 (브라우저 + 검증 스크립트 공용)
   요금 기준: 한국전력공사 전기공급약관 별표 1 (주택용 저압·고압)
              기후환경요금 9.0원/kWh (2023.1.1~)
              연료비조정단가 +5.0원/kWh (2026년 4분기)
              전력산업기반기금 2.7% (2025.7.1~)
              부가가치세 10%
   기준 확인일: 2026-12-23
   ========================================================================== */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PowerCore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var RATES = {
    low: {
      key: "low",
      label: "주택용 저압",
      base: [910, 1600, 7300],
      energy: [120.0, 214.6, 307.3],
      superRate: 736.2
    },
    high: {
      key: "high",
      label: "주택용 고압",
      base: [730, 1260, 6060],
      energy: [105.0, 174.0, 242.3],
      superRate: 593.3
    },
    climate: 9.0,
    fuel: 5.0,
    vatRate: 0.1,
    fundRate: 0.027,
    minCharge: 1000,
    superThreshold: 1000,
    tariffBasis: "2026년 4분기"
  };

  // 하계(7~8월)는 구간 경계 300/450kWh, 그 외는 200/400kWh.
  // 슈퍼유저(1,000kWh 초과분)는 하계(7~8월)와 동계(12~2월)에만 적용.
  var SEASONS = {
    summer: {
      key: "summer",
      label: "하계 (7~8월)",
      short: "하계",
      b1: 300,
      b2: 450,
      superUser: true
    },
    winter: {
      key: "winter",
      label: "동계 (12~2월)",
      short: "동계",
      b1: 200,
      b2: 400,
      superUser: true
    },
    normal: {
      key: "normal",
      label: "봄·가을 (3~6월, 9~11월)",
      short: "봄·가을",
      b1: 200,
      b2: 400,
      superUser: false
    }
  };

  // 한전 복지할인 (2026년 기준, 정부24·한전 안내)
  // 정액형: 월 한도 (여름철 6.1~8.31 한도 상향)
  // 정률형: 요금의 30% (가족 유형은 월 16,000원 한도)
  var DISCOUNTS = {
    none: { key: "none", label: "해당 없음", type: "none" },
    disability: {
      key: "disability",
      label: "장애인·유공자·기초생활(생계·의료)",
      type: "fixed",
      cap: 16000,
      capSummer: 20000
    },
    basic_housing: {
      key: "basic_housing",
      label: "기초생활(주거·교육)",
      type: "fixed",
      cap: 10000,
      capSummer: 12000
    },
    near_poor: {
      key: "near_poor",
      label: "차상위계층",
      type: "fixed",
      cap: 8000,
      capSummer: 10000
    },
    family: {
      key: "family",
      label: "대가족(5인 이상)·3자녀 이상·출산가구",
      type: "percent",
      rate: 0.3,
      cap: 16000
    },
    lifesupport: {
      key: "lifesupport",
      label: "생명유지장치 사용 가구",
      type: "percent",
      rate: 0.3,
      cap: Infinity
    }
  };

  // 가전 프리셋 (일반적인 가정용 제품 기준 예시 — 실제 소비전력은 제품 라벨 확인)
  var APPLIANCE_PRESETS = [
    { id: "ac", name: "에어컨 (스탠드·인버터)", icon: "❄️", w: 1200, hours: 4, days: 30, note: "하루 4시간 · 30일" },
    { id: "ac_wall", name: "에어컨 (벽걸이)", icon: "🌬️", w: 650, hours: 5, days: 30, note: "하루 5시간 · 30일" },
    { id: "dehumidifier", name: "제습기", icon: "💧", w: 250, hours: 8, days: 30, note: "하루 8시간 · 30일" },
    { id: "dryer", name: "건조기", icon: "👕", w: 1000, hours: 1.5, days: 12, note: "1회 90분 · 주 3회(월 12일)" },
    { id: "heater", name: "전기히터", icon: "🔥", w: 1500, hours: 2, days: 30, note: "하루 2시간 · 30일" },
    { id: "induction", name: "인덕션", icon: "🍳", w: 2000, hours: 0.5, days: 30, note: "하루 30분 · 30일" },
    { id: "pc", name: "데스크톱 PC (+모니터)", icon: "🖥️", w: 300, hours: 5, days: 30, note: "하루 5시간 · 30일" },
    { id: "aircleaner", name: "공기청정기", icon: "🌿", w: 45, hours: 24, days: 30, note: "하루 24시간 · 30일" }
  ];

  // 표준 차단기 정격 (참고용, 배선용 차단기·MCCB 일반 규격)
  var STANDARD_BREAKERS = [
    15, 20, 30, 40, 50, 63, 75, 100, 125, 150, 175, 200, 225, 250, 300, 400, 500, 630, 800, 1000
  ];

  function clamp(n, lo, hi) {
    if (!isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function seasonForMonth(month) {
    var m = Number(month);
    if (m === 7 || m === 8) return "summer";
    if (m === 12 || m === 1 || m === 2) return "winter";
    return "normal";
  }

  /**
   * 한전 주택용 전기요금 계산.
   * @param {number} usageKwh 월 사용량(kWh)
   * @param {{type?: 'low'|'high', season?: 'summer'|'winter'|'normal', discount?: string}} options
   */
  function calcBill(usageKwh, options) {
    options = options || {};
    var typeKey = RATES[options.type] ? options.type : "low";
    var seasonKey = SEASONS[options.season] ? options.season : "normal";
    var discountKey = DISCOUNTS[options.discount] ? options.discount : "none";

    var rate = RATES[typeKey];
    var season = SEASONS[seasonKey];
    var disc = DISCOUNTS[discountKey];

    var kwh = Math.max(0, Math.round(Number(usageKwh) || 0));
    var b1 = season.b1;
    var b2 = season.b2;

    var k1 = Math.min(kwh, b1);
    var k2 = Math.max(0, Math.min(kwh, b2) - b1);
    var k3;
    var kSuper;
    if (season.superUser) {
      k3 = Math.max(0, Math.min(kwh, RATES.superThreshold) - b2);
      kSuper = Math.max(0, kwh - RATES.superThreshold);
    } else {
      k3 = Math.max(0, kwh - b2);
      kSuper = 0;
    }

    var tier; // 1, 2, 3, 4(슈퍼유저)
    var baseFee;
    if (kwh <= b1) {
      tier = 1;
      baseFee = rate.base[0];
    } else if (kwh <= b2) {
      tier = 2;
      baseFee = rate.base[1];
    } else {
      tier = 3;
      baseFee = rate.base[2];
    }
    if (kSuper > 0) tier = 4;

    var e1 = Math.floor(k1 * rate.energy[0]);
    var e2 = Math.floor(k2 * rate.energy[1]);
    var e3 = Math.floor(k3 * rate.energy[2]);
    var eSuper = Math.floor(kSuper * rate.superRate);
    var energyCharge = e1 + e2 + e3 + eSuper;

    var climateCharge = Math.floor(kwh * RATES.climate);
    var fuelCharge = Math.floor(kwh * RATES.fuel);

    var rawSubtotal = baseFee + energyCharge + climateCharge + fuelCharge;
    var minApplied = rawSubtotal < RATES.minCharge;
    var subtotalBeforeDiscount = Math.max(RATES.minCharge, rawSubtotal);

    // 복지할인: 여름철(6.1~8.31) 한도 상향은 하계(7~8월) 선택 시 반영 (6월은 별도 안내)
    var summerWelfare = seasonKey === "summer";
    var discountAmount = 0;
    if (disc.type === "fixed") {
      var cap = summerWelfare ? disc.capSummer : disc.cap;
      discountAmount = Math.min(subtotalBeforeDiscount, cap);
    } else if (disc.type === "percent") {
      discountAmount = Math.floor(subtotalBeforeDiscount * disc.rate);
      if (isFinite(disc.cap)) discountAmount = Math.min(discountAmount, disc.cap);
      discountAmount = Math.min(discountAmount, subtotalBeforeDiscount);
    }

    var subtotal = Math.max(0, subtotalBeforeDiscount - discountAmount);
    var vat = Math.round(subtotal * RATES.vatRate); // 원 미만 반올림(4사5입)
    var fund = Math.floor((subtotal * RATES.fundRate) / 10) * 10; // 10원 미만 절사
    var total = Math.floor((subtotal + vat + fund) / 10) * 10; // 10원 미만 절사

    return {
      kwh: kwh,
      type: typeKey,
      typeLabel: rate.label,
      season: seasonKey,
      seasonLabel: season.label,
      seasonShort: season.short,
      discount: discountKey,
      discountLabel: disc.label,
      b1: b1,
      b2: b2,
      superUser: season.superUser,
      tier: tier,
      tierLabel: tier === 4 ? "슈퍼유저" : tier + "단계",
      rates: {
        base: rate.base.slice(),
        energy: rate.energy.slice(),
        superRate: rate.superRate,
        climate: RATES.climate,
        fuel: RATES.fuel
      },
      baseFee: baseFee,
      k1: k1,
      k2: k2,
      k3: k3,
      kSuper: kSuper,
      e1: e1,
      e2: e2,
      e3: e3,
      eSuper: eSuper,
      energyCharge: energyCharge,
      climateCharge: climateCharge,
      fuelCharge: fuelCharge,
      rawSubtotal: rawSubtotal,
      minApplied: minApplied,
      subtotalBeforeDiscount: subtotalBeforeDiscount,
      discountAmount: discountAmount,
      subtotal: subtotal,
      vat: vat,
      fund: fund,
      total: total,
      avgPerKwh: kwh > 0 ? total / kwh : 0
    };
  }

  /**
   * 다음 누진 구간까지 남은 사용량과 경계 초과 시 증가액.
   */
  function nextTierInfo(bill, options) {
    var opts = options || {};
    var kwh = bill.kwh;
    var b1 = bill.b1;
    var b2 = bill.b2;
    var type = bill.type;
    var season = bill.season;
    var discount = bill.discount;

    function crossingDelta(threshold) {
      var before = calcBill(threshold, { type: type, season: season, discount: discount });
      var after = calcBill(threshold + 1, { type: type, season: season, discount: discount });
      return after.total - before.total;
    }

    if (kwh < b1) {
      return {
        kind: "next",
        remaining: b1 - kwh,
        boundary: b1,
        nextTier: 2,
        delta: crossingDelta(b1),
        message:
          "2단계(" + (b1 + 1) + "kWh부터)까지 <strong>" + (b1 - kwh) + "kWh</strong> 남았어요. " +
          "경계를 넘으면 기본요금이 " + bill.rates.base[1].toLocaleString("ko-KR") + "원으로 오르고, " +
          "2단계 단가는 kWh당 " + bill.rates.energy[1] + "원이에요." +
          "<span class='next-sub'>" + (b1 + 1) + "kWh가 되면 청구액이 약 <strong>" +
          crossingDelta(b1).toLocaleString("ko-KR") + "원</strong> 늘어요.</span>"
      };
    }
    if (kwh === b1) {
      return {
        kind: "next",
        remaining: 0,
        boundary: b1,
        nextTier: 2,
        delta: crossingDelta(b1),
        message:
          "지금 <strong>1kWh</strong>만 더 쓰면 2단계로 넘어가요. " +
          (b1 + 1) + "kWh 청구액은 약 <strong>" + crossingDelta(b1).toLocaleString("ko-KR") + "원</strong> 늘어요."
      };
    }
    if (kwh < b2) {
      return {
        kind: "next",
        remaining: b2 - kwh,
        boundary: b2,
        nextTier: 3,
        delta: crossingDelta(b2),
        message:
          "3단계(" + (b2 + 1) + "kWh부터)까지 <strong>" + (b2 - kwh) + "kWh</strong> 남았어요. " +
          "경계를 넘으면 기본요금이 " + bill.rates.base[2].toLocaleString("ko-KR") + "원으로 오르고, " +
          "3단계 단가는 kWh당 " + bill.rates.energy[2] + "원이에요." +
          "<span class='next-sub'>" + (b2 + 1) + "kWh가 되면 청구액이 약 <strong>" +
          crossingDelta(b2).toLocaleString("ko-KR") + "원</strong> 늘어요.</span>"
      };
    }
    if (kwh === b2) {
      return {
        kind: "next",
        remaining: 0,
        boundary: b2,
        nextTier: 3,
        delta: crossingDelta(b2),
        message:
          "지금 <strong>1kWh</strong>만 더 쓰면 3단계로 넘어가요. 기본요금이 " +
          bill.rates.base[2].toLocaleString("ko-KR") + "원으로 오르고, 청구액이 약 <strong>" +
          crossingDelta(b2).toLocaleString("ko-KR") + "원</strong> 늘어요."
      };
    }
    if (bill.superUser && kwh < RATES.superThreshold) {
      return {
        kind: "warning",
        remaining: RATES.superThreshold - kwh,
        boundary: RATES.superThreshold,
        nextTier: 4,
        delta: crossingDelta(RATES.superThreshold),
        message:
          "슈퍼유저 구간(1,000kWh 초과)까지 <strong>" + (RATES.superThreshold - kwh) +
          "kWh</strong> 남았어요. 1,000kWh를 넘는 양에는 kWh당 " +
          bill.rates.superRate + "원이 적용돼요." +
          "<span class='next-sub'>1,001kWh가 되면 청구액이 약 <strong>" +
          crossingDelta(RATES.superThreshold).toLocaleString("ko-KR") + "원</strong> 늘어요.</span>"
      };
    }
    if (bill.superUser) {
      return {
        kind: "super",
        remaining: 0,
        boundary: RATES.superThreshold,
        nextTier: null,
        delta: 0,
        message:
          "<strong>슈퍼유저 구간</strong>이에요. 1,000kWh 초과분(" + bill.kSuper +
          "kWh)에 kWh당 " + bill.rates.superRate + "원이 적용됐어요."
      };
    }
    return {
      kind: "top",
      remaining: null,
      boundary: null,
      nextTier: null,
      delta: 0,
      message:
        "현재 <strong>3단계(최고 구간)</strong>이에요. " + bill.seasonShort +
        "에는 1,000kWh를 넘어도 슈퍼유저 요금이 적용되지 않아요. " +
        "슈퍼유저 요금은 하계(7~8월)·동계(12~2월)에만 붙어요."
    };
  }

  /**
   * 가전제품 월 전력량(kWh).
   */
  function calcAppliance(energy) {
    energy = energy || {};
    var w = Math.max(0, Number(energy.w) || 0);
    var hours = Math.max(0, Number(energy.hours) || 0);
    var days = Math.max(0, Number(energy.days) || 0);
    var kwh = (w / 1000) * hours * days;
    return {
      w: w,
      hours: hours,
      days: days,
      kwh: kwh,
      kwhRounded: Math.round(kwh * 10) / 10
    };
  }

  /**
   * 전력·전류·차단기 용량 계산.
   * @param {{phase?: 'single'|'three', voltage?: number, mode?: 'kw'|'kva'|'a', value?: number, pf?: number}} input
   */
  function calcPower(input) {
    input = input || {};
    var phase = input.phase === "three" ? "three" : "single";
    var voltage = Math.max(1, Number(input.voltage) || (phase === "three" ? 380 : 220));
    var mode = input.mode === "kva" || input.mode === "a" ? input.mode : "kw";
    var value = Math.max(0, Number(input.value) || 0);
    var pf = clamp(Number(input.pf) || 1, 0.1, 1);
    var factor = phase === "three" ? Math.sqrt(3) : 1;

    var kw;
    var kva;
    var amps;
    if (mode === "kw") {
      kw = value;
      kva = kw / pf;
      amps = (kw * 1000) / (factor * voltage * pf);
    } else if (mode === "kva") {
      kva = value;
      kw = kva * pf;
      amps = (kva * 1000) / (factor * voltage);
    } else {
      amps = value;
      kva = (factor * voltage * amps) / 1000;
      kw = kva * pf;
    }

    var designAmps = amps * 1.25;
    var recommendedBreaker = null;
    for (var i = 0; i < STANDARD_BREAKERS.length; i++) {
      if (STANDARD_BREAKERS[i] >= designAmps) {
        recommendedBreaker = STANDARD_BREAKERS[i];
        break;
      }
    }

    // 차단기 정격별 최대 연속 부하 참고표 (정격의 80% = 연속부하 기준)
    var breakerTable = [15, 20, 30, 40, 50, 63, 100].map(function (rating) {
      var continuousAmps = rating * 0.8;
      var maxKw = (factor * voltage * continuousAmps * pf) / 1000;
      return {
        rating: rating,
        continuousAmps: continuousAmps,
        maxKw: maxKw
      };
    });

    return {
      phase: phase,
      phaseLabel: phase === "three" ? "3상" : "단상",
      voltage: voltage,
      mode: mode,
      value: value,
      pf: pf,
      kw: kw,
      kva: kva,
      amps: amps,
      designAmps: designAmps,
      recommendedBreaker: recommendedBreaker,
      breakerTable: breakerTable
    };
  }

  return {
    RATES: RATES,
    SEASONS: SEASONS,
    DISCOUNTS: DISCOUNTS,
    APPLIANCE_PRESETS: APPLIANCE_PRESETS,
    STANDARD_BREAKERS: STANDARD_BREAKERS,
    seasonForMonth: seasonForMonth,
    calcBill: calcBill,
    nextTierInfo: nextTierInfo,
    calcAppliance: calcAppliance,
    calcPower: calcPower,
    round1: round1
  };
});
