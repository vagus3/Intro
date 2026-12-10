"""Web Push 구독: 사용자가 켠 브라우저(기기)마다 하나씩 저장한다.

- endpoint는 브라우저 푸시 서비스의 주소라서 기기를 가리킨다. 알림 본문이나 작성 내용은 저장하지 않는다.
- 같은 사용자가 같은 기기에서 다시 켜도 한 줄만 남도록 (owner, endpoint)를 유일하게 둔다.
"""

from django.db import models

from intro.common.models import OwnedModel


class PushSubscription(OwnedModel):
    endpoint = models.TextField()
    p256dh = models.CharField(max_length=255)
    auth = models.CharField(max_length=64)

    class Meta(OwnedModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=["owner", "endpoint"], name="notify_push_owner_endpoint"),
        ]

    def __str__(self) -> str:
        return f"push:{self.owner_id}"
