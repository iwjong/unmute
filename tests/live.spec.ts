import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Local ADC and .env.local must never turn an automated test into a paid request.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: false, ready: false, windows: false } }));
  await page.route('**/api/coach', r => r.abort());
});

test('startup authenticates automatically on every launch without capturing or sending content', async ({ page }) => {
  let connections = 0;
  const activity: string[] = [];
  page.on('websocket', ws => activity.push(ws.url()));
  page.on('request', req => { if (req.url().endsWith('/api/coach')) activity.push(req.url()); });
  await page.addInitScript(() => {
    Object.assign(window, { audioRequests: 0 });
    const capture = async () => { (window as any).audioRequests++; throw Error('unexpected capture'); };
    navigator.mediaDevices.getDisplayMedia = capture;
    navigator.mediaDevices.getUserMedia = capture;
  });
  await page.route('**/api/config', route => {
    connections++;
    return route.fulfill({ json: { cloud: true, ready: true, windows: true } });
  });
  await page.goto('/');
  for (let launch = 1; launch <= 2; launch++) {
    await expect(page.getByRole('status')).toHaveText('Google Cloud · Gemini');
    await expect(page.getByRole('button', { name: '미팅 시작' })).toBeEnabled();
    await expect(page.getByText('대기 중', { exact: true })).toBeVisible();
    await expect(page.getByText('00:00', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '회의록 저장' })).toBeDisabled();
    await expect(page.locator('.line, .term, .question')).toHaveCount(0);
    await expect(page.getByText(/예시/)).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).audioRequests)).toBe(0);
    expect(connections).toBe(launch);
    await page.getByRole('button', { name: '설정' }).click();
    await expect(page.getByLabel('음성 인식 및 풀이')).toHaveValue('google');
    if (launch === 1) {
      await page.getByLabel('음성 인식 및 풀이').selectOption('browser');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('status')).toContainText('브라우저');
      await page.reload();
    }
  }
  expect(activity).toEqual([]);
});

test('pending or failed authentication cannot silently start browser capture, retry recovers', async ({ page }) => {
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let attempts = 0;
  await page.route('**/api/config', async route => {
    if (++attempts === 1) await blocked;
    await route.fulfill({ json: { cloud: true, ready: attempts > 1, windows: false } });
  });
  await page.goto('/');
  const start = page.getByRole('button', { name: '미팅 시작' });
  await expect(start).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('연결 중');
  release();
  await expect(page.getByRole('alert')).toContainText('연결할 수 없습니다');
  await expect(start).toBeDisabled();
  await page.getByRole('button', { name: '다시 연결' }).click();
  await expect(page.getByRole('status')).toHaveText('Google Cloud · Gemini');
  await expect(start).toBeEnabled();
});

test('failed authentication allows an explicit switch to browser mode', async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: true, ready: false, windows: true } }));
  await page.goto('/');
  await page.getByRole('button', { name: '브라우저로 사용' }).click();
  await expect(page.getByRole('status')).toContainText('브라우저');
  await expect(page.getByRole('button', { name: '미팅 시작' })).toBeEnabled();
});

test('live guidance, pinning, resume, export and reset', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(3);
  await page.getByLabel('입력 방식').selectOption('text');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  const field = page.getByRole('textbox');
  const enter = async (value: string) => { await field.fill(value); await field.press('Enter'); };
  await enter('We need to push back the deadline.');
  await expect(page.getByText('예정된 일정을 뒤로 미루다')).toBeVisible();
  await page.getByRole('button', { name: /질문 복사 What would/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('timeline');
  await page.getByRole('button', { name: /We need/ }).click();
  await enter('Let us sign off on that.');
  await expect(page.getByText('예정된 일정을 뒤로 미루다')).toBeVisible();
  await page.getByRole('button', { name: '최신 자막' }).click();
  await expect(page.getByText('검토를 마치고 최종 승인하다')).toBeVisible();
  await page.getByRole('button', { name: '일시 정지' }).click();
  await page.getByRole('button', { name: '계속하기' }).click();
  await enter('We can follow up with engineering.');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '회의록 저장' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  const captions = Array.from(text.trimStart().matchAll(/^\d+:\d+  (.+)$/gm), match => match[1]);
  expect(captions).toEqual([
    'We need to push back the deadline.',
    'Let us sign off on that.',
    'We can follow up with engineering.',
  ]);
  await page.getByRole('button', { name: '새 미팅' }).click();
  await page.getByRole('button', { name: '취소' }).click();
  await expect(field).toBeVisible();
  await page.getByRole('button', { name: '새 미팅' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '새 미팅' }).click();
  await expect(page.locator('.line, .term, .question')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '미팅 시작' })).toBeEnabled();
  await expect(page.getByText('00:00', { exact: true })).toBeVisible();
});

test('share without audio releases the video and never falls back to mic', async ({ page }) => {
  await page.addInitScript(() => {
    const video = document.createElement('canvas').captureStream();
    navigator.mediaDevices.getDisplayMedia = async () => video;
    navigator.mediaDevices.getUserMedia = async () => { throw Error('mic'); };
    Object.assign(window, { video });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  await expect(page.getByRole('alert')).toContainText('오디오 공유');
  expect(await page.evaluate(() => (window as any).video.getTracks()[0].readyState)).toBe('ended');
});

test('browser speech track, partial and final, shared audio ending', async ({ page }) => {
  await page.addInitScript(() => {
    const audio = new AudioContext().createMediaStreamDestination().stream;
    navigator.mediaDevices.getDisplayMedia = async () => audio;
    class Speech {
      start(track: MediaStreamTrack) {
        if (track !== audio.getAudioTracks()[0]) throw Error();
        Object.assign(window, { speech: this, track });
        (this as any).onstart();
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Speech });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  await expect(page.getByText('실시간')).toBeVisible();
  async function speak(transcript: string, isFinal: boolean) {
    await page.evaluate(({ transcript, isFinal }) => (window as any).speech.onresult({
      resultIndex: 0, results: [{ isFinal, 0: { transcript } }],
    }), { transcript, isFinal });
  }
  await speak('We need to iron out', false);
  await expect(page.getByText('남아 있는 문제를 조율해 해결하다')).toBeVisible();
  await speak('We need to iron out the issue.', true);
  await expect(page.getByText(/We need to/)).toHaveCount(1);
  await speak('A closing thought', false);
  await page.evaluate(() => (window as any).track.dispatchEvent(new Event('ended')));
  await expect(page.getByRole('alert')).toContainText('공유가 종료');
  await expect(page.getByRole('button', { name: /미확정.*A closing thought/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '계속하기' })).toBeVisible();
});

test('Document PiP mirrors all panes and closes independently', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '항상 위에' }).click();
  await expect(page.getByRole('button', { name: '작은 창 닫기' })).toBeVisible();
  const content = () => page.evaluate(() => (window as any).documentPictureInPicture.window?.document.body.innerText);
  await expect.poll(content).toContain('영어 자막을 기다리고 있습니다.');
  await page.getByLabel('입력 방식').selectOption('text');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  const field = page.getByRole('textbox');
  await field.fill('Please follow up with the team.');
  await field.press('Enter');
  await field.fill('Can we push back the deadline?');
  await field.press('Enter');
  await expect.poll(content).toContain('What would the new timeline look like?');
  await page.getByRole('button', { name: /Please follow up/ }).click();
  await expect.poll(content).toContain('후속 조치');
  await page.getByRole('button', { name: '작은 창 닫기' }).click();
  await expect(page.getByRole('button', { name: '항상 위에' })).toBeVisible();
});

test('Cloud failure keeps fallback guidance and never uploads pre-switch content', async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: true, ready: true, windows: false } }));
  const calls: string[][] = [];
  await page.route('**/api/coach', r => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({ status: 502, json: {} });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByLabel('음성 인식 및 풀이').selectOption('browser');
  await page.keyboard.press('Escape');
  await page.getByLabel('입력 방식').selectOption('text');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  await page.getByRole('textbox').fill('Private note');
  await page.getByRole('textbox').press('Enter');
  await page.getByRole('button', { name: '일시 정지' }).click();
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByLabel('음성 인식 및 풀이').selectOption('google');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '계속하기' }).click();
  await page.getByRole('textbox').fill('We should circle back to this.');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText(/기본 풀이 사용 중/)).toBeVisible();
  await expect(page.getByText('나중에 다시 논의하다')).toBeVisible();
  expect(calls).toEqual([['We should circle back to this.']]);
});

test('Cloud audio worklet, mock STT and Gemini integration', async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: true, ready: true, windows: false } }));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const destination = ctx.createMediaStreamDestination();
      const oscillator = ctx.createOscillator();
      oscillator.connect(destination);
      oscillator.start();
      return destination.stream;
    };
  });
  let size = 0;
  await page.routeWebSocket('**/api/speech', ws => {
    ws.onMessage(data => {
      if (size) return;
      size = data.length;
      ws.send(JSON.stringify({ text: 'Can we defer the launch?', final: true }));
    });
    ws.send('{"ready":true}');
  });
  let sent: string[] = [];
  await page.route('**/api/coach', r => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { terms: [{ phrase: 'defer', meaning: '일정을 연기하다' }], questions: [] } });
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Google Cloud · Gemini');
  await page.getByLabel('입력 방식').selectOption('mic');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  await expect(page.getByText('일정을 연기하다')).toBeVisible();
  expect(size).toBe(3200);
  expect(sent).toEqual(['Can we defer the launch?']);
  await page.getByRole('button', { name: '일시 정지' }).click();
});

test('three panes fit the viewport and follow the last line after resize', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('입력 방식').selectOption('text');
  await page.getByRole('button', { name: '미팅 시작' }).click();
  const field = page.getByRole('textbox');
  for (let i = 1; i <= 10; i++) {
    await field.fill('Review item ' + i + ' with the project team.');
    await field.press('Enter');
  }
  for (const [width,height] of [[1440,900],[768,720],[390,844],[320,620]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: /Review item 10/ })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const heading of await page.getByRole('heading', { level: 2 }).all()) await expect(heading).toBeInViewport();
  }
});
