# Unmute

Windows와 macOS에서 영어 회의를 따라가는 로컬 브라우저 앱입니다. 영어 자막, 문맥에 맞는 한국어 표현 풀이, 바로 말할 수 있는 영어 질문을 함께 보여 줍니다.

## 시작하기

Node.js 22.18 이상과 데스크톱 Chrome 135 이상을 권장합니다. Windows에서는 **Unmute.cmd**를 더블 클릭하면 필요한 패키지를 확인하고 빌드한 뒤 Chrome을 엽니다. 실행 창은 회의 중 열어 두세요. 수동 실행도 가능합니다.

```sh
npm ci
npm run build
npm start
```

[http://127.0.0.1:1420](http://127.0.0.1:1420)을 엽니다. 개발 중에는 `npm run dev`를 사용하세요. 두 명령 모두 같은 포트를 사용합니다. 종료하려면 실행 창에서 Ctrl+C를 누르세요. 로컬 단일 사용자용입니다. 서버를 인터넷이나 사내망에 공개하지 마세요. 정적 파일만 배포하면 Google Cloud와 Windows 투명 창은 작동하지 않습니다.

1. 앱은 자막과 풀이, 질문이 비어 있는 **대기 중** 화면으로 열립니다. Google Cloud를 설정했다면 자동 인증이 끝나는 대로 **미팅 시작**을 누를 수 있습니다. 회의 참여자의 동의와 조직의 데이터 처리 정책을 먼저 확인하세요.
2. **탭 · 시스템 소리**를 선택하고 회의 탭을 지정한 뒤 **오디오 공유**를 켭니다. Zoom이나 Teams 데스크톱 앱은 브라우저가 시스템 오디오를 제공하는 경우 화면 전체를 선택합니다. 다른 앱 소리도 포함될 수 있어 회의 탭을 권장합니다. 화면 공유 권한이 필요하지만 영상 트랙은 비활성화하고 픽셀을 읽거나 보내지 않습니다. 공유할 소리가 없으면 중단합니다.
3. **마이크**는 대면 회의나 스피커 소리 입력용입니다. 탭과 마이크는 동시에 녹취하지 않습니다. **직접 입력**은 권한 없이 영어 문장을 넣어 볼 수 있습니다.
4. 최신 발화에 맞춰 두 보조 창이 자동으로 바뀝니다. 과거 문장을 누르면 해당 풀이와 질문을 고정합니다. **최신 자막**으로 돌아올 수 있습니다. 오른쪽 복사 버튼은 영어 질문만 복사합니다.
5. **일시 정지**는 오디오 트랙을 해제합니다. 중간 자막은 미확정으로 남고 계속할 때 공유 대상을 다시 선택합니다. 브라우저판은 녹음 파일이나 회의 이력을 자동 저장하지 않습니다. 새 미팅, 새로고침, 탭 종료 전에 **회의록 저장**으로 텍스트를 내보내세요.

## 창을 영상 위에 두기

- Windows에서 **항상 위에**는 Windows PowerShell과 WPF로 작은 창을 띄웁니다. 창을 끌어서 이동하고 오른쪽 아래에서 크기를 조절합니다. 설정에서 배경 불투명도를 10~100%로 바꿀 수 있습니다. 표시는 단방향이며 서버가 표준 입력으로 보내는 자막, 표현, 질문과 불투명도만 받습니다. 회사 정책으로 스크립트 실행이 제한되면 설정에서 브라우저 PIP 창을 선택하세요.
- macOS 브라우저 또는 Windows의 브라우저 모드에서는 [Document Picture-in-Picture](https://developer.chrome.com/docs/web-platform/document-picture-in-picture)를 사용합니다. 원래 탭을 열어 두세요. 항상 위에 표시할 수 있지만 다른 앱이 비치는 투명도는 웹 API로 제어할 수 없습니다. OS 전체 화면이나 화면 공유에서 숨김을 보장하지 않습니다. 내 화면을 발표할 때는 회의 도우미가 포함되지 않도록 발표 탭이나 창만 공유하세요.

## 엔진 선택과 비용

| 방식 | 처리 내용 | 제약 |
| --- | --- | --- |
| 브라우저 · 기본 사전 (프로젝트 미설정 시 기본값) | Chrome Web Speech가 선택한 오디오 트랙을 인식합니다. 내장 표현 사전과 질문 규칙은 브라우저에서 즉시 실행합니다. | Cloud 프로젝트가 필요 없습니다. 음성이 브라우저 제공자의 서버에 전송될 수 있습니다. 언어·서비스 지원과 연결 상태에 영향을 받고 사전에 없는 표현은 놓칠 수 있습니다. |
| Google Cloud · Gemini (프로젝트 설정 시 기본값) | Speech-to-Text V2의 global / en-US / long 모델이 중간 자막과 확정 자막을 반환합니다. 확정된 최근 발화 최대 6개를 Gemini 3.1 Flash-Lite에 보내 문맥에 맞는 표현과 질문을 한 번에 받습니다. | 결제·인증이 필요합니다. 오디오와 텍스트가 Google로 전송됩니다. 직접 입력은 텍스트만 전송합니다. global 처리가 조직 정책에 맞는지 확인하세요. |
| 기존 macOS 앱 | Apple SpeechTranscriber와 로컬 Qwen3 1.7B 모델로 음성을 인식하고 답변을 만듭니다. | 기존 2개 영역과 로컬 보관함을 유지합니다. 인식 도우미는 macOS 26 이상이 필요하고 최초 모델 다운로드는 약 1.84GB입니다. |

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

4. 앱을 열거나 새로고침하면 **Google Cloud · Gemini**를 자동으로 선택하고 저장된 Google 인증과 음성인식 클라이언트를 준비합니다. 시작 시에는 오디오 캡처, 음성 스트리밍, Gemini 생성 요청을 하지 않습니다. 녹색 표시는 인증 준비가 끝났다는 뜻이며 API 권한과 결제 상태는 실제 요청에서 확인됩니다. 인증에 실패하면 **다시 연결**하거나 **브라우저로 사용**을 선택하세요. 설정에서 브라우저로 바꾼 경우에도 다음 실행에는 Google Cloud를 다시 선택합니다. 먼저 직접 입력으로 Gemini를 시험하고, 짧은 테스트 탭으로 음성 인식을 확인하세요. 모델을 바꾸려면 같은 파일에 `UNMUTE_GEMINI_MODEL`을 지정합니다. 기본 모델은 [gemini-3.1-flash-lite](https://docs.cloud.google.com/gemini/platform/models/gemini/3-1-flash-lite)입니다.

인증은 Node 프로세스에서 [Application Default Credentials](https://docs.cloud.google.com/docs/authentication/set-up-adc-local-dev)를 사용합니다. 브라우저·소스·VITE_ 환경 변수에 키나 토큰을 넣지 마세요. 프로젝트 ID와 자격 증명은 별개입니다. 브라우저 모드로 돌아가려면 일시 정지 후 설정을 변경하세요.

## 개발 및 검증

```sh
npm run build
npm run test:meeting
npm run test:bridge
npm run test:web
```

브라우저 테스트는 설치된 Chrome으로 빌드 결과물을 1421번 포트에서 엽니다. 자동 테스트는 실제 Cloud 요금을 발생시키지 않도록 음성 인식 결과와 Gemini 응답을 모의 처리합니다. 실제 도입 전에는 동의를 받은 동일 음성으로 두 모드의 단어 오류율, 첫 중간 자막까지의 시간, 확정 후 풀이 지연, 질문의 적합도와 장시간 연결을 비교하세요. 특정 회의에서의 정확도나 지연을 보장하지 않습니다.

기존 Mac 앱은 Tauri와 Rust, macOS 개발 환경에서 `npm run tauri -- dev`로 실행합니다. 기존 저장된 기록은 브라우저 앱으로 복사하거나 외부 서비스에 전송하지 않습니다. 네이티브 테스트는 `cargo test --locked --manifest-path src-tauri/Cargo.toml`을 사용합니다.
