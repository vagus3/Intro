"""로그 레코드에서 개인정보를 가리는 필터.

예외 메시지나 디버그 로그에 사용자가 입력한 연락처·이메일이 섞여 들어가는 사고를 줄인다.
(로그 수집 서비스가 국외에 있을 수 있고, 로그는 접근 통제가 느슨해지기 쉽다.)
"""

import logging

from intro import textrules


class PiiScrubFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # noqa: BLE001 - 포맷 실패 로그는 그대로 통과
            return True
        masked, tokens = textrules.mask_pii(message)
        if tokens:
            record.msg = masked
            record.args = None
        if record.exc_info and not record.exc_text:
            # 예외 메시지는 msg가 아니라 traceback에 들어 있다. 포매터가 쓸 exc_text를 미리 가려 둔다.
            trace = _FORMATTER.formatException(record.exc_info)
            masked_trace, trace_tokens = textrules.mask_pii(trace)
            record.exc_text = masked_trace if trace_tokens else trace
        return True


_FORMATTER = logging.Formatter()
