from typing import Literal, TypedDict

Unit = Literal["grapheme", "code_point", "utf16"]
Newline = Literal["lf", "crlf"]
Encoding = Literal["utf8", "cp949", "shift_jis"]
Basis = Literal["with_spaces", "without_spaces", "bytes"]

class Counts(TypedDict):
    chars_with_spaces: int
    chars_without_spaces: int
    bytes: int
    lines: int
    unencodable: int

class LimitStatus(TypedDict):
    used: int
    max: int
    remaining: int
    over: bool
    under: bool
    ratio: float

class PiiMatch(TypedDict):
    kind: str
    text: str
    start: int
    end: int

class MaskToken(TypedDict):
    placeholder: str
    original: str
    label: str

__version__: str
IMPLEMENTATION: Literal["rust"]

def normalize(text: str) -> str: ...
def count(
    text: str, *, unit: Unit = "grapheme", newline: Newline = "lf",
    encoding: Encoding = "utf8", normalize: bool = True,
) -> Counts: ...
def check_limit(
    text: str, max: int, *, basis: Basis = "with_spaces", min: int | None = None,
    unit: Unit = "grapheme", newline: Newline = "lf", encoding: Encoding = "utf8",
    normalize: bool = True,
) -> LimitStatus: ...
def scan_pii(text: str) -> list[PiiMatch]: ...
def mask_pii(text: str, known: list[tuple[str, str]] | None = None) -> tuple[str, list[MaskToken]]: ...
def unmask(text: str, tokens: list[MaskToken]) -> str: ...
