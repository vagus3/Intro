"""텍스트 규칙 엔진 어댑터.

Rust 구현(`intro_textrules`, `uv sync --extra rust`)이 설치돼 있으면 그것을 쓰고,
없으면 순수 Python 폴백을 쓴다. 두 구현은 fixtures/textrules-vectors.json으로 같은 결과를 보장한다.

    from intro import textrules
    textrules.count("가나\\n다라", newline="crlf")
    textrules.IMPLEMENTATION  # "rust" | "python"
"""

try:
    import intro_textrules as _impl
except ImportError:  # Rust 툴체인 없이도 개발할 수 있게
    from . import fallback as _impl

IMPLEMENTATION: str = _impl.IMPLEMENTATION
normalize = _impl.normalize
count = _impl.count
check_limit = _impl.check_limit
scan_pii = _impl.scan_pii
mask_pii = _impl.mask_pii
unmask = _impl.unmask

__all__ = [
    "IMPLEMENTATION",
    "check_limit",
    "count",
    "mask_pii",
    "normalize",
    "scan_pii",
    "unmask",
]
