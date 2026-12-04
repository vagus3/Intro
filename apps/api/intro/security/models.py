from django.conf import settings
from django.db import models


class UserKey(models.Model):
    """사용자별 데이터 암호화 키(DEK) — KEK로 감싼(wrapped) 형태로만 저장한다.

    - 평문 DEK는 DB에 절대 저장하지 않는다.
    - 이 행을 삭제하면 해당 사용자의 모든 봉인 데이터가 복호화 불가능해진다(crypto-shredding).
    - 운영에서는 이 테이블을 백업 보존기간이 짧은 별도 키 저장소로 분리해야
      "백업에서 복원해도 탈퇴 회원 데이터를 읽을 수 없음"이 성립한다(docs/01-security.md).
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, primary_key=True, related_name="+"
    )
    wrapped_dek = models.BinaryField()
    kek_id = models.CharField(max_length=200)
    algorithm = models.CharField(max_length=32, default="AES-256-GCM")
    created_at = models.DateTimeField(auto_now_add=True)
    rotated_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"UserKey({self.user_id}, kek={self.kek_id})"
