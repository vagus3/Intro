from django.apps import AppConfig


class AuditConfig(AppConfig):
    name = "intro.audit"
    label = "audit"
    verbose_name = "감사 로그"
