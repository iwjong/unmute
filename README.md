# Unmute

Windows와 macOS의 Chrome에서 영어 자막, 문맥에 맞는 한국어 표현 풀이, 바로 말할 수 있는 영어 질문을 함께 보여 줍니다.

## 개인용 웹 서비스

배포된 개인 주소를 Chrome에서 열고 허용된 Google 계정으로 로그인합니다. Windows 실행 파일이나 Node.js 설치 없이 사용할 수 있습니다. **Start**를 누르기 전에 회의 참여자의 동의와 조직의 데이터 처리 정책을 확인하세요.

- 웹 버전은 Cloud Run에서 실행됩니다. Google IAP가 로그인을 처리하고 서버가 요청마다 서명된 사용자 정보와 소유자 계정을 검사합니다. 공개 GitHub 저장소에는 앱 소스만 포함합니다.
- 웹 표현장은 비공개 Cloud Storage에 저장됩니다. 여러 기기에서 같은 주소를 열면 표현을 공유합니다. 동시 저장 시에는 기존 파일의 세대 번호를 확인하고 변경 사항을 다시 적용합니다. 전체 자막은 탭을 닫기 전 **Save**로 직접 내보내세요.
- 로컬 앱에서 쓰던 표현은 **Phrasebook → Backup & import → Export JSON**으로 내보낸 후 웹에서 **Import JSON**으로 가져오세요. 로컬 Dropbox 폴더의 앱 생성 JSON도 선택할 수 있습니다. 같은 표현이나 이미 삭제한 항목은 건너뜁니다. 웹 버전은 기기의 Dropbox 폴더에 자동 접근하지 않습니다.
- 웹에서는 **Pop out**이 브라우저의 작은 창으로 열립니다. Windows 전용 투명 창은 로컬 실행에서 지원합니다. 탭 공유가 가능한 데스크톱 Chrome을 권장합니다.

## 로컬에서 시작하기

Node.js 22.18 이상과 데스크톱 Chrome 135 이상을 권장합니다. Windows에서는 **Unmute.cmd**를 더블 클릭하면 필요한 패키지를 확인하고 빌드한 뒤 Chrome을 엽니다. 실행 창은 회의 중 열어 두세요. 수동 실행도 가능합니다.

```sh
npm ci
npm run build
npm start
```

[http://127.0.0.1:1420](http://127.0.0.1:1420)을 엽니다. 개발 중에는 `npm run dev`를 사용하세요. 두 명령 모두 같은 포트를 사용합니다. 종료하려면 실행 창에서 Ctrl+C를 누르세요. 로컬 단일 사용자용입니다. 서버를 인터넷이나 사내망에 공개하지 마세요. 정적 파일만 배포하면 Google Cloud와 Windows 투명 창은 작동하지 않습니다.

1. 앱은 자막과 풀이, 질문이 비어 있는 **Ready** 화면으로 열립니다. Google Cloud를 설정했다면 자동 인증이 끝나는 대로 **Start**를 누를 수 있습니다. 회의 참여자의 동의와 조직의 데이터 처리 정책을 먼저 확인하세요.
2. **Tab / system**을 선택하고 회의 탭을 지정한 뒤 **오디오 공유**를 켭니다. Zoom이나 Teams 데스크톱 앱은 브라우저가 시스템 오디오를 제공하는 경우 화면 전체를 선택합니다. 다른 앱 소리도 포함될 수 있어 회의 탭을 권장합니다. 화면 공유 권한이 필요하지만 영상 트랙은 비활성화하고 픽셀을 읽거나 보내지 않습니다. 공유할 소리가 없으면 중단합니다.
3. **Microphone**은 대면 회의나 스피커 소리 입력용입니다. 탭과 마이크는 동시에 녹취하지 않습니다. **Text input**을 선택하면 권한 없이 영어 문장을 넣어 볼 수 있습니다.
4. 왼쪽부터 **Transcript**, **Key phrases**, **Questions** 순서로 표시됩니다. 좁은 창에서는 같은 순서로 위에서 아래로 배치됩니다. 과거 문장을 누르면 해당 풀이와 질문을 고정합니다. **Latest**를 누르면 최신 자막으로 돌아갑니다. 오른쪽 **Copy** 버튼은 영어 질문만 복사합니다.
5. **Pause**를 누르면 오디오 트랙이 해제됩니다. 중간 자막은 미확정으로 남고 계속할 때 공유 대상을 다시 선택합니다. 앱은 녹음 파일이나 전체 회의록을 자동 저장하지 않습니다. 새 미팅, 새로고침, 탭 종료 전에 **Save**를 눌러 회의록을 내보내세요.

상단 검정 헤더에서 **New meeting**, **Save**, **Pop out**, **Phrasebook**, **Settings**를 선택하세요. 좁은 창에서는 같은 기능이 헤더의 **More** 메뉴에 있습니다.

열 너비는 본문의 세로 경계선이나 Phrasebook 표의 제목 사이를 좌우로 드래그해 조절합니다. 경계선을 더블클릭하면 해당 화면의 모든 열이 기본 비율로 돌아갑니다. 키보드로는 Tab으로 경계선을 선택하고 좌우 방향키로 조절하거나 Enter로 초기화할 수 있습니다. 브라우저는 본문, 브라우저 팝업, Phrasebook의 비율을 각각 기억합니다. 열이 세로로 쌓이는 좁은 화면에서는 경계선이 숨겨집니다.

## 표현 복습

**Key phrases** 옆의 **Phrasebook**을 열면 영어 표현, 한국어 뜻, 유사 표현, 영어 예문을 모아 볼 수 있습니다. 확정 자막과 직접 입력한 문장에서 추출한 표현을 자동 저장합니다. 기본 사전은 준비된 예문을 사용하고, Gemini는 기존 분석 요청에서 별도의 학습용 예문을 함께 생성합니다. 대소문자와 공백만 다른 표현은 한 행으로 합칩니다.

- **Add phrase**에서 표현과 뜻을 입력하세요. 유사 표현은 쉼표로 구분해 8개까지 추가할 수 있습니다. 유사 표현과 예문은 선택 사항입니다. 회의를 시작하지 않아도 됩니다.
- **Edit**로 네 항목을 수정하고 **Save**로 저장합니다. **Cancel**이나 Esc를 누르면 변경을 취소합니다. 직접 저장한 내용은 이후 자동 분석이 덮어쓰지 않습니다. 다른 항목과 이름이 겹치면 저장 전에 알려 줍니다.
- **New meeting**은 표현장을 지우지 않습니다. **Settings → Auto-save key phrases**에서 자동 수집을 꺼도 수동 입력은 가능합니다. **Remove**로 삭제한 표현은 자동으로 다시 추가되지 않습니다. 다시 공부하려면 **Add phrase**로 등록하세요.
- 네 열 모두 검색할 수 있습니다. **Export CSV**는 검색 결과 전체를 내보냅니다. 모두 내보내려면 검색란을 비우세요.
- 표현장은 로컬 서버가 사용자 홈 폴더의 `.unmute/phrasebook.sqlite`에 기록합니다. Windows에서는 탐색기 주소창에 `%USERPROFILE%\.unmute`를 입력하세요. macOS에서는 `~/.unmute`를 여세요. 앱을 다시 빌드하거나 브라우저 데이터를 지워도 저장된 표현은 유지됩니다. 앱을 종료한 뒤 이 파일을 복사하면 다른 디스크에 백업할 수 있습니다.
- 이전 버전에서 업데이트할 때는 서버를 다시 시작한 다음, 기존에 사용하던 브라우저 프로필과 같은 주소로 앱을 한 번 여세요. 기존 표현을 자동으로 가져오며 파일 저장이 확인된 항목만 브라우저에서 지웁니다. 저장 오류가 뜨면 브라우저 데이터를 유지한 채 로컬 서버와 디스크 여유 공간을 확인하고 **Phrasebook**을 다시 여세요. 표현 목록이 정상적으로 보이는지 확인한 뒤 브라우저 데이터를 지우세요.
- 같은 컴퓨터의 같은 OS 사용자 계정에서 실행한 앱은 브라우저와 시크릿 모드에 관계없이 표현장 파일을 공유합니다. 자동 저장 설정은 브라우저별로 적용되며 사이트 데이터를 지우면 기본값인 켜짐으로 돌아갑니다. 공유 기기나 민감한 회의에서는 시작 전 설정을 확인하세요.

### 다른 PC에서 Dropbox로 복습하기

1. 각 PC에서 같은 Dropbox 계정으로 로그인하고, Dropbox 데스크톱 앱에서 `unmute` 폴더를 오프라인에서도 사용할 수 있도록 설정하세요. 경로는 기본적으로 사용자 홈의 `Dropbox/unmute`입니다.
2. 각 PC에서 이 버전의 앱을 실행하고 **Settings → Sync phrasebook with Dropbox**를 켜세요. Dropbox 위치가 다르면 해당 PC의 `.env.local`에 `UNMUTE_DROPBOX_DIR=C:/Users/USERNAME/Dropbox/unmute`처럼 실제 폴더의 전체 경로를 넣고 서버를 다시 시작하세요. 경로 지정 시 최초 기본값은 켜짐이며 이후 앱에서 선택한 설정이 우선합니다.
3. Dropbox 데스크톱 앱에서 동기화가 끝나면 **Phrasebook**을 다시 여세요. 앱 시작, 표현장 열기, 저장 시 변경 내용을 합칩니다. 같은 표현을 양쪽에서 오프라인으로 편집하면 두 PC의 시계 기준으로 나중에 저장한 수동 변경을 사용합니다. PC 시계의 자동 동기화를 권장합니다.

로컬 SQLite 파일은 각 PC에 유지합니다. Dropbox에는 PC별로 `phrasebook-….json` 파일을 쓰며 표현, 뜻, 유사 표현, 예문과 변경 시각, 기기 식별용 임의 값, 삭제된 표현의 키를 포함합니다. 전체 회의록과 오디오는 포함하지 않습니다. 파일은 앱에서 별도 암호화하지 않으므로 폴더 공유 범위를 확인하세요. 동기화를 끄면 이미 Dropbox에 저장된 파일은 유지됩니다. 폴더에 접근할 수 없으면 로컬에 저장하고 다음 동기화 때 다시 시도합니다.

## 창을 영상 위에 두기

- Windows에서 **Pop out**을 누르면 Windows PowerShell과 WPF로 작은 창을 띄웁니다. 창을 끌어서 이동하고 오른쪽 아래에서 크기를 조절합니다. **Settings**에서 배경 불투명도를 10~100%로 바꿀 수 있습니다. 표시는 단방향이며 서버가 표준 입력으로 보내는 자막, 표현, 질문과 불투명도만 받습니다. 회사 정책으로 스크립트 실행이 제한되면 **Settings**에서 **Browser PiP**를 선택하세요.
- macOS 브라우저 또는 Windows의 브라우저 모드에서는 [Document Picture-in-Picture](https://developer.chrome.com/docs/web-platform/document-picture-in-picture)를 사용합니다. 원래 탭을 열어 두세요. 항상 위에 표시할 수 있지만 다른 앱이 비치는 투명도는 웹 API로 제어할 수 없습니다. OS 전체 화면이나 화면 공유에서 숨김을 보장하지 않습니다. 내 화면을 발표할 때는 회의 도우미가 포함되지 않도록 발표 탭이나 창만 공유하세요.

## 엔진 선택과 비용

| 방식 | 처리 내용 | 제약 |
| --- | --- | --- |
| 브라우저 · 기본 사전 (프로젝트 미설정 시 기본값) | Chrome Web Speech가 선택한 오디오 트랙을 인식합니다. 내장 표현 사전과 질문 규칙은 브라우저에서 즉시 실행합니다. | Cloud 프로젝트가 필요 없습니다. 음성이 브라우저 제공자의 서버에 전송될 수 있습니다. 언어·서비스 지원과 연결 상태에 영향을 받고 사전에 없는 표현은 놓칠 수 있습니다. |
| Google Cloud · Gemini (프로젝트 설정 시 기본값) | Speech-to-Text V2의 global / en-US / long 모델이 중간 자막과 확정 자막을 반환합니다. 확정된 최근 발화 최대 6개를 Gemini 3.1 Flash-Lite에 보내 문맥에 맞는 표현과 질문을 한 번에 받습니다. | 결제·인증이 필요합니다. 오디오와 텍스트가 Google로 전송됩니다. 직접 입력은 텍스트만 전송합니다. global 처리가 조직 정책에 맞는지 확인하세요. |

[Google Meet Media API](https://developers.google.com/workspace/meet/release-notes)는 2027년 1월 15일 종료 예정입니다. 회의 플랫폼별 연동 대신 [브라우저 오디오 공유](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)를 사용합니다. [Cloud Translation](https://docs.cloud.google.com/translate/docs/translate-text)은 원문 번역에 적합합니다. 필요한 표현만 추려 질문까지 만드는 작업에는 Gemini의 구조화 출력을 쓰므로 별도 번역 요청을 보내지 않습니다.

[Speech-to-Text V2 표준 단가](https://cloud.google.com/speech-to-text/pricing) 첫 구간은 단일 채널 분당 US$0.016, 60분 약 US$0.96입니다. Gemini 입력·출력 토큰 비용, 세금 등은 별도입니다. [스트리밍 제한](https://docs.cloud.google.com/speech-to-text/docs/quotas)에 맞춰 16 kHz 모노 PCM을 100ms 단위로 전송하고 약 265초마다 스트림을 교체합니다. 경계의 단어 누락, 지연, 인식 오류가 발생할 수 있습니다. Gemini 요청은 한 번에 하나만 실행하며 밀린 경우 최신 문맥을 우선합니다. 실패하면 기본 풀이를 유지합니다. STT 연결이 실패하면 자동으로 다른 사업자에게 음성을 넘기지 않고 중단합니다.

## Google Cloud 연결 (선택)

Google Workspace Business 로그인만으로 Cloud API 사용 권한이나 결제 한도가 생기지는 않습니다. 회사 계정 사용이 허용된 프로젝트와 결제 계정, 관리자 정책을 확인하세요. 앱은 특정 메일 주소를 코드에 저장하지 않습니다.

1. 관리자가 결제가 연결된 Google Cloud 프로젝트에 `speech.googleapis.com`과 `aiplatform.googleapis.com`을 활성화합니다. 실행 계정에는 [Speech Client](https://docs.cloud.google.com/iam/docs/roles-permissions/speech), [Vertex AI / Agent Platform User](https://docs.cloud.google.com/gemini/platform/models/start) 및 [Service Usage Consumer](https://docs.cloud.google.com/docs/quotas/set-quota-project) 또는 동등한 권한이 필요합니다.
2. [Google Cloud CLI](https://cloud.google.com/sdk/docs/install)를 설치한 뒤 다음 명령으로 브라우저에서 회사 계정을 선택합니다. 기존 로컬 ADC를 쓰고 있다면 로그인 전에 다른 프로젝트에 미칠 영향을 확인하세요.

```sh
gcloud auth application-default login
gcloud auth application-default set-quota-project YOUR_PROJECT_ID
```

3. 프로젝트 루트의 Git 제외 파일 `.env.local`에 아래 한 줄을 넣고 서버를 다시 시작합니다.

```ini
GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID
```

4. 앱을 열거나 새로고침하면 **Google Cloud + Gemini**를 자동으로 선택하고 저장된 Google 인증과 음성인식 클라이언트를 준비합니다. 시작 시에는 오디오 캡처, 음성 스트리밍, Gemini 생성 요청을 하지 않습니다. **Google Cloud + Gemini**와 **Ready**가 함께 표시되면 인증 준비가 끝난 상태이며 API 권한과 결제 상태는 실제 요청에서 확인됩니다. 인증에 실패하면 **Retry**를 누르거나 **Use browser**를 선택하세요. 설정에서 브라우저로 바꾼 경우에도 다음 실행에는 Google Cloud를 다시 선택합니다. 먼저 직접 입력으로 Gemini를 시험하고, 짧은 테스트 탭으로 음성 인식을 확인하세요. 모델을 바꾸려면 같은 파일에 `UNMUTE_GEMINI_MODEL`을 지정합니다. 기본 모델은 [gemini-3.1-flash-lite](https://docs.cloud.google.com/gemini/platform/models/gemini/3-1-flash-lite)입니다.

인증은 Node 프로세스에서 [Application Default Credentials](https://docs.cloud.google.com/docs/authentication/set-up-adc-local-dev)를 사용합니다. 브라우저·소스·VITE_ 환경 변수에 키나 토큰을 넣지 마세요. 프로젝트 ID와 자격 증명은 별개입니다. 브라우저 모드로 돌아가려면 일시 정지 후 설정을 변경하세요.

## 웹 배포 및 운영

프로덕션은 `Dockerfile`로 프런트엔드와 Node.js 서버를 함께 빌드합니다. `cloudbuild.yaml`의 `_IMAGE`에 Artifact Registry 이미지 경로를 지정합니다. GitHub Actions는 테스트를 실행하며 운영 배포는 별도로 진행합니다. 정적 파일만 올리는 GitHub Pages에서는 개인 API를 제공할 수 없습니다.

1. Cloud Run 서비스에서 IAP를 활성화하고 익명 호출을 차단합니다. 해당 서비스에만 IAP 서비스 에이전트의 호출 권한과 소유자 한 명의 IAP 접근 권한을 부여하세요.
2. 런타임 전용 서비스 계정에 Speech Client, Vertex AI User, Service Usage Consumer와 전용 비공개 버킷의 Storage Object User 권한을 부여합니다. 빌드 계정과 실행 계정을 분리합니다.
3. Cloud Run 환경 변수에 `GOOGLE_CLOUD_PROJECT`, `UNMUTE_OWNER`(로그인 이메일), `IAP_AUDIENCE`(`/projects/PROJECT_NUMBER/locations/REGION/services/SERVICE_NAME`), `STUDY_BUCKET`(버킷 이름)을 설정합니다. 모델을 선택하려면 `UNMUTE_GEMINI_MODEL`을 지정합니다. 인증 파일과 로컬 환경 파일을 이미지에 포함하지 마세요.
4. 스트리밍을 위해 요청 제한 시간을 3600초로 설정합니다. 연결이 종료되면 **Resume**을 누르고 공유 대상을 다시 선택하세요. 배포 후 비로그인 요청이 로그인 화면으로 이동하는지, 인증 없는 API 접근이 거부되는지 확인하세요.

## 개발 및 검증

```sh
npm test
```

브라우저 테스트는 설치된 Chrome으로 빌드 결과물을 1421번 포트에서 엽니다. 자동 테스트는 실제 Cloud 요금을 발생시키지 않도록 음성 인식 결과와 Gemini 응답을 모의 처리합니다. 실제 도입 전에는 동의를 받은 동일 음성으로 두 모드의 단어 오류율, 첫 중간 자막까지의 시간, 확정 후 풀이 지연, 질문의 적합도와 장시간 연결을 비교하세요. 특정 회의에서의 정확도나 지연을 보장하지 않습니다.

Windows의 오디오 장치를 점검하는 독립 도구는 `tools/windows-audio-diag`에 있습니다. 브라우저 앱은 이 도구 없이 실행됩니다. 진단 도구를 테스트할 때만 Windows에서 Rust를 설치하고 `cargo test --locked --manifest-path tools/windows-audio-diag/Cargo.toml`을 실행하세요.
