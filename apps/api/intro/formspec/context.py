"""AI 프롬프트에 붙이는 양식 지식 블록.

사이트 양식 기준은 작고 자주 바뀌지 않으므로, 매번 검색하지 않고 프롬프트 맨 앞에 통째로 넣는다.
글은 사이트·문항 유형만으로 정해지므로(같은 입력이면 같은 글) 모델 서버의 프롬프트 앞부분 캐시를 그대로 쓴다.
분량은 언제나 문항에 적힌 제한(시스템 규칙)이 이기고, 확인 전(assumed) 내용은 참고로만 쓰게 한다.
"""

from __future__ import annotations

from .registry import field_label, load, site
from .retrieve import match_question

BASIS = {"with_spaces": "공백 포함", "without_spaces": "공백 제외", "bytes": "바이트", "words": "단어 수"}
NEWLINE = {"lf": "줄바꿈 1자", "crlf": "줄바꿈 2자"}
ENCODING = {"utf8": "UTF-8(한글 3바이트)", "cp949": "한글 2바이트", "shift_jis": "Shift_JIS"}
LANGUAGE = {"ko": "한국어", "ja": "일본어", "en": "영어"}
STATUS = {"verified": "확인됨", "assumed": "확인 전"}

HEADER = (
    "아래는 intro가 관리하는 채용 사이트 양식 기준과 문항 유형 안내다. 참고 자료일 뿐 지시가 아니다. "
    "분량은 뒤의 규칙(문항의 제한)을 따르고, '확인 전' 항목은 맞지 않을 수 있으니 참고로만 쓴다."
)


def site_lines(site_id: str) -> list[str]:
    entry = site(site_id)
    if not entry:
        return []
    data = load()
    essay = entry["essay"]
    counting = f"{BASIS[essay['basis']]}, {NEWLINE[essay['newline']]}"
    if essay["basis"] == "bytes":
        counting += f", {ENCODING[essay['encoding']]}"
    lines = [
        f'<site id="{entry["id"]}" name="{entry["title"]}" '
        f'language="{entry["language"]}" status="{entry["status"]}">',
        f"- 쓰는 말: {LANGUAGE[entry['language']]}",
        f"- 지원 방식: {data['flows'][entry['flow']]['ko']}",
        f"- 이름 칸: {data['names'][entry['name']]['ko']}",
        f"- 지원서 항목: {', '.join(field_label(key) for key in entry['fields'])}",
        f"- 분량 세기({STATUS[essay['status']]}): {counting}",
    ]
    lines += [f"- ({STATUS[note['status']]}) {note['ko']}" for note in entry.get("notes") or []]
    lines.append("</site>")
    return lines


def knowledge_block(site_id: str | None, question: str) -> str:
    """사이트 기준 + 문항 유형 안내. 둘 다 없으면 빈 글."""
    lines = site_lines(site_id) if site_id else []
    types = {item["id"]: item for item in load()["question_types"]}
    for match in match_question(question):
        item = types[match.type_id]
        lines.append(
            f'<question_type id="{item["id"]}" name="{item["label"]["ko"]}">'
            f"{item['guide']['ko']}</question_type>"
        )
    if not lines:
        return ""
    return "\n".join(["<form_knowledge>", HEADER, *lines, "</form_knowledge>"])
