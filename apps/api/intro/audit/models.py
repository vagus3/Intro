from django.db import models


class AuditEvent(models.Model):
    """개인정보 접근·변경 이력(추가 전용).

    - 본문(자소서 내용 등)은 절대 기록하지 않는다. "누가, 언제, 무엇을, 누구의 정보에" 만 남긴다.
    - 운영자(개인정보취급자)의 개인정보 처리 기록은 법정 보관기간(1년 이상, 조건에 따라 2년 이상)을 지킨다.
    - 앱 수준(save/delete 차단) + DB 트리거(UPDATE/DELETE 차단)로 이중 보호한다.
    """

    class ActorType(models.TextChoices):
        USER = "user", "정보주체 본인"
        STAFF = "staff", "운영자"
        SYSTEM = "system", "시스템"

    at = models.DateTimeField(auto_now_add=True, db_index=True)
    actor_type = models.CharField(max_length=10, choices=ActorType.choices)
    actor_id = models.UUIDField(null=True, blank=True)
    subject_id = models.UUIDField(null=True, blank=True, db_index=True, help_text="정보주체")
    action = models.CharField(max_length=64)
    target_type = models.CharField(max_length=64, blank=True)
    target_id = models.CharField(max_length=64, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=256, blank=True)
    meta = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-at"]
        indexes = [models.Index(fields=["subject_id", "-at"])]

    def __str__(self) -> str:
        return f"{self.at:%Y-%m-%d %H:%M} {self.actor_type}:{self.action}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise PermissionError("감사 로그는 수정할 수 없습니다.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionError("감사 로그는 삭제할 수 없습니다.")
