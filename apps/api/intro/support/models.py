"""고객센터 문의. 운영자가 읽어야 하므로 봉인하지 않는다(ADR-0008).

접근 경로는 두 가지다.
- 앱 경로: owner_isolation 정책으로 본인 문의만 읽고 쓰고 지운다.
- 운영자 경로: 관리자(support/admin.py)에서만 켜는 운영자 정책으로 읽고 답변한다.
"""

from django.db import models

from intro.common.models import OwnedModel


class Inquiry(OwnedModel):
    class Category(models.TextChoices):
        START = "start", "시작하기"
        RESUME = "resume", "이력서·저장"
        AUTOFILL = "autofill", "채용 사이트 자동 작성"
        JAPAN = "japan", "일본 채용"
        AI = "ai", "지원 현황·AI"
        LIBRARY = "library", "경험 보관함"
        ACCOUNT = "account", "계정·보안·탈퇴"
        OTHER = "other", "기타·제안"

    class Status(models.TextChoices):
        OPEN = "open", "접수"
        ANSWERED = "answered", "답변 완료"

    class Lang(models.TextChoices):
        KO = "ko", "한국어"
        EN = "en", "English"

    category = models.CharField("분류", max_length=16, choices=Category.choices)
    subject = models.CharField("제목", max_length=100)
    body = models.TextField("내용")
    lang = models.CharField("답변 언어", max_length=2, choices=Lang.choices, default=Lang.KO)
    status = models.CharField("상태", max_length=10, choices=Status.choices, default=Status.OPEN)
    answer = models.TextField("답변", blank=True, default="")
    answered_at = models.DateTimeField("답변 시각", null=True, blank=True)

    class Meta(OwnedModel.Meta):
        verbose_name = verbose_name_plural = "문의"

    def __str__(self) -> str:
        # 제목을 넣지 않는다. 이 값은 django_admin_log.object_repr에 남고, 그 기록은 탈퇴 뒤에도 남는다.
        return f"문의 {str(self.pk)[:8]}"
