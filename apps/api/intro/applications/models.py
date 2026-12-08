"""지원서: 공고 → 문항(분량 규칙 포함) → 답변(버전 이력)."""

from django.db import models

from intro.common.models import OwnedModel
from intro.security.sealed import Sealed


class JobPosting(OwnedModel):
    """사용자가 직접 가져온 공고. 어느 회사에 지원하는지도 민감 정보이므로 회사·직무를 봉인한다."""

    SEAL_NAMESPACE = "applications.posting"

    class Source(models.TextChoices):
        SARAMIN = "saramin", "사람인"
        JOBKOREA = "jobkorea", "잡코리아"
        WANTED = "wanted", "원티드"
        INCRUIT = "incruit", "인크루트"
        COMPANY = "company", "기업 채용 페이지"
        # 일본 공고(지원서는 보통 일본어로 작성)
        MYNAVI = "mynavi", "マイナビ"
        MYNAVI_TENSHOKU = "mynavi-tenshoku", "マイナビ転職"
        RIKUNABI = "rikunabi", "リクナビ"
        DODA = "doda", "doda"
        KOREC = "korec", "KOREC"
        OTHER = "other", "기타"

    class Status(models.TextChoices):
        DRAFT = "draft", "작성 중"
        SUBMITTED = "submitted", "제출 완료"
        PASSED = "passed", "서류 합격"
        REJECTED = "rejected", "불합격"
        CLOSED = "closed", "마감"

    source = models.CharField(max_length=20, choices=Source.choices, default=Source.OTHER)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    company_ct = models.BinaryField(editable=False)
    company = Sealed("company_ct")
    role_ct = models.BinaryField(editable=False)
    role = Sealed("role_ct")
    url_ct = models.BinaryField(null=True, editable=False)
    url = Sealed("url_ct")
    deadline = models.DateTimeField(null=True, blank=True, db_index=True)  # 마감 알림에 필요(평문)


class Question(OwnedModel):
    """자소서 문항. 문항 자체는 공고에 공개된 내용이라 평문으로 둔다."""

    class Basis(models.TextChoices):
        WITH_SPACES = "with_spaces", "공백 포함"
        WITHOUT_SPACES = "without_spaces", "공백 제외"
        BYTES = "bytes", "바이트"
        WORDS = "words", "단어 수"

    posting = models.ForeignKey(JobPosting, on_delete=models.CASCADE, related_name="questions")
    order = models.PositiveSmallIntegerField(default=0)
    prompt = models.TextField()
    limit_max = models.PositiveIntegerField(null=True, blank=True)
    limit_basis = models.CharField(max_length=20, choices=Basis.choices, default=Basis.WITH_SPACES)
    # textrules 규칙: {"unit": "grapheme", "newline": "lf", "encoding": "utf8"} — 사이트 프로필에서 복사
    count_rule = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["order"]


class Answer(OwnedModel):
    SEAL_NAMESPACE = "applications.answer"

    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name="answer")
    body_ct = models.BinaryField(null=True, editable=False)
    body = Sealed("body_ct")
    cited_experience_ids = models.JSONField(default=list, blank=True)


class AnswerVersion(OwnedModel):
    """답변 버전 이력. AI가 만든 초안은 사용자가 '적용'하기 전까지 답변에 반영하지 않는다."""

    SEAL_NAMESPACE = "applications.answer_version"

    class Source(models.TextChoices):
        USER = "user", "직접 작성"
        AI = "ai", "AI 초안"

    answer = models.ForeignKey(Answer, on_delete=models.CASCADE, related_name="versions")
    source = models.CharField(max_length=10, choices=Source.choices)
    body_ct = models.BinaryField(editable=False)
    body = Sealed("body_ct")
    meta = models.JSONField(default=dict, blank=True)  # 모델명·글자수·근거 ID 등(본문 제외)
