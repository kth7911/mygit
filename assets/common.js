/* 전기요금 계산소 — 공통 스크립트 (연도 표시 등) */
(function () {
  "use strict";
  var yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
