/**
 * 휴대폰 방문자인지 고른다. 랜딩 고정 무대가 처음 보여 줄 예시 화면(웹·폰)을 정하는 데만 쓴다.
 * 사용자가 버튼으로 고르면 그 선택이 우선이라, 판단이 틀려도 버튼 한 번이면 바뀐다. 순수 모듈이다(노드 테스트 대상).
 *
 * 화면 비율과 User-Agent는 쓰지 않는다.
 * - 비율: 세로로 긴 비율에는 세워 둔 모니터·좁게 줄인 PC 창도 들어가고, 가로로 돌린 휴대폰은 가로가 더 길다.
 * - User-Agent: 브라우저들이 내용을 줄이고 있고(아이패드 Safari는 Mac으로 알린다), 정적 내보내기라 서버에서 볼 수도 없다.
 *
 * 두 조건을 함께 본다.
 * 1. 주 입력이 터치: `(pointer: coarse)`. 휴대폰·태블릿은 참, 마우스·트랙패드를 쓰는 PC(터치 노트북 포함)는 거짓.
 * 2. 기기 화면(브라우저 창이 아님)의 짧은 쪽이 600 CSS px 미만: 휴대폰은 360~430, 태블릿은 아이패드 미니도 744.
 *    짧은 쪽을 보므로 가로로 돌려도 같다. PC 브라우저를 크게 확대하면 화면이 작게 계산되는데, 1번이 걸러 낸다.
 */
export const PHONE_POINTER_QUERY = "(pointer: coarse)";
export const PHONE_SHORT_SIDE = 600;

export type VisitorDevice = {
  coarsePointer: boolean;   // matchMedia(PHONE_POINTER_QUERY).matches
  screenWidth: number;      // screen.width (CSS px)
  screenHeight: number;     // screen.height (CSS px)
};

export function isPhoneVisitor({ coarsePointer, screenWidth, screenHeight }: VisitorDevice): boolean {
  const shortSide = Math.min(screenWidth, screenHeight);
  return coarsePointer && shortSide > 0 && shortSide < PHONE_SHORT_SIDE;
}
