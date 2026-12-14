# 쿠버네티스로 intro 띄워 보기 (학습용)

지금 intro는 Docker 이미지(`intro-api`, `intro-web`)와 `infra/docker-compose.yml`로 띄웁니다.
이 안내서는 **같은 이미지를 그대로** 내 컴퓨터의 작은 쿠버네티스 클러스터에 올려 보면서 개념을 하나씩 익히는 순서입니다.
운영 배포용이 아니라 공부용입니다(맨 끝의 "운영과 다른 점" 참고).

구성 파일은 `infra/k8s/`에 있습니다.

```
infra/k8s/
├── kind-config.yaml          # kind 클러스터: 제어 노드 1 + 일하는 노드 1
├── base/                     # 어디서나 같은 본체
│   ├── postgres/             # StatefulSet + 디스크(PVC) + 첫 실행 스크립트
│   ├── api/                  # Deployment, Service, 마이그레이션 Job, HPA, PDB, 설정(config.env)
│   ├── web/                  # Deployment, Service, HPA, PDB
│   └── networkpolicy.yaml    # 기본 차단 → 필요한 길만 열기
└── overlays/
    ├── local/                # 네임스페이스, 이미지 태그, 비밀값(secret.env)
    └── gateway/              # local + Gateway API(포트 포워딩 없이 열기)
```

## 0. compose와 쿠버네티스 비교

| compose에서 | 쿠버네티스에서 | 파일 |
|---|---|---|
| `services.postgres` + `volumes.pgdata` | StatefulSet + PersistentVolumeClaim | `base/postgres/statefulset.yaml` |
| `postgres/init.sql` | ConfigMap으로 넣은 첫 실행 스크립트(비밀번호는 Secret에서) | `base/postgres/10-app-role.sh` |
| `services.migrate` (한 번 실행) | Job | `base/api/migrate-job.yaml` |
| `services.api` + `environment` | Deployment + ConfigMap + Secret | `base/api/deployment.yaml`, `config.env` |
| `depends_on: condition` | initContainer(마이그레이션 끝날 때까지 대기), 상태 검사(probe) | `base/api/deployment.yaml` |
| 서비스 이름으로 접속(`api:8000`) | Service(클러스터 DNS) | `base/*/service.yaml` |
| `ports: 127.0.0.1:3000:3000` | `kubectl port-forward` 또는 Gateway | `overlays/gateway/` |
| `infra/.env` | Secret(`secret.env`에서 생성, git 제외) | `overlays/local/` |
| 없음 | 자동 확장(HPA), 중단 예산(PDB), 네트워크 정책 | `base/*/hpa.yaml` 등 |

## 1. 준비물

- Docker(Docker Desktop, OrbStack, colima 등)
- `kubectl`, `kind` — macOS: `brew install kubectl kind`
- (6단계 Gateway를 해 볼 때) `cloud-provider-kind` — macOS: `brew install cloud-provider-kind`

다른 로컬 클러스터(k3d, OrbStack, Docker Desktop의 Kubernetes)도 됩니다. 차이는 9단계에 적었습니다.

## 2. 클러스터 만들기와 이미지 넣기

저장소 루트에서 실행합니다.

```bash
kind create cluster --config infra/k8s/kind-config.yaml   # 클러스터 이름: intro
kubectl get nodes                                          # intro-control-plane, intro-worker

# compose와 같은 이미지를 만듭니다(처음에는 Rust 엔진 빌드 때문에 몇 분 걸립니다)
docker build -f apps/api/Dockerfile -t intro-api:local .
docker build -f apps/web/Dockerfile -t intro-web:local .

# kind 노드 안에 이미지를 넣습니다(레지스트리에 올리지 않아도 됨)
kind load docker-image intro-api:local intro-web:local --name intro
```

웹 이미지는 빌드할 때 API 주소가 `http://api:8000`으로 정해집니다. 그래서 쿠버네티스의 API Service 이름도 `api`입니다.

## 3. 비밀값 만들기

```bash
cp infra/k8s/overlays/local/secret.env.example infra/k8s/overlays/local/secret.env
```

`secret.env`를 열어 두 값을 채웁니다(이 파일은 git에 올라가지 않습니다).

```bash
openssl rand -hex 32      # → DJANGO_SECRET_KEY
openssl rand -base64 32   # → INTRO_LOCAL_KEK(데이터 암호화 마스터키)
```

## 4. 올리기

```bash
kubectl apply -k infra/k8s/overlays/local
kubectl -n intro get pods -w        # Ctrl+C로 그만 보기
```

뜨는 순서(대략 1~2분):

1. `postgres-0`: 디스크를 붙이고 DB를 만든 뒤 `intro_app` 계정을 만듭니다.
2. `api-migrate-…`(Job): 캐시 테이블과 스키마를 만들고 `Completed`가 됩니다. DB가 아직이면 실패 후 다시 시도하므로,
   `Error` 상태인 `api-migrate-…` 파드가 1~2개 남는 것은 정상입니다(CI에서도 두 번 실패한 뒤 세 번째에 끝났습니다).
3. `api-…`: `Init:0/1` 동안 마이그레이션이 끝나길 기다렸다가 뜹니다.
4. `web-…`: 바로 뜹니다.

`kubectl apply`할 때 postgres에 대해 restricted 경고(`would violate PodSecurity "restricted"`)가 한 번 보이는 것은 정상입니다. postgres 이미지는 root로 시작해 폴더 권한을 맞춰야 해서 baseline까지만 지킵니다.

## 5. 열어 보기

```bash
kubectl -n intro port-forward svc/web 3000:3000
```

브라우저에서 http://localhost:3000. 요청 흐름은 브라우저 → web(Next.js) → api(Django) → postgres입니다.

## 6. Gateway API로 열기(선택)

Ingress를 받아 주던 ingress-nginx는 2026년 3월에 지원이 끝났습니다. 그래서 여기서는 그 뒤를 잇는 **Gateway API**를 씁니다.
kind에서는 `cloud-provider-kind`가 Gateway API의 CRD, `GatewayClass`(이름 `cloud-provider-kind`), 실제 프록시를 만들어 줍니다.

```bash
# 다른 터미널에서 켜 두기(macOS는 sudo 필요)
sudo cloud-provider-kind

kubectl apply -k infra/k8s/overlays/gateway
kubectl -n intro get gateway intro          # PROGRAMMED가 True, ADDRESS에 IP
```

- Linux: `ADDRESS`가 바로 닿습니다.
  `curl --resolve intro.localhost:80:<ADDRESS> http://intro.localhost/`
- macOS·Windows: Docker가 가상 머신 안에서 돌아 컨테이너 IP에 바로 닿지 않습니다.
  `sudo cloud-provider-kind --enable-lb-port-mapping`으로 켜면 프록시 포트가 내 컴퓨터에 열립니다.
  `docker ps`에서 `kindccm-…` 컨테이너의 `0.0.0.0:<포트>->80/tcp`를 찾아 http://intro.localhost:<포트> 로 엽니다.
  (안 되면 5단계 port-forward를 쓰세요.)

`intro.localhost`를 쓰는 이유: Django는 사용자가 연 주소(호스트)를 `DJANGO_ALLOWED_HOSTS`에 있는 것만 받습니다(`base/api/config.env`).

## 7. 파일 하나씩 읽기

- **Deployment와 롤링 업데이트**(`base/api/deployment.yaml`): `maxUnavailable: 0, maxSurge: 1` → 새 파드가 준비(ready)된 뒤에 옛 파드를 내립니다.
- **세 가지 상태 검사**: `startupProbe`(처음 뜰 때 넉넉히 기다림) → `readinessProbe`(실패하면 Service가 이 파드로 요청을 안 보냄) → `livenessProbe`(계속 실패하면 컨테이너를 다시 시작).
  Django는 모르는 호스트를 거부하므로 검사 요청에 `Host: localhost`를 붙였습니다.
- **initContainer**: `python manage.py migrate --check`가 통과할 때까지 기다립니다. 마이그레이션은 Job 하나만 돌려서, 파드 여러 개가 동시에 스키마를 바꾸지 않습니다.
- **ConfigMap·Secret**: 비밀이 아닌 설정은 `config.env` → ConfigMap, 비밀은 `secret.env` → Secret. kustomize가 이름 뒤에 내용 해시를 붙이므로, 값을 바꾸고 다시 apply하면 이름이 바뀌어 파드가 새로 뜹니다.
  api는 필요한 비밀 키 세 개만 받고, DB 관리자 비밀번호는 postgres만 받습니다.
- **StatefulSet + PVC**: `postgres-0`을 지워도 같은 디스크(`data-postgres-0`)를 다시 붙입니다.
- **requests·limits**: 스케줄러는 requests로 자리를 찾고, 메모리가 limit을 넘으면 컨테이너가 OOMKilled됩니다. HPA의 70%는 requests.cpu 기준입니다.
- **securityContext**: 비루트(uid 10001·1000), 권한 상승 금지, 모든 커널 권한 제거, 읽기 전용 루트(쓰기는 `/tmp`, `.next/cache` emptyDir만).
- **HPA**: 파드 수는 HPA가 정하므로 Deployment에 `replicas`를 쓰지 않았습니다(쓰면 apply할 때마다 HPA가 정한 수를 덮어씀).
- **PDB**: 노드를 비울 때도 api·web이 1개 이상 남게 합니다.
- **NetworkPolicy**: 기본 차단 후 web:3000(어디서나) → api:8000(web에서만) → postgres:5432(`intro/db-access: "true"` 표시가 있는 api·마이그레이션 파드에서만).
- **서비스 링크 끄기**(`enableServiceLinks: false`): 쿠버네티스는 같은 네임스페이스의 Service마다 `POSTGRES_PORT=tcp://10.x.x.x:5432` 같은 환경 변수를 파드에 자동으로 넣습니다.
  Django가 읽는 `POSTGRES_PORT`와 이름이 겹쳐 `failed to resolve host 'postgres': Servname not supported` 오류가 나므로 끄고, 서비스는 DNS 이름으로 찾습니다(이 구성을 처음 CI에서 돌렸을 때 실제로 난 오류입니다).
- **캐시**: api 파드가 여러 개라 요청 빈도 제한과 AI 사용량을 함께 세야 해서, 메모리 캐시 대신 DB 캐시 테이블을 씁니다(`DJANGO_CACHE_BACKEND`).

## 8. 실습

**1) 스스로 회복하기**
```bash
kubectl -n intro delete pod -l app.kubernetes.io/name=api --wait=false
kubectl -n intro get pods -w          # Deployment가 곧바로 새 파드를 만듭니다
```

**2) 데이터가 남는지**
```bash
kubectl -n intro delete pod postgres-0
kubectl -n intro get pvc               # data-postgres-0은 그대로
```
가입·이력서 저장을 해 둔 뒤 해 보면 다시 떠도 남아 있습니다.

**3) 설정 바꾸고 다시 배포**
`base/api/config.env`의 `DJANGO_LOG_LEVEL=DEBUG`로 바꾸고 `kubectl apply -k infra/k8s/overlays/local`.
`kubectl -n intro get configmap`에서 새 해시 이름이 생기고 api가 롤링 업데이트됩니다.

**4) 자동 확장(HPA)**
kind에는 지표 수집기(metrics-server)가 없어 먼저 설치합니다.
```bash
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
# kind 노드는 자체 서명 인증서라 이 옵션이 필요합니다(학습용 클러스터에서만)
kubectl -n kube-system patch deployment metrics-server --type=json \
  -p '[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
kubectl top pods -n intro              # 1분쯤 뒤 숫자가 나옵니다
kubectl -n intro get hpa -w
```
다른 터미널에서 부하를 겁니다. 이 파드에는 `app.kubernetes.io/name=web` 표시가 없어도 web:3000은 어디서나 열려 있습니다.
```bash
kubectl -n intro run load --rm -it --image=busybox:1.37 --restart=Never -- \
  sh -c 'while true; do wget -q -O /dev/null http://web:3000/; done'
```

**5) 새 버전 배포와 되돌리기**
```bash
docker build -f apps/web/Dockerfile -t intro-web:v2 . && kind load docker-image intro-web:v2 --name intro
kubectl -n intro set image deployment/web web=intro-web:v2
kubectl -n intro rollout status deployment/web
kubectl -n intro rollout history deployment/web
kubectl -n intro rollout undo deployment/web
```
GHCR에 올라간 버전(`ghcr.io/vagus3/intro-web:0.1.0` 등)을 쓰려면 `overlays/local/kustomization.yaml`의 `images`를 바꿉니다.
API 이미지를 바꿀 때는 마이그레이션 Job을 지우고 다시 apply합니다(Job은 내용을 바꿀 수 없음).
```bash
kubectl -n intro delete job api-migrate --ignore-not-found && kubectl apply -k infra/k8s/overlays/local
```

**6) 네트워크 정책 확인**
```bash
# 표시 없는 파드 → postgres: '막힘'이 나와야 정상(3초 뒤 시간 초과)
kubectl -n intro run probe --rm -i --image=busybox:1.37 --restart=Never -- \
  sh -c 'nc -w 3 postgres 5432 </dev/null && echo 열림 || echo 막힘'
# 표시를 붙이면 '열림'
kubectl -n intro run probe --rm -i --image=busybox:1.37 --restart=Never --labels=intro/db-access=true -- \
  sh -c 'nc -w 3 postgres 5432 </dev/null && echo 열림 || echo 막힘'
```

**7) 노드 비우기와 PDB**
```bash
kubectl drain intro-worker --ignore-daemonsets --delete-emptydir-data --timeout=60s
```
일하는 노드가 하나뿐이라 내쫓긴 파드가 갈 곳이 없고, PDB(최소 1개) 때문에 마지막 파드는 내쫓기지 않아 시간 초과로 멈춥니다. 확인한 뒤 되돌립니다.
```bash
kubectl uncordon intro-worker
```

## 9. 다른 로컬 클러스터

| | 이미지 넣기 | 밖에서 열기 |
|---|---|---|
| kind | `kind load docker-image …` | port-forward, Gateway(cloud-provider-kind) |
| k3d | `k3d image import intro-api:local intro-web:local -c <클러스터>` | port-forward |
| OrbStack·Docker Desktop | 내 Docker에서 빌드한 이미지를 바로 씀(넣는 단계 없음) | port-forward |

어느 쪽이든 `overlays/local`과 port-forward는 같습니다. Gateway는 그 클러스터에 Gateway API 구현을 설치하고 `overlays/gateway/gateway.yaml`의 `gatewayClassName`을 바꿔야 합니다.

## 10. 문제 해결

| 보이는 것 | 원인과 해결 |
|---|---|
| `ErrImagePull` / `ImagePullBackOff` (api·web) | 이미지를 클러스터에 안 넣음 → 2단계 `kind load docker-image` |
| api가 `Init:0/1`에서 안 넘어감 | 마이그레이션 Job 확인: `kubectl -n intro logs job/api-migrate` |
| Job 로그에 `password authentication failed` | DB를 만든 뒤 `POSTGRES_APP_PASSWORD`를 바꿈. 학습용이면 지우고 다시: `kubectl delete -k infra/k8s/overlays/local && kubectl -n intro delete pvc data-postgres-0` |
| api가 `CrashLoopBackOff`, `INTRO_LOCAL_KEK` 오류 | `secret.env`의 마스터키가 비었거나 형식이 틀림 → `openssl rand -base64 32` |
| 화면은 뜨는데 로그인·저장이 400 | 연 주소가 `DJANGO_ALLOWED_HOSTS`에 없음 → `localhost:3000`이나 `intro.localhost`로 열기 |
| Job 로그에 `Servname not supported for ai_socktype` | 서비스 링크 환경 변수(`POSTGRES_PORT=tcp://…`)가 설정을 덮음 → 파드에 `enableServiceLinks: false`(이미 넣어 둠) |
| `field is immutable` (Job) | 마이그레이션 Job을 지우고 다시 apply(8단계 5) |
| Gateway가 `PROGRAMMED False` | cloud-provider-kind가 켜져 있는지, `kubectl get gatewayclass` |

로그 보기: `kubectl -n intro logs deploy/api`, 이벤트: `kubectl -n intro get events --sort-by=.lastTimestamp`.

## 11. 정리

```bash
kind delete cluster --name intro
```

## 12. 운영과 다른 점

- 비밀값을 파일로 둡니다 → 운영은 External Secrets, Sealed Secrets, SOPS 같은 방식과 클라우드 비밀 관리자.
- 마스터키가 로컬 키입니다(`INTRO_ALLOW_LOCAL_KEK=1`) → 운영은 `INTRO_KEY_PROVIDER=aws-kms`.
- DB가 한 대입니다 → 운영은 관리형 DB나 오퍼레이터(백업·복제·장애 조치).
- HTTP입니다 → 운영은 TLS(인증서 관리)와 `DJANGO_SECURE_SSL_REDIRECT` 기본값.
- 캐시가 DB 테이블입니다 → 요청이 많으면 Redis 같은 공유 캐시.

## 자동 확인(CI)

`infra/k8s`를 바꾼 PR에서는 `.github/workflows/k8s.yml`이 돕니다(Actions 화면에서 직접 실행도 가능).

- kustomize로 펼친 YAML을 kubeconform으로 검사합니다(Gateway API는 CRD 스키마 목록으로 검사).
- 이미지를 빌드해 kind(제어 노드 1 + 일하는 노드 1)에 올리고, port-forward와 Gateway로 웹 → API까지 요청이 되는지 확인합니다.
  실패하면 파드 상태·이벤트·로그를 남깁니다.
