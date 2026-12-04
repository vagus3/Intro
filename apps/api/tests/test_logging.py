import logging

from intro.security.logging import PiiScrubFilter


def _format(record: logging.LogRecord) -> str:
    PiiScrubFilter().filter(record)
    return logging.Formatter("%(message)s").format(record)


def test_log_message_is_scrubbed():
    record = logging.LogRecord("t", logging.INFO, __file__, 1, "연락처 %s", ("010-1234-5678",), None)
    assert "010-1234-5678" not in _format(record)


def test_exception_traceback_is_scrubbed():
    try:
        raise ValueError("잘못된 입력: kim.jiwon@example.com, 010-1234-5678")
    except ValueError:
        import sys

        record = logging.LogRecord("t", logging.ERROR, __file__, 1, "생성 실패", None, sys.exc_info())
    text = _format(record)
    assert "ValueError" in text
    assert "kim.jiwon@example.com" not in text and "010-1234-5678" not in text
