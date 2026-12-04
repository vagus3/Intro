"""봉인 필드: 모델에서는 평문 속성처럼 쓰고, DB에는 암호문만 저장한다.

    class Experience(OwnedModel):
        title_ct = models.BinaryField(null=True, editable=False)
        title = Sealed("title_ct")

    exp = Experience(owner=user, title="교내 해커톤 우승")   # 저장 전 자동 암호화
    exp.title  # → "교내 해커톤 우승" (소유자 DEK로 복호화)

property를 상속하는 이유: Django Model.__init__은 property로 선언된 이름만 키워드 인자로 받는다.
"""

from __future__ import annotations

import json
from typing import Any

from .crypto import vault


class Sealed(property):
    def __init__(self, column: str, doc: str | None = None) -> None:
        super().__init__(doc=doc)
        self.column = column
        self.name = column

    def __set_name__(self, owner: type, name: str) -> None:
        self.name = name

    # 직렬화 훅(JSON 등)은 서브클래스에서 바꾼다
    def to_text(self, value: Any) -> str:
        return str(value)

    def from_text(self, text: str) -> Any:
        return text

    def _aad(self, instance) -> bytes:
        # 모델 이름을 바꿔도 복호화가 깨지지 않도록 모델이 고정 네임스페이스(SEAL_NAMESPACE)를 선언한다.
        namespace = getattr(instance, "SEAL_NAMESPACE", instance._meta.label_lower)
        return f"{namespace}|{self.name}|{instance.owner_id}|{instance.pk}".encode()

    def __get__(self, instance, owner=None):
        if instance is None:
            return self
        blob = getattr(instance, self.column)
        if blob is None:
            return None
        blob = bytes(blob)  # PostgreSQL은 memoryview를 돌려준다
        cache = instance.__dict__.setdefault("_sealed_cache", {})
        hit = cache.get(self.name)
        if hit is not None and hit[0] == blob:
            return hit[1]
        value = self.from_text(vault.open(instance.owner_id, blob, self._aad(instance)))
        cache[self.name] = (blob, value)
        return value

    def __set__(self, instance, value) -> None:
        if instance.owner_id is None:
            raise ValueError(f"{self.name}: owner를 먼저 지정해야 암호화할 수 있습니다.")
        if instance.pk is None:
            raise ValueError(f"{self.name}: pk(UUID 기본값)가 필요합니다.")
        if value is None:
            setattr(instance, self.column, None)
            instance.__dict__.setdefault("_sealed_cache", {}).pop(self.name, None)
            return
        blob = vault.seal(instance.owner_id, self.to_text(value), self._aad(instance))
        setattr(instance, self.column, blob)
        instance.__dict__.setdefault("_sealed_cache", {})[self.name] = (blob, value)


class SealedJSON(Sealed):
    def to_text(self, value: Any) -> str:
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    def from_text(self, text: str) -> Any:
        return json.loads(text)
