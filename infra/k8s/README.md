# infra/k8s — 쿠버네티스 학습 구성

docker compose(`infra/docker-compose.yml`)와 같은 이미지로 intro를 로컬 쿠버네티스에 올려 보는 구성입니다.
순서와 실습은 [docs/k8s/README.md](../../docs/k8s/README.md)를 보세요.

```bash
kind create cluster --config infra/k8s/kind-config.yaml
docker build -f apps/api/Dockerfile -t intro-api:local . && docker build -f apps/web/Dockerfile -t intro-web:local .
kind load docker-image intro-api:local intro-web:local --name intro
cp infra/k8s/overlays/local/secret.env.example infra/k8s/overlays/local/secret.env   # 값 채우기
kubectl apply -k infra/k8s/overlays/local
kubectl -n intro port-forward svc/web 3000:3000   # http://localhost:3000
```
