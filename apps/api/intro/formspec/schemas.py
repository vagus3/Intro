from __future__ import annotations

from ninja import Field, Schema


class Bilingual(Schema):
    ko: str
    en: str


class EssayRule(Schema):
    basis: str = Field(description="분량 기준: with_spaces·without_spaces·bytes·words")
    unit: str = Field(description="글자 단위: grapheme·code_point·utf16")
    newline: str = Field(description="줄바꿈: lf(1자)·crlf(2자)")
    encoding: str = Field(description="바이트로 셀 때 인코딩: utf8·cp949·shift_jis")
    status: str = Field(description="verified·assumed")


class Note(Schema):
    status: str
    ko: str
    en: str


class Source(Schema):
    title: str
    url: str


class SiteFormOut(Schema):
    id: str
    title: str
    flow: str = Field(description="board(사이트 이력서)·mixed(사이트 또는 회사 양식)·ats(회사별 양식)")
    language: str = Field(description="ko·ja·en")
    name: str = Field(description="이름 칸: full·first_last·family_given")
    status: str = Field(description="verified(공식 문서로 확인)·assumed(확인 전 기본값)")
    checked: str | None = Field(description="확인한 날(YYYY-MM-DD). 확인 전이면 null")
    fields: list[str] = Field(description="지원서 항목 키(이름표는 목록 응답의 fields)")
    verified_fields: list[str] = Field(default_factory=list, description="출처로 확인한 항목")
    required: list[str] = Field(default_factory=list, description="출처에서 필수로 확인한 항목")
    files: list[str] = Field(default_factory=list, description="이력서 파일로 받는 확장자")
    essay: EssayRule
    notes: list[Note]
    sources: list[Source]


class SiteFormsOut(Schema):
    version: int
    updated: str
    fields: dict[str, Bilingual]
    sites: list[SiteFormOut]
