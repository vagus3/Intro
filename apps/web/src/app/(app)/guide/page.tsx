import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "사용 가이드" };

// 실제로 이 순서대로 진행하므로 번호를 붙인다. id는 다른 화면에서 단계로 바로 연결할 때 쓴다.
const steps = [
  {
    id: "resume",
    title: "이력 원본 만들기",
    body: "인적 사항(이름·연락처·주소), 학교, 회사와 직무를 적고 내가 한 일과 그 결과를 나눠 기록하세요. 저장한 이력서는 다음 지원에서도 다시 쓸 수 있고, 로그인하면 다른 기기에서도 이어서 쓸 수 있어요.",
    example: ["내가 한 일", "배차 화면에 가상 스크롤 적용"],
    href: "/dashboard",
    link: "내 이력서 작성하기",
  },
  {
    id: "connect",
    title: "지원할 양식 연결하기",
    body: "PC Chrome에서 채용 사이트에 로그인하고 지원서 작성 화면을 여세요. Intro와 지원서 탭에서 연결 확장 아이콘을 차례로 누르세요. 여러 공고를 연결할 수 있어요.",
    example: ["경력형 양식", "회사명, 담당 업무, 주요 성과 칸"],
    href: "/apply-assist#connect",
    link: "양식 연결 방법 보기",
  },
  {
    id: "adjust",
    title: "문항에 맞게 다듬기",
    body: "경력이 여러 칸이면 업무와 성과를 나누고, 프로젝트 경험을 묻는 한 칸이면 두 내용을 합쳐요. ‘성과 먼저’를 선택하거나 제안 문장을 직접 고쳐 보세요.",
    example: ["프로젝트 경험", "성과를 먼저 쓰고 해결 방법 덧붙이기"],
    href: "/apply-assist#essay",
    link: "다른 양식으로 비교하기",
  },
  {
    id: "autofill",
    title: "지원서에 자동 작성하기",
    body: "내 이력서에서 공고를 고르고 ‘빈칸 자동 작성’을 누르세요. 이름, 지원 동기, 경험과 성과가 맞는 칸에 들어가요. 기존 답변은 ‘문항별 검토·수정’에서 고치고 채용 사이트에서 확인 후 제출하세요.",
    example: ["기존 답변 수정", "학교명은 유지하고 프로젝트 경험만 교체"],
    href: "/apply-assist#review",
    link: "자동 작성 체험하기",
  },
] as const;

export default function GuidePage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-12">
      <PageHeader
        title="사용 가이드"
        description="처음이라면 이 순서대로 해 보세요. 경력형과 자소서형 예시 양식으로 같은 경험이 서로 다른 입력칸에 어떻게 들어가는지 먼저 확인할 수 있어요."
      />

      <section aria-labelledby="steps-title">
        <h2 id="steps-title" className="text-xl font-semibold tracking-[-0.01em]">
          내 이력이 지원서에 들어가기까지
        </h2>
        <ol className="mt-4">
          {steps.map((step, i) => (
            <li
              key={step.id}
              id={step.id}
              className="grid scroll-mt-20 grid-cols-[2.25rem_minmax(0,1fr)] gap-4 border-t border-rule py-6"
            >
              <span
                className="grid size-9 place-items-center rounded-full bg-accent-wash font-semibold text-accent"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="mt-1.5 leading-7 text-ink-soft">{step.body}</p>
                <p className="mt-3 rounded-control bg-desk px-3.5 py-2.5 text-sm text-ink-soft">
                  <span className="font-medium text-ink">{step.example[0]}</span> {step.example[1]}
                </p>
                <Link href={step.href} className="text-action mt-2 inline-flex min-h-11 items-center px-1 font-semibold">
                  {step.link}
                </Link>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 rounded-sheet border border-rule bg-sheet p-5">
        <h2 id="faq-title" className="text-xl font-semibold tracking-[-0.01em]">
          자주 묻는 질문은 고객센터에서
        </h2>
        <p className="mt-2 leading-7 text-ink-soft">
          지원 범위, 저장 위치, 일본 채용, 계정과 탈퇴에 관한 질문을 고객센터에 모았어요. 검색해서 찾고, 답이 없으면 그 자리에서 문의를 남길 수 있어요.
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4">
          <Link href="/help#faq" className="text-action inline-flex min-h-11 items-center px-1 font-semibold">
            자주 묻는 질문 보기
          </Link>
          <Link href="/help#inquiry" className="text-action inline-flex min-h-11 items-center px-1 font-semibold">
            문의하기
          </Link>
        </div>
      </section>
    </div>
  );
}
