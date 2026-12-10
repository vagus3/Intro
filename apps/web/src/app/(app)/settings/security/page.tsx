import { Download, EyeOff, Fingerprint, KeyRound, Laptop, Lock, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import type { Metadata } from "next";

import { ConsentToggle } from "@/components/consent-toggle";
import { Button, Chip, PageHeader, SectionTitle } from "@/components/ui";
import { securityState } from "@/lib/mock-data";

export const metadata: Metadata = { title: "보안 센터" };

const PROTECTIONS = [
  {
    icon: Lock,
    title: "내 키로 암호화해 저장",
    body: "이력서(인적 사항 포함), 경험, 자소서, 지원한 회사 이름은 회원마다 다른 키로 암호화돼요. 데이터베이스가 통째로 유출돼도 읽을 수 없어요.",
  },
  {
    icon: EyeOff,
    title: "AI에는 가린 채로",
    body: "AI로 보낼 때 이름, 전화번호, 이메일, 주소, 생년월일은 자리표시로 바꿔 보내고, 돌아온 글에서 다시 채워 넣어요.",
  },
  {
    icon: ShieldCheck,
    title: "운영자도 열 수 없게",
    body: "관리자 화면에는 이력서·자소서 본문이 없어요. 운영자는 계정 상태와 내가 고객센터로 보낸 문의만 볼 수 있고, 문의를 열거나 답할 때마다 기록이 남아요.",
  },
  {
    icon: Trash2,
    title: "탈퇴하면 키부터 파기",
    body: "탈퇴 즉시 내 키를 없애서, 백업에 남은 암호문까지 되살릴 수 없게 해요.",
  },
];

export default function SecurityPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10">
      <PageHeader title="보안 센터" description="내 데이터가 어떻게 보호되는지 보고, 로그인 수단과 데이터 사용을 직접 관리해요." />

      <section aria-labelledby="protect-heading">
        <SectionTitle>
          <span id="protect-heading">기본으로 적용되는 보호</span>
        </SectionTitle>
        <ul className="grid gap-px overflow-hidden rounded-sheet border border-rule bg-rule sm:grid-cols-2">
          {PROTECTIONS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex gap-3 bg-sheet p-5">
              <Icon size={20} className="mt-0.5 shrink-0 text-grid-ink" aria-hidden="true" />
              <div>
                <p className="font-semibold">{title}</p>
                <p className="mt-1 text-sm text-ink-soft">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="login-heading">
          <SectionTitle>
            <span id="login-heading">로그인 수단</span>
          </SectionTitle>
          <ul className="sheet divide-y divide-rule">
            {securityState.passkeys.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-3 p-4">
                <span className="flex items-center gap-3">
                  <Fingerprint size={20} className="text-ink" aria-hidden="true" />
                  <span>
                    <span className="block font-medium">패스키</span>
                    <span className="text-2xs text-ink-soft">
                      {p.name}, 마지막 사용 {p.lastUsed}
                    </span>
                  </span>
                </span>
                <Chip tone="grid">사용 중</Chip>
              </li>
            ))}
            {securityState.socials.map((s) => (
              <li key={s.provider} className="flex items-center justify-between gap-3 p-4">
                <span className="flex items-center gap-3">
                  <KeyRound size={20} className="text-ink-soft" aria-hidden="true" />
                  <span className="font-medium">{s.provider} 로그인</span>
                </span>
                {s.connected ? <Chip tone="grid">연결됨</Chip> : <Button variant="quiet">연결</Button>}
              </li>
            ))}
            <li className="p-4">
              <Button>
                <Fingerprint size={16} aria-hidden="true" />이 기기에 패스키 추가
              </Button>
            </li>
          </ul>
          <p className="mt-2 text-2xs text-ink-soft">비밀번호는 받지 않아요. 패스키, 소셜 로그인, 이메일 인증 코드로 로그인해요.</p>
        </section>

        <section aria-labelledby="session-heading">
          <SectionTitle>
            <span id="session-heading">로그인된 기기</span>
          </SectionTitle>
          <ul className="sheet divide-y divide-rule">
            {securityState.sessions.map((s) => (
              <li key={s.device} className="flex items-center justify-between gap-3 p-4">
                <span className="flex items-center gap-3">
                  {s.current ? (
                    <Laptop size={20} className="text-ink" aria-hidden="true" />
                  ) : (
                    <Smartphone size={20} className="text-ink-soft" aria-hidden="true" />
                  )}
                  <span>
                    <span className="block font-medium">{s.device}</span>
                    <span className="text-2xs text-ink-soft">
                      {s.detail}, {s.place}, {s.lastSeen}
                    </span>
                  </span>
                </span>
                {s.current ? <Chip>현재 기기</Chip> : <Button variant="quiet">로그아웃</Button>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="ai-heading">
        <SectionTitle>
          <span id="ai-heading">AI와 내 데이터</span>
        </SectionTitle>
        <div className="sheet flex flex-col gap-5 p-5">
          <ConsentToggle
            label="서비스 개선에 내 글 사용"
            description="켜면 이름·연락처를 지운 문장을 AI 품질 개선에 쓸 수 있어요. 꺼 두어도 모든 기능을 그대로 쓸 수 있어요."
          />
          <div className="border-t border-rule pt-4 text-sm text-ink-soft">
            초안 생성에 쓰는 외부 AI 업체는 입력을 모델 학습에 쓰지 않는 조건으로 이용하고, 처리 국가와 보관 기간은{" "}
            <a href="#" className="font-medium text-ink text-action">
              개인정보 처리방침
            </a>
            에 적어 두었어요.
          </div>
        </div>
      </section>

      <section aria-labelledby="log-heading">
        <SectionTitle aside="최근 30일">
          <span id="log-heading">내 데이터 접근 기록</span>
        </SectionTitle>
        <div className="sheet overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="sr-only">내 데이터 접근 기록</caption>
            <thead className="border-b border-rule text-2xs text-ink-soft">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">언제</th>
                <th scope="col" className="px-5 py-3 font-medium">무엇을</th>
                <th scope="col" className="px-5 py-3 font-medium">대상</th>
                <th scope="col" className="px-5 py-3 font-medium">누가</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {securityState.accessLog.map((row) => (
                <tr key={`${row.when}-${row.what}`}>
                  <td className="px-5 py-3 text-ink-soft">{row.when}</td>
                  <td className="px-5 py-3 font-medium">{row.what}</td>
                  <td className="px-5 py-3 text-ink-soft">{row.target}</td>
                  <td className="px-5 py-3">{row.who}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="data-heading" className="flex flex-col gap-3">
        <SectionTitle>
          <span id="data-heading">내 데이터</span>
        </SectionTitle>
        <div className="sheet flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">전체 내보내기</p>
            <p className="text-sm text-ink-soft">경험, 지원서, 답변을 JSON 파일로 받아요. 받기 전에 한 번 더 본인 확인을 해요.</p>
          </div>
          <Button>
            <Download size={16} aria-hidden="true" />
            내보내기
          </Button>
        </div>
        <div className="flex flex-col gap-4 rounded-sheet border border-over/30 bg-sheet p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-over">탈퇴하고 모든 데이터 파기</p>
            <p className="text-sm text-ink-soft">키를 먼저 파기하므로 되돌릴 수 없어요. 필요한 글은 먼저 내보내 두세요.</p>
          </div>
          <Button variant="danger">탈퇴하기</Button>
        </div>
      </section>
    </div>
  );
}
