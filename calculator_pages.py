#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
데일리 라이프 — 무료 계산기 페이지(허브 · 가정용 전기요금·누진세 계산기) 생성 모듈.

build.py 에서 import 해 호출합니다. build.py 가 넘기는 head_block / page_shell /
in_article_ad / esc 함수를 그대로 써서 기존 헤더·푸터·AdSense 슬롯(6550255881)·
GA4·디자인을 유지합니다. 외부 스크립트·서버 호출 없이 100% 클라이언트 JS 로 계산합니다.

기준 (확인일 2026-12-27):
- 한국전력 주택용 전력(저압·고압) 기본요금·전력량요금: 2023-11-09 시행 요금표 그대로
- 기후환경요금 9.0원/kWh (2023-01-01~)
- 연료비조정요금 +5.0원/kWh (2026년 4분기, 2027년 1분기도 +5원 동결)
- 부가가치세 10% (원 미만 반올림), 전력산업기반기금 2.7% (2025-07-01 사용분부터, 10원 미만 절사)
- 슈퍼유저: 하계(7.1~8.31)·동계(12.1~2월 말) 1,000kWh 초과분 (저압 736.2원, 고압 601.3원/kWh)
- 복지할인: 정부24·한전 사이버지점 안내(2026-08-14 수정) 기준
"""

from __future__ import annotations

CALC_LASTMOD = "2026-12-27"

# ---------------------------------------------------------------------------
# FAQ (화면 표시 + FAQPage JSON-LD 공용)
# ---------------------------------------------------------------------------

ELECTRICITY_FAQ = [
    (
        "350kWh를 쓰면 2026년 전기요금이 얼마인가요?",
        "주택용 저압·기타 계절·할인 없음 기준으로 월 70,640원입니다. 기본요금 1,600원 + 전력량요금 56,190원"
        "(200kWh×120.0원 + 150kWh×214.6원) + 기후환경요금 3,150원 + 연료비조정요금 1,750원 = 전기요금계 62,690원에 "
        "부가가치세 6,269원과 전력산업기반기금 1,690원을 더한 금액입니다. 같은 350kWh라도 7~8월 하계 구간이면 59,980원, "
        "주택용 고압이면 60,010원입니다.",
    ),
    (
        "전력산업기반기금은 3.7%인가요, 2.7%인가요?",
        "2025년 7월 1일 사용분부터 2.7%입니다. 전기사업법 시행령 제36조의 부담금 요율은 2024년 6월 개정으로 3.7%에서 "
        "2.7%로 낮아졌고, 2024년 7월~2025년 6월 사용분에만 3.2%가 한시 적용됐습니다. 예전 자료의 3.7%로 계산하면 "
        "전기요금이 실제보다 조금 높게 나옵니다. 부가가치세 10%와 함께 전기요금계에서 계산하며, 기금은 10원 미만을 버립니다.",
    ),
    (
        "400kWh와 401kWh는 전기요금이 얼마나 차이 나나요?",
        "주택용 저압·기타 계절 기준으로 400kWh는 83,530원, 401kWh는 90,310원으로 1kWh 차이에 6,780원이 늘어납니다. "
        "400kWh까지는 2단계 기본요금 1,600원이지만 401kWh부터는 3단계 기본요금 7,300원이 붙고(차이 5,700원), "
        "마지막 1kWh에 307.3원의 3단계 단가와 기후환경·연료비조정요금, 부가세·기금이 더해지기 때문입니다.",
    ),
    (
        "여름철(7~8월)에는 누진 구간이 어떻게 달라지나요?",
        "7월 1일~8월 31일 사용분은 1단계 300kWh 이하, 2단계 301~450kWh, 3단계 450kWh 초과로 구간이 넓어집니다. "
        "단가는 그대로이고 경계만 넓어집니다. 같은 350kWh를 써도 기타 계절 70,640원에서 하계 59,980원으로 줄어듭니다. "
        "겨울(12~2월)은 구간이 넓어지지 않고 기타 계절과 같은 200·400kWh 경계를 씁니다.",
    ),
    (
        "아파트는 주택용 저압인가요, 고압인가요?",
        "아파트 단지의 계약 방식에 따라 다릅니다. 단지 전체를 고압으로 한꺼번에 계약한 단일계약 아파트는 세대분에 주택용 고압 "
        "요금을 쓰고, 종합계약·세대별계약 아파트는 세대분에 주택용 저압 요금을 씁니다. 단독주택·다세대·빌라는 대부분 저압입니다. "
        "관리사무소나 한전 고객센터(123)에서 확인하세요. 고압은 단가가 낮은 대신 엘리베이터·복도 같은 공용부 전기료가 관리비에 따로 붙습니다.",
    ),
    (
        "슈퍼유저 요금은 언제 붙나요?",
        "하계(7월 1일~8월 31일)와 동계(12월 1일~다음 해 2월 말일)에 한 달 사용량이 1,000kWh를 넘으면 넘은 부분에만 붙습니다. "
        "주택용 저압 736.2원/kWh, 주택용 고압 601.3원/kWh입니다. 봄·가을(3~6월, 9~11월)에는 1,000kWh를 넘어도 슈퍼유저 요금 "
        "없이 3단계 단가가 적용됩니다.",
    ),
    (
        "대가족·복지할인은 얼마나 되나요?",
        "대가족(5인 이상)·자녀 3명 이상·출산가구(생후 3년 미만 영아)는 주택용 전기요금의 30%를 월 16,000원 한도로 할인합니다. "
        "장애인(정도가 심한 경우)·1~3급 상이유공자·독립유공자·기초생활수급자(생계·의료급여)는 월 16,000원(여름철 6~8월 20,000원), "
        "주거·교육급여 수급자는 10,000원(여름 12,000원), 차상위계층은 8,000원(여름 10,000원)입니다. 한전ON·고객센터 123·"
        "행정복지센터에서 신청하면 신청한 달부터 적용됩니다.",
    ),
    (
        "연료비조정요금은 다음 분기에도 5원인가요?",
        "2026년 4분기(10~12월) 연료비조정단가는 kWh당 +5.0원이고, 한국전력이 2026년 12월 18일 발표한 2027년 1분기(1~3월) "
        "단가도 +5.0원으로 동결됐습니다. 연료비조정단가는 분기마다 다시 정해지므로(상한 ±5원) 이후 고지서에서는 달라질 수 있습니다. "
        "기본요금·전력량요금·기후환경요금은 2023년 이후 같은 값이 이어지고 있습니다.",
    ),
]


def _faq_jsonld(faqs: list[tuple[str, str]]) -> dict:
    return {
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": q,
                "acceptedAnswer": {"@type": "Answer", "text": a},
            }
            for q, a in faqs
        ],
    }


def _breadcrumb_ld(base: str, items: list[tuple[str, str]]) -> dict:
    return {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": name, "item": base + path}
            for i, (name, path) in enumerate(items)
        ],
    }


def _faq_html(faqs: list[tuple[str, str]]) -> str:
    out = []
    for q, a in faqs:
        out.append(f"<h3>{q}</h3>\n<p>{a}</p>")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# 허브: /calculators/
# ---------------------------------------------------------------------------

def _hub_main(in_article_ad_html: str) -> str:
    tiles = (
        '<div class="hub-grid hub-grid-single">'
        '<a class="calc-tile" href="/calculators/electricity/">'
        '<span class="calc-tile-icon" aria-hidden="true">⚡</span>'
        '<span class="calc-tile-kicker">CALCULATOR 01 · 2026</span>'
        '<strong class="calc-tile-title">가정용 전기요금·누진세 계산기</strong>'
        '<span class="calc-tile-desc">월 사용량(kWh)과 계절, 주택용 저압·고압, 대가족·복지할인 여부를 넣으면 '
        '한국전력 주택용 누진 3단계 요금으로 예상 전기요금과 다음 누진 구간까지 남은 kWh를 계산합니다. '
        '부가가치세 10%와 전력산업기반기금 2.7%까지 반영.</span>'
        '<span class="calc-tile-more">계산해 보기 <span aria-hidden="true">→</span></span>'
        '</a>'
        '</div>'
    )
    main = (
        '<section class="page-head wrap">\n'
        '  <nav class="breadcrumb" aria-label="위치"><a href="/">홈</a><span aria-hidden="true">›</span><span>계산기</span></nav>\n'
        '  <p class="eyebrow">FREE CALCULATORS</p>\n'
        '  <h1>무료 계산기</h1>\n'
        '  <p class="lede">생활비를 바로 계산해 보는 무료 도구입니다. 입력한 값은 서버로 보내지 않고 '
        '브라우저에서만 계산합니다.</p>\n'
        '</section>\n'
        '<section class="section wrap" aria-label="계산기 목록">\n'
        f'  {tiles}\n'
        '</section>\n'
        f'{in_article_ad_html}\n'
        '<section class="section wrap">\n'
        '  <div class="calc-guide prose">\n'
        '    <h2>계산기 기준을 먼저 확인하세요</h2>\n'
        '    <p>전기요금 계산기는 2026년 12월 27일 기준 한국전력 주택용 전력 요금표(기본요금·전력량요금, 2023년 11월 9일 시행분 유지)와 '
        '기후환경요금 9.0원/kWh, 연료비조정요금 +5.0원/kWh(2026년 4분기·2027년 1분기 동일), 부가가치세 10%, '
        '전력산업기반기금 2.7%를 씁니다. 계산 결과는 모의 계산 참고용이며 실제 한전 고지서와 차이가 날 수 있습니다.</p>\n'
        '    <p>계절은 하계(7~8월)와 기타 계절로 나뉘고, 하계에는 누진 구간이 300kWh·450kWh로 넓어집니다. '
        '하계·동계(12~2월)에 1,000kWh를 넘는 사용분에는 슈퍼유저 요금(저압 736.2원, 고압 601.3원/kWh)이 붙습니다.</p>\n'
        '    <h2>함께 보면 좋은 글</h2>\n'
        '    <ul>'
        '<li><a href="/posts/winter-heating-electricity-saving-checklist/">겨울철 난방비·전기요금 아끼는 실전 체크리스트 (2026년 4분기 요금 기준)</a></li>'
        '<li><a href="/posts/energy-voucher-application-and-usage-guide/">에너지바우처 신청 대상과 사용처 — 지원 금액 확인 및 실전 사용법</a></li>'
        '<li><a href="/posts/public-utility-bill-reduction-guide/">공공요금 감면 제도 신청 대상과 요금 할인받는 방법 총정리</a></li>'
        '<li><a href="/posts/2027-minimum-wage-take-home-pay/">2027년 최저임금 10,700원 확정 — 월 223만 6,300원, 실수령은?</a></li>'
        '<li><a href="/posts/2027-youth-benefits-bokjium24-checklist/">보조금24로 내 지원금 찾기 — 2027년 청년·직장인·1인가구 조회 순서</a></li>'
        '</ul>\n'
        '  </div>\n'
        '</section>'
    )
    return main


# ---------------------------------------------------------------------------
# ① 가정용 전기요금·누진세 계산기: /calculators/electricity/
# ---------------------------------------------------------------------------

def _electricity_main(site: dict, in_article_ad_html: str) -> str:
    # 서버가 미리 그려 두는 기본 예시 값: 350kWh · 기타 계절 · 주택용 저압 · 할인 없음
    example_rows = (
        '<tr><th scope="row">기본요금</th><td class="num">1,600원</td>'
        '<td class="basis">350kWh → 2단계(201~400kWh) 기본요금</td></tr>'
        '<tr><th scope="row">전력량요금</th><td class="num">56,190원</td>'
        '<td class="basis">1단계 200kWh×120.0원 + 2단계 150kWh×214.6원</td></tr>'
        '<tr><th scope="row">기후환경요금</th><td class="num">3,150원</td>'
        '<td class="basis">350kWh × 9.0원</td></tr>'
        '<tr><th scope="row">연료비조정요금</th><td class="num">1,750원</td>'
        '<td class="basis">350kWh × 5.0원 (2026년 4분기·2027년 1분기 동일)</td></tr>'
    )
    example_foot = (
        '<tr><th scope="row">전기요금계</th><td class="num">62,690원</td>'
        '<td class="basis">기본 + 전력량 + 기후환경 + 연료비조정</td></tr>'
        '<tr><th scope="row">복지·대가족 할인</th><td class="num">0원</td>'
        '<td class="basis">해당 없음</td></tr>'
        '<tr><th scope="row">부가가치세</th><td class="num">6,269원</td>'
        '<td class="basis">과세표준 62,690원 × 10% (원 미만 반올림)</td></tr>'
        '<tr><th scope="row">전력산업기반기금</th><td class="num">1,690원</td>'
        '<td class="basis">과세표준 62,690원 × 2.7% (10원 미만 절사)</td></tr>'
        '<tr><th scope="row">월 예상 전기요금</th><td class="num">70,640원</td>'
        '<td class="basis">과세표준 + 부가세 + 기금, 10원 미만 절사</td></tr>'
    )

    main = f'''<section class="page-head wrap">
  <nav class="breadcrumb" aria-label="위치"><a href="/">홈</a><span aria-hidden="true">›</span><a href="/calculators/">계산기</a><span aria-hidden="true">›</span><span>전기요금 계산기</span></nav>
  <p class="eyebrow">CALCULATOR · 2026</p>
  <h1>가정용 전기요금·누진세 계산기</h1>
  <p class="lede">월 사용량(kWh)과 계절, 가구 유형(주택용 저압·고압), 대가족·복지할인 여부를 넣으면 <strong>2026년 한국전력 주택용 누진 3단계 요금</strong>으로 이번 달 예상 전기요금과 <strong>다음 누진 구간까지 남은 kWh</strong>를 바로 계산합니다. 기본요금·전력량요금·기후환경요금·연료비조정요금에 부가가치세 10%와 전력산업기반기금 2.7%까지 반영합니다.</p>
  <p class="count">기준: 2026년 4분기 요금 · 연료비조정 +5.0원/kWh(2027년 1분기도 동일) · 기후환경요금 9.0원/kWh · 전력산업기반기금 2.7%</p>
</section>

<section class="section wrap calc-layout" aria-label="전기요금 계산">
  <div class="calc-card">
    <h2>사용량·조건 입력</h2>
    <p class="calc-card-sub">값을 바꾸면 오른쪽 결과가 바로 다시 계산됩니다.</p>
    <form class="calc-form" id="el-form" novalidate>
      <div class="field">
        <label class="calc-label" for="el-usage">월 사용량</label>
        <div class="input-wrap">
          <input id="el-usage" name="usage" type="text" inputmode="decimal" autocomplete="off" value="350" aria-describedby="el-usage-help">
          <span class="unit">kWh</span>
        </div>
        <div class="chips" id="el-chips-usage" aria-label="월 사용량 빠른 선택">
          <button type="button" class="chip" data-value="200">200kWh</button>
          <button type="button" class="chip" data-value="300">300kWh</button>
          <button type="button" class="chip" data-value="350">350kWh</button>
          <button type="button" class="chip" data-value="400">400kWh</button>
          <button type="button" class="chip" data-value="500">500kWh</button>
          <button type="button" class="chip" data-value="1000">1,000kWh</button>
        </div>
        <p class="field-help" id="el-usage-help">한전 고지서나 한전ON 앱의 '당월 사용량'을 넣으세요. 검침일 기준 한 달 사용량입니다.</p>
      </div>

      <fieldset class="seg-field">
        <legend class="calc-label">계절</legend>
        <div class="seg">
          <label class="seg-btn"><input type="radio" name="el-season" id="el-season-summer" value="summer"><span>하계 (7~8월)</span></label>
          <label class="seg-btn"><input type="radio" name="el-season" id="el-season-other" value="other" checked><span>기타 계절</span></label>
        </div>
        <label class="check-line" id="el-winter-wrap" hidden>
          <input type="checkbox" id="el-winter">
          <span><strong>동계(12~2월) 사용분</strong> <span class="check-sub">1,000kWh 초과분에 슈퍼유저 요금(저압 736.2원·고압 601.3원/kWh) 적용</span></span>
        </label>
        <p class="field-help" id="el-winter-help">하계는 7~8월 누진 구간(300·450kWh), 기타 계절은 200·400kWh 구간입니다. 겨울(12~2월)은 구간이 넓어지지 않고 1,000kWh 초과분에만 슈퍼유저 요금이 붙습니다.</p>
      </fieldset>

      <fieldset class="seg-field">
        <legend class="calc-label">가구 유형 (계약종별)</legend>
        <div class="seg">
          <label class="seg-btn"><input type="radio" name="el-voltage" id="el-voltage-low" value="low" checked><span>주택용 저압</span></label>
          <label class="seg-btn"><input type="radio" name="el-voltage" id="el-voltage-high" value="high"><span>주택용 고압</span></label>
        </div>
        <p class="field-help">단독주택·다세대·빌라와 종합계약 아파트는 저압, 단일계약 아파트는 고압입니다. 고압은 단가가 더 낮습니다.</p>
      </fieldset>

      <div class="field">
        <label class="check-line">
          <input type="checkbox" id="el-largefamily">
          <span><strong>대가족·다자녀·출산 가구 할인</strong> <span class="check-sub">주택용 30% · 월 16,000원 한도 (5인 이상·자녀 3명 이상·생후 3년 미만 영아)</span></span>
        </label>
      </div>

      <div class="field">
        <label class="calc-label" for="el-welfare">복지할인 <span class="opt">해당하면 선택</span></label>
        <div class="input-wrap">
          <select id="el-welfare" name="welfare">
            <option value="none" selected>해당 없음</option>
            <option value="disabled_veteran">장애인(중증)·유공자·독립유공자 — 월 16,000원 (여름 20,000원)</option>
            <option value="basic_medical">기초생활수급자(생계·의료급여) — 월 16,000원 (여름 20,000원)</option>
            <option value="basic_housing">기초생활수급자(주거·교육급여) — 월 10,000원 (여름 12,000원)</option>
            <option value="near_poor">차상위계층 — 월 8,000원 (여름 10,000원)</option>
            <option value="lifesupport">생명유지장치 사용 가구 — 30% (한도 없음)</option>
          </select>
        </div>
        <p class="field-help">복지·대가족 할인은 부가세·기금을 붙이기 전 전기요금계에서 뺍니다. 정액형은 한도까지, 30%형은 전기요금계의 30%(월 16,000원 한도)를 깎습니다. 수급자·차상위 할인은 30% 할인과 중복 적용되고, 장애인·유공자 할인은 더 큰 할인 하나만 적용됩니다. 여름철 할인 한도(20,000·12,000·10,000원)는 6~8월 사용분 기준이라 하계(7~8월)를 고르면 함께 적용됩니다.</p>
      </div>

      <div class="calc-actions">
        <button class="btn" type="submit">계산하기</button>
        <button class="btn btn-line" type="button" id="el-reset">초기화</button>
      </div>
      <p class="calc-error" id="el-error" role="alert" hidden>월 사용량을 0.1~5,000kWh 사이 숫자로 입력하세요.</p>
    </form>
  </div>

  <div class="calc-card result-card" aria-live="polite" aria-atomic="false">
    <p class="calc-kicker">월 예상 전기요금 (부가세·기금 포함)</p>
    <p class="calc-big" id="el-result-total">70,640원</p>
    <p class="calc-sub" id="el-result-sub">350kWh · 기타 계절 · 주택용 저압 · 2단계 · 1kWh당 평균 201.8원</p>
    <div class="calc-facts">
      <div><span>전기요금계 (세금 전)</span><strong id="el-fact-elec">62,690원</strong><small id="el-fact-tier">2단계 (201~400kWh)</small></div>
      <div><span>다음 누진 구간까지</span><strong id="el-fact-next">50 kWh</strong><small id="el-fact-next-sub">401kWh부터 3단계 · 경계 넘으면 +6,780원</small></div>
      <div><span>1,000kWh 슈퍼유저까지</span><strong id="el-fact-super">해당 없음</strong><small id="el-fact-super-sub">슈퍼유저 요금은 하계(7~8월)·동계(12~2월)만 적용</small></div>
    </div>
    <p class="calc-note" id="el-jump">구간 경계 미리보기: 400kWh 83,530원 → 401kWh 90,310원 (+6,780원 · 부가세·기금 포함, 할인 전)</p>
    <div class="table-wrap calc-table-wrap">
      <table class="calc-table">
        <caption class="sr-only">전기요금 항목별 금액과 산정 기준</caption>
        <thead>
          <tr><th scope="col">항목</th><th scope="col" class="num">금액</th><th scope="col">산정 기준</th></tr>
        </thead>
        <tbody id="el-breakdown">{example_rows}</tbody>
        <tfoot id="el-breakdown-foot">{example_foot}</tfoot>
      </table>
    </div>
    <p class="calc-note" id="el-result-note">350kWh · 기타 계절 · 주택용 저압 기준: 전기요금계 62,690원 + 부가세 6,269원 + 전력기금 1,690원 = 70,640원.</p>
    <p class="calc-disclaimer">※ 모의 계산 참고용 · 실제 한전 고지서와 차이 가능. 검침일·계절 경계 일수계산, 아파트 공용부 전기료, TV수신료(별도), 자동이체 감면, 미납액 등에 따라 금액이 달라집니다.</p>
    <noscript><p class="calc-disclaimer">자바스크립트가 꺼져 있으면 위 값은 350kWh·기타 계절·주택용 저압·할인 없음 예시입니다.</p></noscript>
  </div>
</section>

{in_article_ad_html}

<section class="section wrap">
  <div class="calc-guide">
    <h2>2026년 주택용 전기요금표 (저압·고압)</h2>
    <p>2026년 12월 기준 주택용 전기요금의 기본요금과 전력량요금은 2023년 5월 16일 인상 이후 같은 값이 이어지고 있습니다. 2026년 4분기(10~12월) 전기요금은 동결됐고, 한국전력이 2026년 12월 18일 발표한 2027년 1분기(1~3월) 연료비조정단가도 kWh당 +5.0원으로 유지됩니다. 기본요금과 전력량요금, 기후환경요금도 별도 인상 발표가 없었습니다.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>구간</th><th>기타 계절<br>(1~6월·9~12월)</th><th>하계<br>(7~8월)</th><th>저압 기본요금</th><th>저압 전력량요금</th><th>고압 기본요금</th><th>고압 전력량요금</th></tr></thead>
        <tbody>
          <tr><td>1단계</td><td>200kWh 이하</td><td>300kWh 이하</td><td>910원</td><td>120.0원/kWh</td><td>730원</td><td>105.0원/kWh</td></tr>
          <tr><td>2단계</td><td>201~400kWh</td><td>301~450kWh</td><td>1,600원</td><td>214.6원/kWh</td><td>1,260원</td><td>174.0원/kWh</td></tr>
          <tr><td>3단계</td><td>400kWh 초과</td><td>450kWh 초과</td><td>7,300원</td><td>307.3원/kWh</td><td>6,060원</td><td>242.3원/kWh</td></tr>
          <tr><td>슈퍼유저</td><td colspan="2">하계(7~8월)·동계(12~2월) 1,000kWh 초과분</td><td>3단계와 동일</td><td>736.2원/kWh</td><td>3단계와 동일</td><td>601.3원/kWh</td></tr>
        </tbody>
      </table>
    </div>
    <p>기본요금은 그달 전체 사용량이 속한 <strong>한 단계의 금액 하나</strong>만 붙고, 전력량요금은 사용량을 구간별로 나눠 각 단계 단가를 곱해 더합니다. 여기에 모든 사용량에 붙는 <strong>기후환경요금 9.0원/kWh</strong>와 <strong>연료비조정요금 +5.0원/kWh</strong>(2026년 4분기·2027년 1분기)를 더한 금액이 전기요금계입니다. 전기요금계에 <strong>부가가치세 10%</strong>(원 미만 반올림)와 <strong>전력산업기반기금 2.7%</strong>(10원 미만 절사)를 붙이고, 마지막 청구금액에서 다시 10원 미만을 버립니다.</p>

    <h2>전기요금 계산 순서 — 청구서 순서 그대로</h2>
    <ol>
      <li><strong>기본요금</strong> = 전체 사용량이 속한 단계의 금액 (예: 350kWh 저압 → 2단계 1,600원)</li>
      <li><strong>전력량요금</strong> = 구간별 사용량 × 단가의 합계, 원 미만 절사 (예: 200kWh×120.0원 + 150kWh×214.6원 = 56,190원)</li>
      <li><strong>기후환경요금</strong> = 사용량 × 9.0원 (예: 350kWh × 9.0원 = 3,150원)</li>
      <li><strong>연료비조정요금</strong> = 사용량 × 5.0원 (예: 350kWh × 5.0원 = 1,750원, 2026년 4분기)</li>
      <li><strong>전기요금계</strong> = 기본요금 + 전력량요금 + 기후환경요금 + 연료비조정요금 (예: 62,690원)</li>
      <li><strong>할인</strong> = 복지·대가족 할인을 전기요금계에서 차감 (예: 해당 없음 0원)</li>
      <li><strong>부가가치세</strong> = (할인 후 전기요금계) × 10%, 원 미만 반올림 / <strong>전력산업기반기금</strong> = (할인 후 전기요금계) × 2.7%, 10원 미만 절사</li>
      <li><strong>월 예상 전기요금</strong> = 할인 후 전기요금계 + 부가가치세 + 전력산업기반기금 → 10원 미만 절사 (예: 62,690 + 6,269 + 1,690 = 70,649 → 70,640원)</li>
    </ol>

    <h2>누진 구간 경계에서 요금이 한 번에 뛰는 이유</h2>
    <p>400kWh와 401kWh는 1kWh 차이지만 요금은 83,530원에서 90,310원으로 <strong>6,780원</strong>이 늘어납니다. 기본요금이 2단계 1,600원에서 3단계 7,300원으로 5,700원 오르고, 마지막 1kWh에 3단계 단가 307.3원과 기후환경·연료비조정요금, 부가세·기금이 더해지기 때문입니다. 하계(7~8월)에도 450kWh 85,740원 → 451kWh 92,530원으로 1kWh 차이에 6,790원이 늘어납니다. 사용량을 줄일 때는 구간 경계 바로 아래(200·400kWh, 하계 300·450kWh)를 지키는 것이 가장 효과가 큽니다.</p>
    <p>1,000kWh를 넘으면 하계(7~8월)와 동계(12~2월)에 한해 초과분에 슈퍼유저 요금이 붙습니다. 주택용 저압 736.2원/kWh, 주택용 고압 601.3원/kWh로 3단계 단가의 2.4~2.5배입니다. 봄·가을(3~6월, 9~11월)에는 1,000kWh를 넘어도 슈퍼유저 요금 없이 3단계 단가가 적용됩니다.</p>

    <h2>사용량별 예상 전기요금 (2026년 4분기, 할인 없음)</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>월 사용량</th><th>저압·기타 계절</th><th>저압·하계(7~8월)</th><th>고압·기타 계절</th><th>고압·하계(7~8월)</th></tr></thead>
        <tbody>
          <tr><td>200kWh</td><td>31,220원</td><td>31,220원</td><td>27,640원</td><td>27,640원</td></tr>
          <tr><td>300kWh</td><td>57,760원</td><td>46,320원</td><td>49,420원</td><td>41,050원</td></tr>
          <tr><td>350kWh</td><td>70,640원</td><td>59,980원</td><td>60,010원</td><td>52,240원</td></tr>
          <tr><td>400kWh</td><td>83,530원</td><td>72,860원</td><td>70,610원</td><td>62,830원</td></tr>
          <tr><td>500kWh</td><td>126,160원</td><td>110,280원</td><td>104,900원</td><td>93,280원</td></tr>
        </tbody>
      </table>
    </div>
    <p>표의 금액은 부가가치세 10%와 전력산업기반기금 2.7%를 포함하고 복지·대가족 할인과 TV수신료는 넣지 않은 값입니다. 실제 고지서는 검침일과 할인 여부에 따라 달라질 수 있으니 위 계산기에 내 사용량을 넣어 확인해 보세요.</p>

    <h2>대가족·복지할인 — 대상과 월 한도</h2>
    <p>전기요금 복지할인은 대상이어도 <strong>신청해야</strong> 적용됩니다. 한전ON·고객센터 123·주민센터(행정복지센터)·한전 사업소에서 신청할 수 있고, 신청한 달부터 적용되며 지난달 소급은 없습니다.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>대상</th><th>할인 방식</th><th>기타 계절</th><th>여름철 (6.1~8.31)</th></tr></thead>
        <tbody>
          <tr><td>장애인(정도가 심한 경우)·1~3급 상이유공자·독립유공자</td><td>정액</td><td>월 16,000원 한도</td><td>월 20,000원 한도</td></tr>
          <tr><td>기초생활수급자 (생계·의료급여)</td><td>정액</td><td>월 16,000원 한도</td><td>월 20,000원 한도</td></tr>
          <tr><td>기초생활수급자 (주거·교육급여)</td><td>정액</td><td>월 10,000원 한도</td><td>월 12,000원 한도</td></tr>
          <tr><td>차상위계층</td><td>정액</td><td>월 8,000원 한도</td><td>월 10,000원 한도</td></tr>
          <tr><td>대가족(5인 이상)·자녀 3명 이상·출산가구(생후 3년 미만 영아)</td><td>정률 30%</td><td colspan="2">월 16,000원 한도 (여름철 별도 상향 없음)</td></tr>
          <tr><td>생명유지장치(산소발생기·인공호흡기 등) 사용 가구</td><td>정률 30%</td><td colspan="2">한도 없음</td></tr>
        </tbody>
      </table>
    </div>
    <p>할인은 부가가치세·전력산업기반기금을 붙이기 전 <strong>전기요금계</strong>에서 뺍니다. 예를 들어 350kWh 저압(전기요금계 62,690원)에 대가족 30% 할인을 받으면 30%인 18,807원이 월 한도 16,000원을 넘어 16,000원이 깎이고, 남은 46,690원에 부가세 4,669원과 기금 1,260원이 붙어 월 52,610원이 됩니다. 30% 할인이 16,000원 한도에 닿으려면 전기요금계가 약 53,334원(기타 계절 저압 310kWh 안팎)을 넘어야 합니다.</p>
    <p>여러 할인이 겹치면 원칙적으로 가장 큰 할인 하나만 적용합니다. 예외적으로 기초생활수급자·차상위계층 할인은 대가족·자녀 3명 이상·출산가구·생명유지장치 30% 할인과 중복할 수 있어, 수급자 할인을 먼저 빼고 남은 요금에 30%를 적용합니다. 장애인·유공자 할인은 30% 할인과 겹치면 더 큰 쪽 하나만 받습니다. 다만 한전 안내에 세부 계산 순서가 모두 적혀 있지는 않으니, 실제 금액은 고지서로 확인하세요. 여름철 할인 한도는 6월 1일~8월 31일 사용분이 기준이라, 6월은 누진 구간이 기타 계절(200·400kWh)이면서 할인 한도는 여름철 금액이 적용됩니다.</p>

    <h2>우리 집은 저압일까, 고압일까?</h2>
    <p>단독주택·다세대·빌라 등 일반 가정은 대부분 주택용 저압입니다. 아파트는 단지 계약 방식에 따라 갈립니다. 단지 전체를 고압으로 한꺼번에 계약한 <strong>단일계약</strong> 아파트는 세대분에 주택용 고압 요금을 쓰고, <strong>종합계약·세대별계약</strong> 아파트는 세대분에 주택용 저압 요금을 씁니다. 관리사무소에 계약 방식을 묻거나 관리비 고지서·한전 고지서의 계약종별을 확인하면 됩니다. 고압은 단가와 기본요금이 더 낮지만 엘리베이터·복도·주차장 같은 공용부 전기료가 관리비에 따로 붙습니다.</p>

    <h2>실제 한전 고지서와 달라지는 경우</h2>
    <ul>
      <li><strong>검침일·사용 기간</strong>: 검침일이 월 중간이면 사용량이 두 달에 걸쳐 나뉘고, 계절 경계(7월 1일·9월 1일·12월 1일)에 걸치면 한전이 일수로 나눠 계산합니다.</li>
      <li><strong>아파트 공용부 전기료</strong>: 이 계산기는 세대별 사용량만 계산합니다. 공용부 전기료는 관리비에 따로 붙습니다.</li>
      <li><strong>TV수신료 2,500원</strong>: 한전 고지서에 함께 찍히지만 전기요금이 아닙니다. 이 계산기는 포함하지 않았습니다.</li>
      <li><strong>자동이체·전자청구서 감면, 미납액</strong>: 고지서의 별도 항목으로 더해지거나 빠집니다.</li>
      <li><strong>선택 요금제</strong>: 주택용 계절별·시간대별 선택요금제에 가입한 가구는 이 계산과 다릅니다.</li>
      <li><strong>요금 변경</strong>: 연료비조정단가는 분기마다 바뀌고(상한 ±5원), 기본요금·전력량요금·기후환경요금도 조정될 수 있습니다. 이 페이지는 2026년 12월 27일 기준입니다.</li>
    </ul>
    <p>전기요금을 줄이는 방법과 에너지캐시백·에너지바우처는 <a href="/posts/winter-heating-electricity-saving-checklist/">겨울철 난방비·전기요금 아끼는 실전 체크리스트</a>, <a href="/posts/energy-voucher-application-and-usage-guide/">에너지바우처 신청 대상과 사용처</a>, <a href="/posts/public-utility-bill-reduction-guide/">공공요금 감면 제도 총정리</a>에서 더 자세히 확인할 수 있습니다.</p>

    <h2>자주 묻는 질문</h2>
    {_faq_html(ELECTRICITY_FAQ)}

    <div class="sources">
      <h2>공식 출처</h2>
      <ul>
        <li><a href="https://cyber.kepco.co.kr/ckepco/front/jsp/CY/E/E/CYEEHP00110.jsp" target="_blank" rel="noopener noreferrer">한국전력공사 사이버지점 — 한글 전기요금표(주택용 저압·고압)</a></li>
        <li><a href="https://cyber.kepco.co.kr/ckepco/front/jsp/CY/H/C/CYHCHP00208.jsp" target="_blank" rel="noopener noreferrer">한국전력공사 사이버지점 — 주요 전기요금제도(복지할인 요금제)</a></li>
        <li><a href="https://www.kepco.co.kr/home/disclosure/regulations/internalrule/boardList.do" target="_blank" rel="noopener noreferrer">한국전력공사 — 기본공급약관·시행세칙(월간 전기요금표, 주택용 슈퍼유저 요금)</a></li>
        <li><a href="https://www.yna.co.kr/view/AKR20260921019151003" target="_blank" rel="noopener noreferrer">연합뉴스 「4분기 전기요금 동결…연료비조정단가 '+5원' 유지」(2026.9.21)</a></li>
        <li><a href="https://www.keei.re.kr/board.es?act=view&amp;bid=0007&amp;list_no=128795&amp;mid=a10202010000" target="_blank" rel="noopener noreferrer">에너지경제연구원(연합뉴스) 「내년 1분기 전기요금 동결…연료비 조정단가 '+5원' 유지」(2026.12.21)</a></li>
        <li><a href="https://www.law.go.kr/법령/전기사업법시행령" target="_blank" rel="noopener noreferrer">국가법령정보센터 — 전기사업법 시행령 제36조(전력산업기반기금 부담금 1천분의 27)</a></li>
        <li><a href="https://www.gov.kr/portal/rcvfvrSvc/dtlEx/B41000200003" target="_blank" rel="noopener noreferrer">정부24 — 전기요금 복지할인(한국전력공사, 2026.8.14. 수정)</a></li>
      </ul>
    </div>
    <p class="calc-count">기준일 2026-12-27 · 이 페이지는 일반 정보 안내이며 요금·할인 자격에 대한 공식 자문이 아닙니다. 최종 금액은 한전 고지서와 한전ON(또는 고객센터 123)으로 확인하세요.</p>
  </div>
</section>

<script src="/assets/calculators/electricity.js" defer></script>'''
    return main


# ---------------------------------------------------------------------------
# 페이지 묶음 생성
# ---------------------------------------------------------------------------

def calculator_pages(site, base, head_block, page_shell, in_article_ad, esc):
    """(pages_out, sitemap) 반환.
    pages_out: [(dist 상대경로, html 문자열), ...]
    sitemap: [(loc, lastmod, changefreq, priority), ...]
    """
    pages_out: list[tuple[str, str]] = []
    sitemap: list[tuple[str, str, str, str]] = []
    ad_html = in_article_ad(site["adsense_client"])

    # ---- 허브 /calculators/ ----
    hub_url = f"{base}/calculators/"
    hub_ld = [
        {
            "@type": "CollectionPage",
            "name": "무료 계산기",
            "url": hub_url,
            "inLanguage": "ko-KR",
            "isPartOf": {"@type": "WebSite", "name": site["name"], "url": base + "/"},
            "mainEntity": {
                "@type": "ItemList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": "가정용 전기요금·누진세 계산기",
                        "url": f"{base}/calculators/electricity/",
                    }
                ],
            },
        },
        _breadcrumb_ld(base, [("홈", "/"), ("계산기", "/calculators/")]),
    ]
    hub_head = head_block(
        site,
        title=f'무료 계산기 — 전기요금·누진세 계산기 | {site["name"]}',
        description="2026년 한국전력 주택용 누진 3단계 요금으로 월 사용량별 예상 전기요금과 다음 누진 구간까지 남은 kWh를 계산하는 가정용 전기요금 계산기. 저압·고압, 하계 구간, 대가족·복지할인, 부가세·전력기금까지 반영합니다.",
        canonical=hub_url,
        og_type="website",
        og_image="/assets/images/og-default.jpg",
        jsonld=hub_ld,
    )
    pages_out.append(("calculators/index.html", page_shell(site, head_html=hub_head, active="calculators", main_html=_hub_main(ad_html))))
    sitemap.append((hub_url, CALC_LASTMOD, "weekly", "0.9"))

    # ---- ① 전기요금·누진세 계산기 /calculators/electricity/ ----
    el_url = f"{base}/calculators/electricity/"
    el_ld = [
        {
            "@type": "WebApplication",
            "name": "가정용 전기요금·누진세 계산기 (2026)",
            "url": el_url,
            "applicationCategory": "FinanceApplication",
            "operatingSystem": "Any (웹 브라우저)",
            "browserRequirements": "JavaScript",
            "inLanguage": "ko-KR",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW"},
            "description": "월 사용량(kWh)과 계절, 주택용 저압·고압, 대가족·복지할인 여부를 넣으면 2026년 한국전력 주택용 누진 3단계 요금으로 예상 전기요금과 다음 누진 구간까지 남은 kWh를 계산합니다. 기후환경요금·연료비조정요금·부가가치세 10%·전력산업기반기금 2.7% 반영.",
            "publisher": {"@type": "Organization", "name": site["name"], "url": base + "/"},
        },
        _breadcrumb_ld(base, [("홈", "/"), ("계산기", "/calculators/"), ("전기요금 계산기", "/calculators/electricity/")]),
        _faq_jsonld(ELECTRICITY_FAQ),
    ]
    el_head = head_block(
        site,
        title=f'가정용 전기요금·누진세 계산기 (2026) | {site["name"]}',
        description="월 사용량(kWh)을 넣으면 2026년 한국전력 주택용 누진 3단계 요금으로 예상 전기요금과 다음 누진 구간까지 남은 kWh를 계산합니다. 저압·고압, 하계(7~8월) 구간, 슈퍼유저, 대가족·복지할인, 부가세·전력산업기반기금까지 반영.",
        canonical=el_url,
        og_type="website",
        og_image="/assets/images/og-default.jpg",
        jsonld=el_ld,
    )
    pages_out.append(("calculators/electricity/index.html",
                      page_shell(site, head_html=el_head, active="calculators", main_html=_electricity_main(site, ad_html))))
    sitemap.append((el_url, CALC_LASTMOD, "weekly", "0.9"))

    return pages_out, sitemap


def home_calc_section() -> str:
    """홈 상단에 넣는 '무료 계산기' 섹션 HTML."""
    return (
        '\n<section class="section wrap" aria-labelledby="calc-title">\n'
        '  <div class="section-head"><h2 id="calc-title">무료 계산기</h2>'
        '<div class="section-links"><a class="section-more" href="/calculators/">계산기 모음 <span aria-hidden="true">→</span></a></div></div>\n'
        '  <div class="calc-grid">'
        '<a class="calc-tile" href="/calculators/electricity/">'
        '<span class="calc-tile-icon" aria-hidden="true">⚡</span>'
        '<span class="calc-tile-kicker">2026 · 한전 주택용 누진 3단계</span>'
        '<strong class="calc-tile-title">가정용 전기요금·누진세 계산기</strong>'
        '<span class="calc-tile-desc">월 사용량(kWh)과 계절·저압·고압·할인 조건을 넣으면 예상 전기요금과 다음 누진 구간까지 남은 kWh를 바로 계산합니다.</span>'
        '<span class="calc-tile-more">계산해 보기 <span aria-hidden="true">→</span></span>'
        '</a>'
        '</div>\n'
        '</section>\n'
    )
