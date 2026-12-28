/* 데일리 라이프 — 2026 가정용 전기요금·누진세 계산기
   - 기본요금·전력량요금: 한국전력 주택용 전력 요금표(2023-11-09 시행, 2026년 4분기 기준 동일)
       저압 910 · 1,600 · 7,300원 / 120.0 · 214.6 · 307.3원/kWh (슈퍼유저 736.2원)
       고압 730 · 1,260 · 6,060원 / 105.0 · 174.0 · 242.3원/kWh (슈퍼유저 601.3원)
   - 누진 구간: 기타 계절 200 · 400kWh / 하계(7~8월) 300 · 450kWh
   - 슈퍼유저: 하계(7~8월)·동계(12~2월) 1,000kWh 초과분
   - 기후환경요금 9.0원/kWh, 연료비조정요금 +5.0원/kWh(2026년 4분기, 2027년 1분기 동일)
   - 부가가치세 10%(원 미만 반올림), 전력산업기반기금 2.7%(10원 미만 절사, 2025.7.1 사용분부터)
   순수 계산 함수는 window.ElectricityCalc2026 으로 노출해 단위 테스트에서 그대로 씁니다. */
(function (root) {
  'use strict';

  var RATES = {
    asOf: '2026-12-27',
    climatePerKwh: 9.0,
    fuelPerKwh: 5.0,
    vatRate: 0.10,
    fundRate: 0.027,
    superThreshold: 1000,
    bounds: { other: [200, 400], summer: [300, 450] },
    voltage: {
      low: { label: '주택용 저압', basic: [910, 1600, 7300], rate: [120.0, 214.6, 307.3], superRate: 736.2 },
      high: { label: '주택용 고압', basic: [730, 1260, 6060], rate: [105.0, 174.0, 242.3], superRate: 601.3 }
    },
    discount: {
      fixed: {
        disabled_veteran: { label: '장애인(중증)·유공자·독립유공자', cap: 16000, summerCap: 20000, stackable: false },
        basic_medical: { label: '기초생활수급자(생계·의료급여)', cap: 16000, summerCap: 20000, stackable: true },
        basic_housing: { label: '기초생활수급자(주거·교육급여)', cap: 10000, summerCap: 12000, stackable: true },
        near_poor: { label: '차상위계층', cap: 8000, summerCap: 10000, stackable: true }
      },
      familyCap: 16000
    }
  };

  function toNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function floor10(x) { return Math.floor((x + 1e-7) / 10) * 10; }

  function fmt(n) {
    var r = Math.round(n);
    return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function numText(v) {
    var r = Math.round(v * 10) / 10;
    if (Math.abs(r - Math.round(r)) < 1e-9) return fmt(r);
    return String(r);
  }

  function tierRangeLabel(season, tierIdx) {
    if (season === 'summer') {
      return tierIdx === 0 ? '300kWh 이하' : (tierIdx === 1 ? '301~450kWh' : '450kWh 초과');
    }
    return tierIdx === 0 ? '200kWh 이하' : (tierIdx === 1 ? '201~400kWh' : '400kWh 초과');
  }

  /* 기본요금 + 전력량요금 + 기후환경요금 + 연료비조정요금 (할인·세금 전) */
  function core(usage, season, winter, voltageKey) {
    var v = RATES.voltage[voltageKey];
    var b = RATES.bounds[season];
    var superApplies = season === 'summer' || !!winter;
    var capped = superApplies ? Math.min(usage, RATES.superThreshold) : usage;
    var t1 = Math.min(capped, b[0]);
    var t2 = Math.max(0, Math.min(capped, b[1]) - b[0]);
    var t3 = Math.max(0, capped - b[1]);
    var superUsed = Math.max(0, usage - capped);

    var tierIdx = usage <= b[0] ? 0 : (usage <= b[1] ? 1 : 2);
    var basicFee = v.basic[tierIdx];
    var energyExact = t1 * v.rate[0] + t2 * v.rate[1] + t3 * v.rate[2] + superUsed * v.superRate;
    var energyCharge = Math.floor(energyExact + 1e-7);
    var climateFee = Math.floor(usage * RATES.climatePerKwh + 1e-7);
    var fuelFee = Math.floor(usage * RATES.fuelPerKwh + 1e-7);
    var electricityTotal = basicFee + energyCharge + climateFee + fuelFee;

    return {
      tierIdx: tierIdx, t1: t1, t2: t2, t3: t3, superUsed: superUsed,
      basicFee: basicFee, energyCharge: energyCharge, climateFee: climateFee, fuelFee: fuelFee,
      electricityTotal: electricityTotal,
      superApplies: superApplies
    };
  }

  function thirtyAmount(base, cap) {
    return Math.min(Math.floor(base * 0.3 + 1e-7), cap);
  }

  /* 복지할인·대가족 할인 (전기요금계에서 차감) */
  function computeDiscount(req, opts) {
    var season = opts.season;
    var welfare = opts.welfare || 'none';
    var largeFamily = !!opts.largeFamily;
    var notes = [];
    var fixed = RATES.discount.fixed[welfare] || null;
    var thirty = null;

    if (welfare === 'lifesupport') {
      thirty = { label: '생명유지장치 사용 가구 30%', cap: Infinity, kind: 'lifesupport' };
    } else if (largeFamily) {
      thirty = { label: '대가족·다자녀·출산 가구 30%', cap: RATES.discount.familyCap, kind: 'family' };
    }
    if (welfare === 'lifesupport' && largeFamily) {
      notes.push('생명유지장치와 대가족·다자녀·출산 가구는 같은 30% 할인이라 한 번만 적용했습니다.');
    }

    var fixedAmt = 0;
    var fixedCap = 0;
    if (fixed) {
      fixedCap = season === 'summer' ? fixed.summerCap : fixed.cap;
      fixedAmt = Math.min(req, fixedCap);
    }

    var amount = 0;
    var label = '';
    var detail = '';
    if (fixed && thirty) {
      var dThirty = thirtyAmount(req, thirty.cap);
      if (fixed.stackable) {
        var remain = Math.max(0, req - fixedAmt);
        var dThirtyRemain = thirtyAmount(remain, thirty.cap);
        amount = fixedAmt + dThirtyRemain;
        label = fixed.label + ' + ' + (thirty.kind === 'lifesupport' ? '생명유지장치 30%' : '대가족 30%');
        detail = fixed.label + ' ' + fmt(fixedAmt) + '원 먼저 차감 후 남은 ' + fmt(remain) + '원의 30%' +
          (thirty.cap === Infinity ? '' : ' (한도 16,000원)');
        notes.push('기초생활수급자·차상위계층 할인은 대가족·다자녀·출산·생명유지장치 30% 할인과 중복 적용됩니다.');
      } else if (fixedAmt >= dThirty) {
        amount = fixedAmt;
        label = fixed.label;
        detail = '장애인·유공자 할인 ' + fmt(fixedAmt) + '원과 30% 할인 ' + fmt(dThirty) + '원 중 큰 금액 적용';
        notes.push('장애인·유공자 할인은 30% 할인과 동시에 받을 수 없어 더 큰 할인 하나만 적용했습니다.');
      } else {
        amount = dThirty;
        label = thirty.label;
        detail = '30% 할인 ' + fmt(dThirty) + '원이 장애인·유공자 할인 ' + fmt(fixedAmt) + '원보다 커서 30% 할인 적용';
        notes.push('장애인·유공자 할인은 30% 할인과 동시에 받을 수 없어 더 큰 할인 하나만 적용했습니다.');
      }
    } else if (fixed) {
      amount = fixedAmt;
      label = fixed.label;
      detail = fixed.label + ' · ' + (season === 'summer' ? '여름철 한도 ' : '월 한도 ') + fmt(fixedCap) + '원' +
        (req <= fixedCap ? ' (요금 전액)' : '');
    } else if (thirty) {
      amount = thirtyAmount(req, thirty.cap);
      label = thirty.label;
      detail = '전기요금계 ' + fmt(req) + '원 × 30%' + (thirty.cap === Infinity ? ' (한도 없음)' : ' · 월 16,000원 한도');
    } else {
      detail = '해당 없음';
    }
    return { amount: amount, label: label, detail: detail, notes: notes };
  }

  function finalNoDiscount(usage, season, winter, voltageKey) {
    var c = core(usage, season, winter, voltageKey);
    var vat = Math.round(c.electricityTotal * RATES.vatRate + 1e-7);
    var fund = floor10(c.electricityTotal * RATES.fundRate);
    return floor10(c.electricityTotal + vat + fund);
  }

  function boundaryJump(boundary, season, winter, voltageKey) {
    var before = finalNoDiscount(boundary, season, winter, voltageKey);
    var after = finalNoDiscount(boundary + 1, season, winter, voltageKey);
    return { from: boundary, to: boundary + 1, before: before, after: after, diff: after - before };
  }

  function calcBill(input) {
    input = input || {};
    var usageRaw = toNumber(input.usage);
    if (!(usageRaw > 0)) return null;
    var usage = Math.round(usageRaw * 10) / 10;
    var season = input.season === 'summer' ? 'summer' : 'other';
    var winter = season === 'other' && !!input.winter;
    var voltageKey = input.voltage === 'high' ? 'high' : 'low';
    var v = RATES.voltage[voltageKey];
    var b = RATES.bounds[season];

    var c = core(usage, season, winter, voltageKey);
    var disc = computeDiscount(c.electricityTotal, {
      season: season,
      welfare: input.welfare || 'none',
      largeFamily: !!input.largeFamily
    });

    var taxableBase = Math.max(0, c.electricityTotal - disc.amount);
    var vat = Math.round(taxableBase * RATES.vatRate + 1e-7);
    var fund = floor10(taxableBase * RATES.fundRate);
    var total = floor10(taxableBase + vat + fund);

    var superApplies = c.superApplies;
    var superUsed = c.superUsed;
    var superUser = {
      applies: superApplies,
      threshold: RATES.superThreshold,
      rate: v.superRate,
      used: superUsed,
      remaining: superApplies ? Math.max(0, Math.round((RATES.superThreshold - usage) * 10) / 10) : null,
      charge: Math.floor(superUsed * v.superRate + 1e-7)
    };

    var nextTier = null;
    if (usage <= b[0]) {
      nextTier = { boundary: b[0], remain: Math.round((b[0] - usage) * 10) / 10, toTier: 2 };
    } else if (usage <= b[1]) {
      nextTier = { boundary: b[1], remain: Math.round((b[1] - usage) * 10) / 10, toTier: 3 };
    }
    if (nextTier) {
      var toIdx = nextTier.toTier - 1;
      nextTier.nextRate = v.rate[toIdx];
      nextTier.nextBasic = v.basic[toIdx];
      nextTier.toLabel = nextTier.toTier + '단계';
      nextTier.jump = boundaryJump(nextTier.boundary, season, winter, voltageKey);
    }

    var tierLabel = (c.tierIdx + 1) + '단계' + (superUsed > 0 ? ' + 슈퍼유저' : '');
    var seasonLabel = season === 'summer' ? '하계(7~8월)' : (winter ? '기타 계절·동계(12~2월)' : '기타 계절');

    return {
      usage: usage,
      season: season,
      seasonLabel: seasonLabel,
      winter: winter,
      voltage: voltageKey,
      voltageLabel: v.label,
      bounds: b,
      tierIdx: c.tierIdx,
      tierLabel: tierLabel,
      tierRange: tierRangeLabel(season, c.tierIdx),
      tiers: [
        { tier: 1, used: c.t1, rate: v.rate[0] },
        { tier: 2, used: c.t2, rate: v.rate[1] },
        { tier: 3, used: c.t3, rate: v.rate[2] }
      ],
      superUsed: superUsed,
      basicFee: c.basicFee,
      energyCharge: c.energyCharge,
      climateFee: c.climateFee,
      fuelFee: c.fuelFee,
      electricityTotal: c.electricityTotal,
      discountAmount: disc.amount,
      discountLabel: disc.label,
      discountDetail: disc.detail,
      discountNotes: disc.notes,
      taxableBase: taxableBase,
      vat: vat,
      fund: fund,
      total: total,
      avgRate: usage > 0 ? Math.round((total / usage) * 10) / 10 : 0,
      nextTier: nextTier,
      superUser: superUser,
      superJump: superApplies ? boundaryJump(RATES.superThreshold, season, winter, voltageKey) : null,
      ratesAsOf: RATES.asOf
    };
  }

  /* ---------------- DOM (브라우저에서만) ---------------- */

  function row(label, amount, basis) {
    return '<tr><th scope="row">' + label + '</th><td class="num">' + amount + '</td><td class="basis">' + basis + '</td></tr>';
  }

  function won(n) { return fmt(n) + '원'; }

  function initDom() {
    if (typeof document === 'undefined') return;
    var form = document.getElementById('el-form');
    if (!form) return;
    var $ = function (id) { return document.getElementById(id); };
    var usageEl = $('el-usage');
    var winterEl = $('el-winter');
    var winterWrap = $('el-winter-wrap');
    var largeEl = $('el-largefamily');
    var welfareEl = $('el-welfare');
    var errorEl = $('el-error');

    /* GA4 — 계산기 사용 이벤트(페이지당 1회)와 초기화 이벤트. 실패해도 계산기는 그대로 동작합니다. */
    var useTracked = false;
    var lastResetAt = 0;
    function trackCalc(eventName) {
      try {
        if (typeof gtag === 'function') {
          gtag('event', eventName, { calculator_name: 'electricity', site_sub: 'daily' });
        }
      } catch (e) { /* analytics must never break the calculator */ }
    }
    function trackUse() {
      if (useTracked) return;
      useTracked = true;
      trackCalc('calculator_use');
    }
    function trackReset() {
      var now = Date.now();
      if (now - lastResetAt < 1000) return;
      lastResetAt = now;
      trackCalc('calculator_reset');
    }

    function checkedVal(name, fallback) {
      var el = document.querySelector('input[name="' + name + '"]:checked');
      return el ? el.value : fallback;
    }

    function readInput() {
      return {
        usage: toNumber(usageEl.value),
        season: checkedVal('el-season', 'other'),
        winter: !!(winterEl && winterEl.checked),
        voltage: checkedVal('el-voltage', 'low'),
        largeFamily: !!(largeEl && largeEl.checked),
        welfare: welfareEl ? welfareEl.value : 'none'
      };
    }

    function syncWinter() {
      var isSummer = checkedVal('el-season', 'other') === 'summer';
      if (isSummer && winterEl) winterEl.checked = false;
      if (winterWrap) winterWrap.hidden = isSummer;
    }

    function render() {
      syncWinter();
      var inp = readInput();
      var raw = inp.usage;
      if (!(raw > 0) || raw > 5000) {
        errorEl.textContent = '월 사용량을 0.1~5,000kWh 사이 숫자로 입력하세요.';
        errorEl.hidden = false;
        return false;
      }
      errorEl.hidden = true;
      var r = calcBill(inp);
      if (!r) return false;

      $('el-result-total').textContent = won(r.total);
      $('el-result-sub').textContent = numText(r.usage) + 'kWh · ' + r.seasonLabel + ' · ' + r.voltageLabel +
        ' · ' + r.tierLabel + ' · 1kWh당 평균 ' + r.avgRate.toFixed(1) + '원';
      $('el-fact-elec').textContent = won(r.electricityTotal);
      $('el-fact-tier').textContent = r.tierLabel + ' (' + r.tierRange + ')';

      if (r.nextTier) {
        $('el-fact-next').textContent = numText(r.nextTier.remain) + ' kWh';
        $('el-fact-next-sub').textContent = (r.nextTier.boundary + 1) + 'kWh부터 ' + r.nextTier.toLabel +
          ' · 경계 넘으면 +' + won(r.nextTier.jump.diff);
      } else {
        $('el-fact-next').textContent = '최고 구간';
        $('el-fact-next-sub').textContent = '3단계(' + (r.season === 'summer' ? '450' : '400') + 'kWh 초과)가 마지막 누진 구간';
      }

      if (r.superUser.applies) {
        if (r.superUser.used > 0) {
          $('el-fact-super').textContent = '슈퍼유저 ' + numText(r.superUser.used) + ' kWh';
          $('el-fact-super-sub').textContent = '초과분 × ' + r.superUser.rate.toFixed(1) + '원/kWh = ' + won(r.superUser.charge);
        } else {
          $('el-fact-super').textContent = numText(r.superUser.remaining) + ' kWh';
          $('el-fact-super-sub').textContent = '1,000kWh 초과분은 ' + r.superUser.rate.toFixed(1) + '원/kWh (슈퍼유저)';
        }
      } else {
        $('el-fact-super').textContent = '해당 없음';
        $('el-fact-super-sub').textContent = '슈퍼유저 요금은 하계(7~8월)·동계(12~2월)만 적용';
      }

      var jumpText;
      if (r.nextTier) {
        jumpText = r.nextTier.boundary + 'kWh ' + won(r.nextTier.jump.before) + ' → ' + (r.nextTier.boundary + 1) +
          'kWh ' + won(r.nextTier.jump.after) + ' (+' + won(r.nextTier.jump.diff) + ' · 부가세·기금 포함, 할인 전)';
      } else if (r.superUser.applies) {
        if (r.superUser.used > 0) {
          jumpText = '이미 1,000kWh를 넘어 초과분 ' + numText(r.superUser.used) + 'kWh에 슈퍼유저 ' +
            r.superUser.rate.toFixed(1) + '원/kWh가 적용됐습니다.';
        } else {
          jumpText = '1,000kWh ' + won(r.superJump.before) + ' → 1,001kWh ' + won(r.superJump.after) +
            ' (+' + won(r.superJump.diff) + ' · 슈퍼유저 ' + r.superUser.rate.toFixed(1) + '원/kWh)';
        }
      } else {
        jumpText = '3단계가 마지막 누진 구간입니다. 슈퍼유저 요금은 하계(7~8월)·동계(12~2월) 1,000kWh 초과분에만 붙습니다.';
      }
      $('el-jump').textContent = '구간 경계 미리보기: ' + jumpText;

      var tierParts = [];
      for (var i = 0; i < r.tiers.length; i++) {
        var t = r.tiers[i];
        if (t.used > 0) tierParts.push(t.tier + '단계 ' + numText(t.used) + 'kWh×' + t.rate.toFixed(1) + '원');
      }
      if (r.superUsed > 0) tierParts.push('슈퍼유저 ' + numText(r.superUsed) + 'kWh×' + r.superUser.rate.toFixed(1) + '원');

      $('el-breakdown').innerHTML =
        row('기본요금', won(r.basicFee), numText(r.usage) + 'kWh → ' + r.tierLabel + '(' + r.tierRange + ') 기본요금') +
        row('전력량요금', won(r.energyCharge), tierParts.join(' + ') || '0kWh') +
        row('기후환경요금', won(r.climateFee), numText(r.usage) + 'kWh × 9.0원') +
        row('연료비조정요금', won(r.fuelFee), numText(r.usage) + 'kWh × 5.0원 (2026년 4분기·2027년 1분기 동일)');

      var discText = r.discountAmount > 0 ? '−' + fmt(r.discountAmount) + '원' : '0원';
      var discBasis = r.discountDetail + (r.discountNotes.length ? ' ' + r.discountNotes.join(' ') : '');
      $('el-breakdown-foot').innerHTML =
        row('전기요금계', won(r.electricityTotal), '기본 + 전력량 + 기후환경 + 연료비조정') +
        row('복지·대가족 할인', discText, discBasis) +
        row('부가가치세', won(r.vat), '과세표준 ' + fmt(r.taxableBase) + '원 × 10% (원 미만 반올림)') +
        row('전력산업기반기금', won(r.fund), '과세표준 ' + fmt(r.taxableBase) + '원 × 2.7% (10원 미만 절사)') +
        row('월 예상 전기요금', won(r.total), '과세표준 + 부가세 + 기금, 10원 미만 절사');

      $('el-result-note').textContent = numText(r.usage) + 'kWh · ' + r.seasonLabel + ' · ' + r.voltageLabel + ' 기준: 전기요금계 ' +
        fmt(r.electricityTotal) + '원' + (r.discountAmount > 0 ? ' − 할인 ' + fmt(r.discountAmount) + '원' : '') +
        ' + 부가세 ' + fmt(r.vat) + '원 + 전력기금 ' + fmt(r.fund) + '원 = ' + fmt(r.total) + '원.';
      return true;
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); if (render()) trackUse(); });
    form.addEventListener('input', function () { if (render()) trackUse(); });
    form.addEventListener('change', function () { if (render()) trackUse(); });

    var chips = document.getElementById('el-chips-usage');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button[data-value]') : null;
        if (!btn) return;
        usageEl.value = btn.getAttribute('data-value');
        if (render()) trackUse();
      });
    }

    var resetEl = $('el-reset');
    if (resetEl) {
      resetEl.addEventListener('click', function () {
        form.reset();
        usageEl.value = '350';
        render();
        trackReset();
      });
    }

    render();
  }

  var api = {
    RATES: RATES,
    calcBill: calcBill,
    core: core,
    computeDiscount: computeDiscount,
    finalNoDiscount: finalNoDiscount,
    boundaryJump: boundaryJump,
    formatNumber: fmt,
    toNumber: toNumber
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ElectricityCalc2026 = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDom);
    } else {
      initDom();
    }
  }
})(typeof window !== 'undefined' ? window : this);
