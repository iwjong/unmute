# Unmute 설정과 배포

[사용 방법](../README.md)

## 로컬 실행

웹 버전은 Chrome에서 배포 주소를 열면 됩니다. 로컬에서 개발할 때는 Node.js 22.18 이상과 데스크톱 Chrome 135 이상을 권장합니다.

저장소 루트에서 `npm ci`로 패키지를 설치한 뒤 `npm run dev`로 실행합니다. 빌드 결과를 확인하려면 `npm run build` 후 `npm start`를 사용하세요. 두 서버 모두 `127.0.0.1:1420`을 사용하므로 하나만 실행하세요. 로컬 서버는 외부에 공개하지 마세요.

## Google Cloud 연결

로컬에서 프로젝트를 지정하지 않으면 Chrome 음성 인식과 내장 사전을 사용합니다. 음성이 브라우저 제공자의 서버로 전송될 수 있습니다. 문맥에 맞는 풀이와 질문을 받으려면 다음과 같이 설정하세요.

1. 결제가 연결된 프로젝트에서 `speech.googleapis.com`과 `aiplatform.googleapis.com`을 활성화합니다. 실행 계정에 Speech Client, Vertex AI User, Service Usage Consumer 권한을 부여합니다.
2. [Google Cloud CLI](https://cloud.google.com/sdk/docs/install)를 설치하고 아래 명령을 실행합니다. 기존 애플리케이션 기본 인증 정보가 바뀌면 다른 로컬 프로젝트에도 영향을 줄 수 있습니다.

```sh
gcloud auth application-default login
gcloud auth application-default set-quota-project YOUR_PROJECT_ID
```

3. 저장소 루트의 `.env.local`에 `GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID`를 추가하고 서버를 다시 시작합니다. 모델은 `UNMUTE_GEMINI_MODEL`로 변경할 수 있습니다. 키나 토큰을 소스 또는 `VITE_` 환경 변수에 넣지 마세요.
4. **Settings → Speech and guidance**에서 선택한 서비스를 확인합니다. **Ready**는 연결 준비가 끝났다는 뜻입니다. 실제 API 권한과 결제 상태는 **Text input**과 짧은 테스트 음성으로 확인하세요.

Google Cloud 모드에서는 Speech-to-Text가 음성을 인식하고, Gemini가 최근 확정된 발화 최대 6개를 분석합니다. 직접 입력한 경우 텍스트만 전송합니다. 비용과 조직의 데이터 처리 정책을 확인하세요.

## 표현장 저장과 이전

- **웹**에서는 비공개 Cloud Storage 버킷에 저장합니다. 로컬 표현장은 **Phrasebook → Backup & import → Export JSON**으로 내보낸 뒤 웹에서 **Import JSON**으로 가져옵니다. 기존 항목과 삭제한 항목은 건너뜁니다.
- **로컬**에서는 사용자 홈 폴더의 `.unmute/phrasebook.sqlite`에 저장합니다. 백업할 때는 앱을 종료한 뒤 파일을 복사하세요.
- **Dropbox**를 쓰려면 각 PC에서 같은 계정의 데스크톱 앱을 실행하고 **Settings → Sync phrasebook with Dropbox**를 켭니다. 기본 폴더는 `~/Dropbox/unmute`입니다. 다른 경로는 `.env.local`의 `UNMUTE_DROPBOX_DIR`에 지정하세요. 기기별 JSON 파일은 별도로 암호화하지 않으므로 공유 범위를 확인하세요. 웹 앱은 로컬 Dropbox 폴더에 접근하지 않습니다.

## 개인용 웹 배포

1. `Dockerfile`로 프런트엔드와 Node.js 서버를 함께 빌드합니다. Cloud Build 사용 시 `cloudbuild.yaml`의 `_IMAGE`에 Artifact Registry 이미지 경로를 지정합니다.
2. Cloud Run에서 IAP를 활성화하고 익명 호출을 차단합니다. IAP 서비스 에이전트에 해당 서비스 호출 권한을, 소유자에게만 IAP 접근 권한을 부여합니다.
3. 빌드 계정과 실행 계정을 분리합니다. 실행 계정에 위 API 권한과 전용 비공개 버킷의 Storage Object User 권한을 부여합니다.
4. 환경 변수에 `GOOGLE_CLOUD_PROJECT`, `UNMUTE_OWNER`(로그인 이메일), `IAP_AUDIENCE`(`/projects/PROJECT_NUMBER/locations/REGION/services/SERVICE_NAME`), `STUDY_BUCKET`(버킷 이름)을 설정합니다. 로컬 인증 파일은 이미지에서 제외합니다.
5. 스트리밍을 위해 요청 제한 시간을 3600초로 설정합니다. 배포 후 비로그인 방문자는 로그인 화면으로 이동하고 인증 없는 API 요청은 거부되는지 확인합니다.

## 테스트

저장소 루트에서 `npm test`를 실행합니다. 브라우저 테스트는 설치된 Chrome과 1421번 포트를 사용하며, 음성 인식과 Gemini 응답은 모의 처리합니다. GitHub Actions는 테스트만 실행합니다. 운영 배포는 별도입니다.
