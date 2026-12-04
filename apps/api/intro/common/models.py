"""모든 사용자 소유 데이터의 공통 베이스.

- owner_id: 행 수준 보안(RLS)과 봉인 필드(AAD)의 기준
- id: UUIDv7 — 객체 생성 시점에 이미 존재하므로 암호문을 행 ID에 바인딩할 수 있다
"""

from django.conf import settings
from django.db import models

from .ids import uuid7


class OwnedQuerySet(models.QuerySet):
    def for_owner(self, user) -> "OwnedQuerySet":
        """애플리케이션 계층의 소유자 필터. DB의 RLS와 함께 이중으로 막는다."""
        return self.filter(owner_id=user.pk)


class OwnedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+", db_index=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = OwnedQuerySet.as_manager()

    class Meta:
        abstract = True
        ordering = ["-created_at"]
