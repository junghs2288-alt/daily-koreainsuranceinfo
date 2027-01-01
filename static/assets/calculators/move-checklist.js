/* 데일리 라이프 — 이사·전입신고 D-day 체크리스트 (2027)
   - 이사일을 기준으로 전입신고(14일 이내)·확정일자·자동차 이전등록(15일)·주소 변경등록(30일) 등
     법정 기한과 권장 일정을 D-day 로 계산해 체크리스트로 보여 줍니다.
   - 근거: 주민등록법 제16조·제40조, 주택임대차보호법 제3조·제3조의2,
     자동차등록령 제22조·제26조, 자동차관리법 제12조.
   - 체크 상태는 브라우저 localStorage 에만 저장하며 서버로 보내지 않습니다.
   순수 계산 함수는 window.MoveChecklist 로 노출해 단위 테스트에서 그대로 씁니다. */
(function (root) {
  'use strict';

  var DAY_MS = 86400000;
  var STORAGE_KEY = 'daily_move_checklist_v1';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var CONTRACTS = {
    jeonse: { label: '전세' },
    monthly: { label: '월세' },
    buy: { label: '매매·자가' },
    other: { label: '기타' }
  };
  var CARS = {
    none: { label: '없음' },
    address: { label: '있음 · 주소만 변경' },
    purchase: { label: '있음 · 매매로 소유권 이전' }
  };

  var PHASES = [
    { id: 'before', label: '이사 전', sub: '예약과 정산 준비' },
    { id: 'day', label: '이사 당일', sub: '전입신고·확정일자·사진' },
    { id: 'after', label: '이사 후', sub: '주소 변경과 법정 기한' }
  ];

  /* offset: 이사일(D-0) 기준 일수. +면 이사 후, -면 이사 전. */
  var TASKS = [
    { id: 'lease_check', phase: 'before', offset: -14, title: '임대차 계약서·등기부등본 확인',
      detail: '계약 전 등기부등본으로 소유자와 근저당을 확인하고, 전세라면 보증보험 가입 가능 여부(집값 대비 보증금)도 확인하세요.', cond: 'lease' },
    { id: 'internet', phase: 'before', offset: -7, title: '인터넷·IPTV 이전 설치 예약',
      detail: '통신사 고객센터나 앱에서 이사일 기준 일주일 전쯤 이전 설치를 예약하면 공백 없이 쓸 수 있습니다.', cond: 'all' },
    { id: 'gas', phase: 'before', offset: -7, title: '도시가스 전출·전입 예약',
      detail: '지역 도시가스사에 전출일 정산과 새 집 검침 방문을 미리 예약하세요. 지역에 따라 2~3일 전 예약이 필요합니다.', cond: 'all' },
    { id: 'waste', phase: 'before', offset: -5, title: '대형폐기물 배출 신청',
      detail: '버릴 가전·가구가 있으면 지자체 대형폐기물 배출 신청과 스티커 구매를 미리 해 두세요.', cond: 'all' },
    { id: 'building', phase: 'before', offset: -3, title: '관리사무소 이사 예약',
      detail: '엘리베이터 사용 시간과 사다리차 주차 공간을 미리 협의하고, 관리비 정산 방법을 확인하세요.', cond: 'all' },
    { id: 'mail', phase: 'before', offset: -3, title: '우체국 우편물 주소이전 신청',
      detail: '구 주소로 오는 우편물을 새 주소로 전송해 주는 서비스입니다. 우체국 홈페이지나 창구에서 신청하며 1~3개월 전송됩니다.', cond: 'all' },
    { id: 'utility', phase: 'before', offset: -1, title: '전기·수도 정산 연락',
      detail: '이사 당일 계량기 지수를 사진으로 남기고 한국전력(123)·수도사업소·관리사무소에 통보해 당일까지 사용량을 정산하세요.', cond: 'all' },
    { id: 'report', phase: 'day', offset: 14, recOffset: 0, title: '전입신고 (주민센터·정부24)',
      detail: '이사 당일에 하는 것이 가장 좋습니다. 법정 기한은 이사한 날부터 14일 이내(주민등록법 제16조 제1항)이고, 기한을 넘기면 5만 원 이하 과태료(제40조)가 붙을 수 있습니다.', cond: 'all' },
    { id: 'fixdate', phase: 'day', offset: 0, title: '확정일자 받기',
      detail: '전입신고와 같은 날 주민센터를 방문하거나 인터넷등기소에서 신청하세요(방문 600원·온라인 500원). 확정일자를 받아야 보증금 우선변제권이 생깁니다.', cond: 'lease' },
    { id: 'photo', phase: 'day', offset: 0, title: '입주 집 상태 사진·영상 촬영',
      detail: '벽·바닥·창호·수도꼭지 상태와 전기·가스·수도 계량기 지수를 날짜가 보이게 남겨 두면 퇴거 때 하자 분쟁을 줄일 수 있습니다.', cond: 'all' },
    { id: 'force', phase: 'after', offset: 1, title: '대항력 발생 시점 확인',
      detail: '집을 인도받고 전입신고를 마치면 그 다음 날 0시부터 임차권으로 제3자에게 대항할 수 있습니다(주택임대차보호법 제3조 제1항).', cond: 'lease' },
    { id: 'finance', phase: 'after', offset: 3, title: '금융·카드·보험 주소 일괄변경',
      detail: '금융결제원 주소변경 서비스나 각 은행·카드·보험사 앱에서 주소를 바꾸세요. 급여·연금·보험 우편물 누락을 막을 수 있습니다.', cond: 'all' },
    { id: 'guarantee', phase: 'after', offset: 3, title: '전세보증금 반환보증 가입 확인',
      detail: 'HUG·HF·SGI 반환보증은 보증금과 집값 비율 등 요건을 충족해야 가입됩니다. 확정일자와 함께 미리 확인하세요.', cond: 'jeonse' },
    { id: 'school', phase: 'after', offset: 3, title: '자녀 전학 신청',
      detail: '전입신고를 마친 뒤 새 거주지 학교·교육지원청에 전학 절차를 문의하세요. 취학 아동은 주소 이전 자료가 필요합니다.', cond: 'school' },
    { id: 'car_own', phase: 'after', offset: 15, title: '자동차 이전등록 (매매)',
      detail: '매매로 차를 넘겨받았다면 매수한 날부터 15일 이내에 이전등록을 신청해야 합니다(자동차등록령 제26조). 주소 변경 사유가 함께 있으면 이전등록만 신청하면 됩니다.', cond: 'car_purchase' },
    { id: 'car_addr', phase: 'after', offset: 30, title: '자동차 주소 변경등록',
      detail: '자동차를 그대로 두고 이사만 했다면 주소·사용본거지 변경 사유가 생긴 날부터 30일 이내에 변경등록을 신청하세요(자동차등록령 제22조).', cond: 'car_any' }
  ];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  function toUTC(s) {
    var p = parseISO(s);
    return p ? Date.UTC(p.y, p.m - 1, p.d) : null;
  }

  function todayISO(date) {
    var d = date || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addDays(iso, offset) {
    var t = toUTC(iso);
    if (t === null) return null;
    var d = new Date(t + offset * DAY_MS);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function daysBetween(fromISO, toISOStr) {
    var a = toUTC(fromISO), b = toUTC(toISOStr);
    if (a === null || b === null) return null;
    return Math.round((b - a) / DAY_MS);
  }

  function weekdayOf(iso) {
    var t = toUTC(iso);
    return t === null ? null : new Date(t).getUTCDay();
  }

  /* 2027-01-15 -> "2027.01.15 (금)" */
  function formatDateKo(iso) {
    var p = parseISO(iso);
    if (!p) return '';
    return p.y + '.' + pad2(p.m) + '.' + pad2(p.d) + ' (' + WEEKDAYS[weekdayOf(iso)] + ')';
  }

  function ddayLabel(diff) {
    if (diff === null || diff === undefined || !isFinite(diff)) return '—';
    if (diff === 0) return 'D-DAY';
    return diff > 0 ? 'D-' + diff : 'D+' + (-diff);
  }

  function taskApplies(cond, contract, car, school) {
    if (cond === 'all') return true;
    if (cond === 'lease') return contract === 'jeonse' || contract === 'monthly';
    if (cond === 'jeonse') return contract === 'jeonse';
    if (cond === 'school') return !!school;
    if (cond === 'car_purchase') return car === 'purchase';
    if (cond === 'car_any') return car === 'address';
    return false;
  }

  /* 핵심 계산 */
  function calcChecklist(input) {
    input = input || {};
    var today = parseISO(input.todayISO) ? input.todayISO : todayISO();
    var moveDate = parseISO(input.moveDate) ? input.moveDate : '';
    var contract = CONTRACTS[input.contract] ? input.contract : 'jeonse';
    var car = CARS[input.car] ? input.car : 'none';
    var school = !!input.school;
    var done = input.done || {};

    var dday = moveDate ? daysBetween(today, moveDate) : null;
    var tasks = [];
    TASKS.forEach(function (t) {
      if (!taskApplies(t.cond, contract, car, school)) return;
      var dueISO = moveDate ? addDays(moveDate, t.offset) : null;
      var recISO = moveDate ? addDays(moveDate, (typeof t.recOffset === 'number' ? t.recOffset : t.offset)) : null;
      var diff = dueISO ? daysBetween(today, dueISO) : null;
      var isDone = !!done[t.id];
      var status;
      if (!moveDate) status = 'undated';
      else if (isDone) status = 'done';
      else if (diff < 0) status = 'overdue';
      else if (diff === 0) status = 'today';
      else status = 'upcoming';
      tasks.push({
        id: t.id, phase: t.phase, offset: t.offset, title: t.title, detail: t.detail,
        dueISO: dueISO, dueLabel: dueISO ? formatDateKo(dueISO) : '',
        recISO: recISO, recDiff: recISO ? daysBetween(today, recISO) : null,
        diff: diff, status: status, done: isDone
      });
    });

    tasks.sort(function (a, b) { return a.offset - b.offset; });

    var total = tasks.length;
    var doneCount = tasks.filter(function (t) { return t.done; }).length;
    var overdue = tasks.filter(function (t) { return t.status === 'overdue'; });
    var pending = tasks.filter(function (t) { return !t.done && t.status !== 'undated'; });
    var nextTask = null;
    for (var i = 0; i < pending.length; i++) {
      if (pending[i].diff >= 0) { nextTask = pending[i]; break; }
    }
    if (!nextTask) nextTask = overdue[0] || pending[0] || null;

    return {
      valid: !!moveDate,
      moveDate: moveDate, todayISO: today, dday: dday, ddayText: ddayLabel(dday),
      contract: contract, contractLabel: CONTRACTS[contract].label,
      car: car, carLabel: CARS[car].label, school: school,
      tasks: tasks, total: total, doneCount: doneCount,
      remaining: total - doneCount, overdueCount: overdue.length,
      progressPct: total ? Math.round((doneCount / total) * 100) : 0,
      nextTask: nextTask
    };
  }

  /* ---------------- DOM ---------------- */
  function loadDone() {
    try {
      var raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return {};
      var obj = JSON.parse(raw);
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { return {}; }
  }

  function saveDone(done) {
    try { if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, JSON.stringify(done)); } catch (e) { /* ignore */ }
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function initDom() {
    var form = document.getElementById('mv-form');
    if (!form) return;
    var dateEl = document.getElementById('mv-date');
    var contractEl = document.getElementById('mv-contract');
    var carEl = document.getElementById('mv-car');
    var schoolEl = document.getElementById('mv-school');
    var listEl = document.getElementById('mv-list');
    var statusEl = document.getElementById('mv-error');

    var outBig = document.getElementById('mv-big');
    var outSub = document.getElementById('mv-sub');
    var outProgress = document.getElementById('mv-progress');
    var outProgressBar = document.getElementById('mv-progress-bar');
    var outOverdue = document.getElementById('mv-overdue');
    var outNext = document.getElementById('mv-next');
    var outNextSub = document.getElementById('mv-next-sub');
    var outNote = document.getElementById('mv-note');

    var useTracked = false;
    var lastResetAt = 0;
    function trackCalc(eventName) {
      try {
        if (typeof gtag === 'function') {
          gtag('event', eventName, { calculator_name: 'move-checklist', site_sub: 'daily' });
        }
      } catch (e) { /* analytics must never break the calculator */ }
    }
    function trackUse() { if (useTracked) return; useTracked = true; trackCalc('calculator_use'); }
    function trackReset() {
      var now = Date.now();
      if (now - lastResetAt < 1000) return;
      lastResetAt = now;
      trackCalc('calculator_reset');
    }

    /* 주소 파라미터: ?date=2027-01-15&contract=jeonse&car=address&school=1 */
    var hasDateParam = false;
    try {
      var params = new URLSearchParams(root.location ? root.location.search : '');
      if (parseISO(params.get('date')) && dateEl) { dateEl.value = params.get('date'); hasDateParam = true; }
      if (params.get('contract') && CONTRACTS[params.get('contract')] && contractEl) contractEl.value = params.get('contract');
      if (params.get('car') && CARS[params.get('car')] && carEl) carEl.value = params.get('car');
      if (schoolEl && (params.get('school') === '1' || params.get('school') === 'true')) schoolEl.value = 'yes';
    } catch (e) { /* ignore */ }

    if (dateEl && !hasDateParam) dateEl.value = addDays(todayISO(), 14);

    var done = loadDone();

    function currentOptions() {
      return {
        moveDate: dateEl ? dateEl.value : '',
        todayISO: todayISO(),
        contract: contractEl ? contractEl.value : 'jeonse',
        car: carEl ? carEl.value : 'none',
        school: schoolEl ? schoolEl.value === 'yes' : false,
        done: done
      };
    }

    function render() {
      var r = calcChecklist(currentOptions());
      if (statusEl) statusEl.hidden = true;

      if (outBig) outBig.textContent = r.valid ? r.ddayText : '날짜 입력';
      if (outSub) {
        outSub.textContent = r.valid
          ? r.moveDate.replace(/-/g, '.') + ' (' + WEEKDAYS[weekdayOf(r.moveDate)] + ') 이사 · ' + r.contractLabel + ' · 자동차 ' + r.carLabel
          : '이사 날짜를 넣으면 기한까지 남은 날을 계산합니다.';
      }
      if (outProgress) outProgress.textContent = r.doneCount + ' / ' + r.total + ' (' + r.progressPct + '%)';
      if (outProgressBar) {
        outProgressBar.style.width = r.progressPct + '%';
        outProgressBar.parentElement.setAttribute('aria-valuenow', String(r.progressPct));
      }
      if (outOverdue) outOverdue.textContent = r.overdueCount + '건';
      if (outNext) outNext.textContent = r.nextTask ? r.nextTask.title : (r.total && r.remaining === 0 ? '모두 완료' : '—');
      if (outNextSub) {
        outNextSub.textContent = r.nextTask
          ? (r.nextTask.status === 'overdue' ? '기한 지남 (' + r.nextTask.dueLabel + ')' :
             (r.nextTask.diff === 0 ? '오늘 기한' : 'D-' + r.nextTask.diff + ' · ' + r.nextTask.dueLabel))
          : '남은 할 일이 없습니다.';
      }
      if (outNote) {
        outNote.textContent = r.valid
          ? '오늘 ' + r.todayISO.replace(/-/g, '.') + ' 기준 · 법정 기한은 주민등록법·자동차등록령 기준이며, 지자체·계약 조건에 따라 달라질 수 있습니다.'
          : '이사 날짜를 입력하면 전입신고 14일 기한처럼 날짜가 정해진 할 일의 D-day 와 기한 경과 여부를 표시합니다.';
      }

      if (!listEl) return;
      var html = '';
      PHASES.forEach(function (ph) {
        var items = r.tasks.filter(function (t) { return t.phase === ph.id; });
        if (!items.length) return;
        html += '<div class="mv-phase"><h3>' + escHtml(ph.label) + ' <span class="mv-phase-sub">' + escHtml(ph.sub) + '</span></h3><div class="mv-items">';
        items.forEach(function (t) {
          var badge;
          if (t.status === 'done') badge = '<span class="mv-badge mv-badge-done">완료</span>';
          else if (t.status === 'overdue') badge = '<span class="mv-badge mv-badge-over">' + t.diff + '일 지남</span>';
          else if (t.status === 'today') badge = '<span class="mv-badge mv-badge-today">오늘 기한</span>';
          else if (t.status === 'upcoming') badge = '<span class="mv-badge">' + ddayLabel(t.diff) + ' · ' + escHtml(t.dueLabel) + '</span>';
          else badge = '<span class="mv-badge">' + escHtml(t.dueLabel) + '</span>';
          html += '<label class="mv-item' + (t.done ? ' is-done' : '') + (t.status === 'overdue' ? ' is-overdue' : '') + '" data-id="' + escHtml(t.id) + '">' +
            '<input type="checkbox" data-mv-id="' + escHtml(t.id) + '"' + (t.done ? ' checked' : '') + '>' +
            '<span class="mv-body"><span class="mv-title-row"><strong>' + escHtml(t.title) + '</strong>' + badge + '</span>' +
            '<span class="mv-detail">' + escHtml(t.detail) + '</span>' +
            (t.recISO && t.recISO !== t.dueISO ? '<span class="mv-rec">권장일: ' + escHtml(formatDateKo(t.recISO)) + '</span>' : '') +
            '</span></label>';
        });
        html += '</div></div>';
      });
      listEl.innerHTML = html;
      return r;
    }

    if (listEl) {
      listEl.addEventListener('change', function (e) {
        var cb = e.target;
        if (!cb || !cb.getAttribute || !cb.getAttribute('data-mv-id')) return;
        var id = cb.getAttribute('data-mv-id');
        if (cb.checked) done[id] = true; else delete done[id];
        saveDone(done);
        render();
        trackUse();
      });
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); if (render()) trackUse(); });
    form.addEventListener('change', function () { if (render()) trackUse(); });
    if (dateEl) dateEl.addEventListener('input', function () { render(); });

    var resetEl = document.getElementById('mv-reset');
    if (resetEl) {
      resetEl.addEventListener('click', function () {
        done = {};
        saveDone(done);
        if (contractEl) contractEl.value = 'jeonse';
        if (carEl) carEl.value = 'none';
        if (schoolEl) schoolEl.value = 'no';
        if (dateEl) dateEl.value = addDays(todayISO(), 14);
        render();
        trackReset();
      });
    }

    render();
  }

  var api = {
    TASKS: TASKS, CONTRACTS: CONTRACTS, CARS: CARS, PHASES: PHASES,
    calcChecklist: calcChecklist, addDays: addDays, daysBetween: daysBetween,
    formatDateKo: formatDateKo, ddayLabel: ddayLabel, todayISO: todayISO
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MoveChecklist = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initDom);
    else initDom();
  }
})(typeof window !== 'undefined' ? window : this);
