import base64
import os

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "개발용 로컬 KEK(base64, 32바이트)를 생성합니다. 운영에서는 KMS를 사용하세요."

    def handle(self, *args, **options):
        key = base64.b64encode(os.urandom(32)).decode()
        self.stdout.write(f"INTRO_LOCAL_KEK={key}")
