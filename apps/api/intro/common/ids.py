"""UUIDv7 생성기.

URL에 순차 ID를 노출하지 않으면서(열거 공격 완화) 시간순 정렬·인덱스 지역성은 유지한다.
Python 3.14+는 표준 라이브러리 uuid.uuid7()을 사용한다.
"""

import os
import time
import uuid


def uuid7() -> uuid.UUID:
    native = getattr(uuid, "uuid7", None)
    if native is not None:
        return native()
    # RFC 9562: 48비트 unix_ts_ms | 4비트 버전(7) | 12비트 rand_a | 2비트 variant(10) | 62비트 rand_b
    ts_ms = time.time_ns() // 1_000_000
    rand = int.from_bytes(os.urandom(10), "big")
    rand_a = (rand >> 68) & 0xFFF
    rand_b = rand & ((1 << 62) - 1)
    value = ((ts_ms & ((1 << 48) - 1)) << 80) | (0x7 << 76) | (rand_a << 64) | (0b10 << 62) | rand_b
    return uuid.UUID(int=value)
