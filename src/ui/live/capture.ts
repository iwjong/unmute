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
      return fail('Use Chrome 135 or newer, or choose Google Cloud in Settings.');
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
      fail(e.error === 'not-allowed' ? 'Allow speech recognition in your browser and try again.' :
        'Speech recognition failed (' + e.error + '). Check your connection or choose another input.');
    };
    function start() {
      if (stopped) return;
      try { recognition.start(track); }
      catch { fail('This audio source is unavailable. Try Chrome.'); }
    }
    recognition.onend = () => {
      if (stopped) return;
      if (++retries > 4) return fail('No speech detected. Check the meeting audio and try again.');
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
    timer = window.setTimeout(() => fail('Google Cloud timed out. Check your connection and try again.'), 15000);
    connection.onclose = () => fail('Google Cloud disconnected. Check your project, credentials and Speech-to-Text API.');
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
      if (connection.bufferedAmount > 64000) return fail('Audio streaming stalled. Check your connection and restart.');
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
      if (!track) return fail('No audio shared. Select the meeting tab and turn on audio sharing.');
      // No pixels are read or transmitted.
      stream.getVideoTracks().forEach(t => { t.enabled = false; });
      stream.getTracks().forEach(t => t.onended = () => fail('Audio sharing ended. Restart to share again.'));
      if (cloud) await googleSpeech(track);
      else browserSpeech(track);
    } catch (error) {
      fail(error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'No audio selected. Try again and allow access.' : 'Audio unavailable. Check your device and browser permissions.');
    }
  }
  void begin();
  return stop;
}
