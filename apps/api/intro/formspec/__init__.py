"""채용 사이트별 지원서 양식 기준(사이트 양식 지식).

- registry: 사이트별 양식 기준을 담은 표(site_forms.json)를 읽고 검사한다. 정확한 값은 이 표에서 바로 찾는다.
- retrieve: 문항 글에 맞는 문항 유형을 키워드와 글자 조각(n-gram)으로 함께 찾는다.
- context: AI 프롬프트 맨 앞에 붙일 지식 블록을 만든다. 같은 사이트·문항 유형이면 늘 같은 글이다.
설계: docs/design/site-forms.md
"""
