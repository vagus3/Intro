"""경험 보관함: 한 번 써 두면 모든 자소서의 재료가 되는 '마스터 데이터'."""

from django.conf import settings
from django.db import models

from intro.common.models import OwnedModel
from intro.security.sealed import Sealed, SealedJSON


class Profile(OwnedModel):
    """기본 인적사항. 이름·연락처·학력 등은 통째로 봉인한다."""

    SEAL_NAMESPACE = "vault.profile"

    owner = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    data_ct = models.BinaryField(null=True, editable=False)
    data = SealedJSON("data_ct")  # {"name", "phone", "education": [...], "links": [...]}
    skills = models.JSONField(default=list, blank=True)  # 기술 스택(민감하지 않음, 매칭에 사용)


class Experience(OwnedModel):
    """경험 카드(STAR). 자소서 문장은 반드시 이 카드들에서만 근거를 가져온다."""

    SEAL_NAMESPACE = "vault.experience"

    class Kind(models.TextChoices):
        PROJECT = "project", "프로젝트"
        WORK = "work", "인턴·경력"
        ACTIVITY = "activity", "대외활동·동아리"
        AWARD = "award", "수상"
        EDUCATION = "education", "교육·연구"
        OTHER = "other", "기타"

    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.PROJECT)
    title_ct = models.BinaryField(editable=False)
    title = Sealed("title_ct")
    star_ct = models.BinaryField(editable=False)
    star = SealedJSON("star_ct")  # {"situation", "task", "action", "result"}
    tags = models.JSONField(default=list, blank=True)  # 역량 태그(평문): 협업, 문제해결 …
    started_on = models.DateField(null=True, blank=True)
    ended_on = models.DateField(null=True, blank=True)


class ResumeDocument(OwnedModel):
    """이력서 문서(한국어 원본·일본어판·영문판). 문서 하나를 통째로 봉인하고, 버전으로 동시 수정을 막는다."""

    SEAL_NAMESPACE = "vault.resume"

    class Kind(models.TextChoices):
        SOURCE = "source", "한국어 원본"
        JA = "ja", "일본어판"
        EN = "en", "영문판"

    kind = models.CharField(max_length=16, choices=Kind.choices)
    version = models.PositiveIntegerField(default=1)
    data_ct = models.BinaryField(editable=False)
    data = SealedJSON("data_ct")  # 원본: 평평한 프로필 키 + entries, 번역판: {profile, entries, sources}

    class Meta(OwnedModel.Meta):
        constraints = [models.UniqueConstraint(fields=["owner", "kind"], name="vault_resume_owner_kind")]


class BankDocument(OwnedModel):
    """경험 보관함 문서: 직접 추가한 항목(items), 공고별 이력서(variants), 채용 사이트 계정 표시(accounts).

    회원·종류마다 한 행이고, 내용은 통째로 봉인한다.
    """

    SEAL_NAMESPACE = "vault.bank_document"

    class Kind(models.TextChoices):
        ITEMS = "items", "보관함 항목"
        VARIANTS = "variants", "공고별 이력서"
        ACCOUNTS = "accounts", "채용 사이트 계정"

    kind = models.CharField(max_length=20, choices=Kind.choices)
    data_ct = models.BinaryField(editable=False)
    data = SealedJSON("data_ct")  # {"items": [...]}, {"variants": [...]}, {"accounts": [...]}
    version = models.PositiveIntegerField(default=0)

    class Meta(OwnedModel.Meta):
        constraints = [models.UniqueConstraint(fields=["owner", "kind"], name="vault_bank_owner_kind")]
