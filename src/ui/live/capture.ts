export type Source = 'share' | 'mic' | 'text';
type Events = {
  ready(): void;
  result(text: string, final: boolean): void;
  error(message: string): void;
};

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(track: MediaStreamTrack): void;
  abort(): void;
  onstart(): void;
  onend(): void;
  onerror(e: { error: string }): void;
  onresult(e: { resultIndex: number; results: SpeechRecognitionResultList }): void;
};

export function socket(path: string) {
  return new WebSocket(new URL(path, location.origin.replace(/^http/, 'ws')));
}

export function capture(source: Source, cloud: boolean, events: Events) {
  let stream: MediaStream | undefined, context: AudioContext | undefined;
  let recognizer: Recognition | undefined, ws: WebSocket | undefined;
  let stopped = false, timer = 0, retries = 0;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach(t => t.stop());
    recognizer?.abort();
    ws?.close();
    void context?.close();
  }
  function fail(message: string) {
    if (stopped) return;
    stop();
    events.error(message);
  }
  function browserSpeech(track: MediaStreamTrack) {
    const api = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Speech = api.SpeechRecognition ?? api.webkitSpeechRecognition;
    // Older implementations ignore the track argument and may open the default mic.
    if (!Speech || Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) < 135) {
      return fail('음성 트랙 인식에는 Chrome 135 이상 또는 Google Cloud가 필요합니다.');
    }
    const recognition = recognizer = new Speech();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onstart = () => { if (!stopped) events.ready(); };
    recognition.onresult = e => {
      if (stopped) return;
      retries = 0;
      const interim = [];
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const text = result[0].transcript.trim();
        if (result.isFinal && text) events.result(text, true);
        else interim.push(text);
      }
      if (interim.length) events.result(interim.join(' '), false);
    };
    recognition.onerror = e => {
      if (e.error === 'no-speech') return;
      fail(e.error === 'not-allowed' ? '브라우저의 음성 인식 권한을 확인하세요.' :
        '브라우저 음성 인식 오류 (' + e.error + '). Chrome 연결을 확인하거나 다른 입력을 선택하세요.');
    };
    function start() {
      if (stopped) return;
      try { recognition.start(track); }
      catch { fail('이 브라우저에서 선택한 오디오를 인식할 수 없습니다. Chrome을 사용하세요.'); }
    }
    recognition.onend = () => {
      if (stopped) return;
      if (++retries > 4) return fail('소리를 인식하지 못했습니다. 회의 오디오를 확인하고 다시 시작하세요.');
      timer = window.setTimeout(start, 350);
    };
    start();
  }
  async function googleSpeech(track: MediaStreamTrack) {
    const ctx = context = new AudioContext({ sampleRate: 16000 });
    await Promise.all([ctx.resume(), ctx.audioWorklet.addModule('/pcm.js')]);
    if (stopped) return;
    const input = ctx.createMediaStreamSource(new MediaStream([track]));
    const pcm = new AudioWorkletNode(ctx, 'mono-pcm', { channelCount: 1, channelCountMode: 'explicit' });
    const connection = ws = socket('/api/speech');
    timer = window.setTimeout(() => fail('Google Cloud 연결 시간이 초과되었습니다.'), 15000);
    connection.onclose = () => fail('Google 음성 인식 연결이 끊겼습니다. 프로젝트, 인증 및 Speech-to-Text API를 확인하세요.');
    connection.onmessage = ({ data }) => {
      if (stopped) return;
      const message = JSON.parse(data);
      if (message.ready) {
        clearTimeout(timer);
        input.connect(pcm);
        pcm.connect(ctx.destination); // Worklet output is silent.
        events.ready();
      } else if (message.text) events.result(message.text, message.final);
    };
    pcm.port.onmessage = ({ data }) => {
      if (stopped || connection.readyState !== WebSocket.OPEN) return;
      if (connection.bufferedAmount > 64000) return fail('오디오 전송이 지연되어 중지했습니다. 다시 시작하세요.');
      connection.send(data);
    };
  }
  async function begin() {
    try {
      stream = source === 'share'
        ? await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
            systemAudio: 'include', selfBrowserSurface: 'exclude',
          } as DisplayMediaStreamOptions)
        : await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stopped) return stream.getTracks().forEach(t => t.stop());
      const track = stream.getAudioTracks()[0];
      if (!track) return fail('소리가 공유되지 않았습니다. 회의 탭을 선택하고 오디오 공유를 켜세요.');
      // No pixels are read or transmitted.
      stream.getVideoTracks().forEach(t => { t.enabled = false; });
      stream.getTracks().forEach(t => t.onended = () => fail('오디오 공유가 종료되었습니다.'));
      if (cloud) await googleSpeech(track);
      else browserSpeech(track);
    } catch (error) {
      fail(error instanceof DOMException && error.name === 'NotAllowedError'
        ? '오디오 선택이 취소되었거나 권한이 없습니다.' : '오디오를 열 수 없습니다. 장치와 브라우저 권한을 확인하세요.');
    }
  }
  void begin();
  return stop;
}
