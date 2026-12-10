import { countries, sites } from "@/lib/job-sites";

export function SiteList() {
  return (
    <div className="site-list">
      <p className="site-list-title" id="site-list-title">채용 사이트 화면에서 바로 열 수 있어요</p>
      <dl aria-labelledby="site-list-title">
        {countries.map(country => (
          <div key={country.id}>
            <dt>{country.ko}</dt>
            {sites.filter(site => site.country === country.id).map(site => (
              <dd key={site.id}>{site.name}</dd>
            ))}
          </div>
        ))}
      </dl>
      <p className="site-list-note">목록에 없는 사이트도 지원서 탭에서 확장 아이콘을 누르면 연결돼요. 파일 첨부와 선택 상자는 직접 입력해요.</p>
    </div>
  );
}
