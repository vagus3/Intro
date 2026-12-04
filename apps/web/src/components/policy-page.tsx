"use client";
import Link from "next/link";
import { useCopy } from "./display-preferences";

type Section = [string,string,string,string];
const terms: Section[] = [
  ["서비스 이용","Using intro","intro 작업실에서 자기소개서 원본을 작성하고, 연결한 채용 사이트의 양식에 맞춰 입력할 내용을 준비할 수 있습니다.","Use the workspace to write a résumé and prepare entries for a connected hiring form."],
  ["작성한 내용과 이용 권한","Your content","작성한 글의 권리는 작성자에게 있습니다. 자신이 사용할 권리가 있는 자료를 입력하고, 본인이 접근 권한을 가진 지원서에만 연결해 주세요.","You retain the rights to what you write. Use material you have permission to use and connect only applications you are authorized to edit."],
  ["양식 입력과 제출","Filling and submitting","입력할 항목과 수정할 답변은 사용자가 선택합니다. 반영한 내용, 회사명, 분량을 채용 사이트에서 확인한 뒤 직접 제출해 주세요. 사이트의 입력 방식이 바뀌면 일부 항목은 수동 작성이 필요할 수 있습니다.","You choose which fields to fill or replace. Check the result, employer and length on the hiring site before submitting there. Changes to a site’s form may require manual entry."],
  ["계정과 탈퇴","Account and deletion","회원가입은 선택입니다. 이메일로 받은 코드, 패스키 또는 카카오·네이버·구글 계정으로 로그인할 수 있습니다. 계정 화면에서 언제든 탈퇴할 수 있고, 탈퇴 전에는 본인 확인을 거칩니다. 탈퇴하면 계정은 되살릴 수 없습니다.","Signing up is optional. Sign in with an emailed code, a passkey or a Kakao, Naver or Google account. You can delete your account at any time from the Account page after confirming it's you. Deleted accounts can't be restored."],
  ["원본 보관","Keeping your original","현재 작업실은 원본을 작성한 브라우저에 저장합니다. 기기를 바꾸거나 사이트 데이터를 삭제하기 전에 보관할 원본을 별도로 복사해 주세요.","The workspace saves your résumé in the browser where you write it. Keep a separate copy before switching devices or clearing site data."],
];
const privacy: Section[] = [
  ["저장하는 항목과 목적","What is saved and why","자기소개서 본문, 직접 입력한 이름·학교·회사·직무·업무·성과·지원 동기는 양식 작성을 위해 이 브라우저의 사이트 저장소에 보관합니다. 연락처·이메일·전공과 경험별 링크·첨부 파일도 이 브라우저에 보관합니다. 파일은 작업실에서 내려받을 수 있으며 채용 사이트에 첨부할 때는 직접 선택합니다. 언어·배경·알림·작성 환경 선택도 같은 브라우저에 저장합니다.","The workspace uses browser storage for your statement, optional résumé fields and preferences. Experience links and attached files also stay in this browser. You can download a file and choose it yourself when uploading to a hiring site."],
  ["푸시 알림","Push alerts","알림을 켜면 이 기기의 푸시 서비스 주소와 구독 암호화 키를 서버에 보관해 작업 완료 알림을 보냅니다. 알림 내용에는 작성한 글이 들어가지 않습니다. 알림을 끄거나 탈퇴하면 기기 정보를 바로 지웁니다. 알림은 Google·Mozilla·Apple·Microsoft의 푸시 서비스를 거쳐 전달됩니다.","If you turn on alerts, this device’s push service address and subscription keys are stored on our server so we can send completion alerts. Alert text never includes what you wrote. Turning alerts off or deleting your account removes them. Alerts are delivered through the Google, Mozilla, Apple or Microsoft push service."],
  ["회원 계정","Your account","회원가입하면 이메일 주소, 로그인 방식과 시각, 등록한 패스키의 이름과 공개키, 소셜 로그인을 쓴 경우 제공자가 알려준 계정 식별자와 이메일을 서버에 보관합니다. 로그인, 확인 코드 발송, 계정 보호에만 씁니다. 이력서와 첨부 파일은 로그인해도 서버로 보내지 않고 이 브라우저에만 저장합니다.","If you sign up, the server keeps your email address, how and when you signed in, your passkeys' names and public keys, and the account identifier and email from any social provider you use. They are used only for sign-in, verification codes and account protection. Your résumé and attachments stay in this browser even when you are signed in."],
  ["탈퇴","Deleting your account","탈퇴하면 계정과 로그인 정보, 패스키를 바로 지우고, 서버에 저장한 내용을 암호화한 내 키를 먼저 파기해 백업에서도 복구할 수 없게 합니다. 보안 감사 기록(무작위 회원 번호, 작업 종류와 시각, 접속 IP와 브라우저 정보)은 이메일이나 작성한 내용 없이 관련 법령이 정한 기간 동안 보관합니다. 탈퇴할 때 이 브라우저에 저장된 이력서와 첨부 파일도 함께 지울 수 있습니다.","Deleting your account removes it, your sign-in details and passkeys immediately, and destroys the key that encrypted your server data first so backups can't restore it. Security audit records (a random member number, action and time, IP address and browser) are kept without your email or writing for the period the law requires. You can also clear the résumé and files saved in this browser when you delete your account."],
  ["채용 사이트와 주고받는 내용","Sharing with a hiring site","연결 확장은 사용자가 지정한 지원서 탭에서 항목명, 입력 제한, 기존 답변을 읽어 작업실에 표시합니다. 사용자가 자동 작성을 누르면 선택한 지원서에서 이력과 일치하는 빈칸에 답변을 씁니다. 기존 답변은 문항별 검토에서 선택하면 수정합니다. 사이트가 입력 중인 답변을 자체적으로 저장할 수 있습니다.","The extension reads labels, limits and existing answers from the application tab you connect. When you request autofill, it writes answers to matching empty fields on the selected form. Existing answers can be replaced individually in review. The hiring site may save edits as you type."],
  ["보관 기간과 삭제","Retention and deletion","원본과 설정은 수정하거나 해당 사이트의 브라우저 데이터를 지울 때까지 남습니다. 원본을 바꾸려면 ‘내 자기소개서’에서 편집하세요. 브라우저 데이터를 지워도 외부 채용 사이트에 이미 입력한 내용은 해당 사이트에서 별도로 수정하거나 삭제해야 합니다.","Your résumé and preferences remain until edited or cleared in the browser’s site-data settings. Edit the original in My résumé. Manage entries already written to another site directly on that site."],
  ["접속과 문의","Site access and inquiries","페이지 제공에는 Vercel 호스팅을 사용합니다. 운영자에게 이메일로 문의하면 보낸 주소와 문의 내용이 메일로 전달됩니다. 개인정보 열람·수정·삭제에 관한 문의는 아래 주소로 받을 수 있습니다.","Vercel hosts these pages. If you email the operator, the sender address and message are delivered by email. Use the contact below for questions about access, corrections or deletion."],
];
export function PolicyPage({kind}: {kind:"privacy"|"terms"}) {
  const t = useCopy();
  const data = kind === "terms" ? terms : privacy;
  return <article className="workspace-page policy-page" lang={t("ko","en")}>
    <Link href="/settings/system" className="text-action">{t("시스템 설정으로","Back to system settings")}</Link>
    <header className="work-heading"><div><h1>{kind === "terms" ? t("이용약관","Terms of use") : t("개인정보처리방침","Privacy policy")}</h1>
      <p>{t("자기소개서 작업실 · 2026년 12월 4일 적용","Résumé workspace · Effective December 4, 2026")}</p></div></header>
    {data.map(([ko,en,body,translation]) => <section key={ko}><h2>{t(ko,en)}</h2><p>{t(body,translation)}</p></section>)}
    <section><h2>{t("운영 문의","Contact")}</h2><a className="text-action" href="mailto:b01038674869@gmail.com">b01038674869@gmail.com</a></section>
  </article>;
}
