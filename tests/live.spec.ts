import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile, rm } from 'node:fs/promises';

// Local ADC and .env.local must never turn an automated test into a paid request.
test.beforeEach(async ({ page }) => {
  // Only the preview server started by Playwright uses this disposable database.
  await rm('artifacts/playwright/phrasebook.sqlite', { force: true });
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
    await expect(page.getByRole('status')).toHaveText('Google Cloud + Gemini');
    await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
    await expect(page.getByText('Ready', { exact: true })).toBeVisible();
    await expect(page.getByText('00:00', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(page.locator('.line, .term, .question')).toHaveCount(0);
    await expect(page.getByText(/Example/)).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).audioRequests)).toBe(0);
    expect(connections).toBe(launch);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Speech and guidance')).toHaveValue('google');
    if (launch === 1) {
      await page.getByLabel('Speech and guidance').selectOption('browser');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('status')).toContainText('Browser');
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
  const start = page.getByRole('button', { name: 'Start' });
  await expect(start).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Connecting');
  release();
  await expect(page.getByRole('alert')).toContainText('Could not connect');
  await expect(start).toBeDisabled();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('status')).toHaveText('Google Cloud + Gemini');
  await expect(start).toBeEnabled();
});

test('failed authentication allows an explicit switch to browser mode', async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: true, ready: false, windows: true } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Use browser' }).click();
  await expect(page.getByRole('status')).toContainText('Browser');
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
});

test('live guidance, pinning, resume, export and reset', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(3);
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByRole('textbox');
  const enter = async (value: string) => { await field.fill(value); await field.press('Enter'); };
  await enter('We need to push back the deadline.');
  await expect(page.getByText('예정된 일정을 뒤로 미루다')).toBeVisible();
  await page.getByRole('button', { name: /Copy question What would/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('timeline');
  await page.getByRole('button', { name: /We need/ }).click();
  await enter('Let us sign off on that.');
  await expect(page.getByText('예정된 일정을 뒤로 미루다')).toBeVisible();
  await page.getByRole('button', { name: 'Latest' }).click();
  await expect(page.getByText('검토를 마치고 최종 승인하다')).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await enter('We can follow up with engineering.');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  const captions = Array.from(text.trimStart().matchAll(/^\d+:\d+  (.+)$/gm), match => match[1]);
  expect(captions).toEqual([
    'We need to push back the deadline.',
    'Let us sign off on that.',
    'We can follow up with engineering.',
  ]);
  await page.getByRole('button', { name: 'New meeting' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(field).toBeVisible();
  await page.getByRole('button', { name: 'New meeting' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'New meeting' }).click();
  await expect(page.locator('.line, .term, .question')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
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
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('alert')).toContainText('audio sharing');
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
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('Live')).toBeVisible();
  async function speak(transcript: string, isFinal: boolean) {
    await page.evaluate(({ transcript, isFinal }) => (window as any).speech.onresult({
      resultIndex: 0, results: [{ isFinal, 0: { transcript } }],
    }), { transcript, isFinal });
  }
  await speak('We need to iron out', false);
  await expect(page.getByText('남아 있는 문제를 조율해 해결하다')).toBeVisible();
  await speak('We need to iron out the issue.', true);
  await expect(page.getByText(/We need to/)).toHaveCount(1);
  await speak('A closing thought about the deadline', false);
  await page.evaluate(() => (window as any).track.dispatchEvent(new Event('ended')));
  await expect(page.getByRole('alert')).toContainText('Audio sharing ended');
  await expect(page.getByRole('button', { name: /Unconfirmed.*A closing thought/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('rowheader')).toHaveText('iron out');
});

test('Document PiP mirrors all panes and closes independently', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Pop out' }).click();
  await expect(page.getByRole('button', { name: 'Close pop-out' })).toBeVisible();
  const content = () => page.evaluate(() => (window as any).documentPictureInPicture.window?.document.body.innerText);
  await expect.poll(content).toContain('Waiting for speech…');
  expect(await page.evaluate(() => {
    const pip = (window as any).documentPictureInPicture.window;
    return pip.getComputedStyle(pip.document.querySelector('.mini')).display;
  })).toBe('grid');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByRole('textbox');
  await field.fill('Please follow up with the team.');
  await field.press('Enter');
  await field.fill('Can we push back the deadline?');
  await field.press('Enter');
  await expect.poll(content).toContain('What would the new timeline look like?');
  await page.getByRole('button', { name: /Please follow up/ }).click();
  await expect.poll(content).toContain('후속 조치');
  await page.getByRole('button', { name: 'Close pop-out' }).click();
  await expect(page.getByRole('button', { name: 'Pop out' })).toBeVisible();
});

test('Cloud failure keeps fallback guidance and never uploads pre-switch content', async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: true, ready: true, windows: false } }));
  const calls: string[][] = [];
  await page.route('**/api/coach', r => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({ status: 502, json: {} });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Speech and guidance').selectOption('browser');
  await page.keyboard.press('Escape');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('textbox').fill('Private note');
  await page.getByRole('textbox').press('Enter');
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Speech and guidance').selectOption('google');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByRole('textbox').fill('We should circle back to this.');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText(/Using built-in guidance/)).toBeVisible();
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
    return r.fulfill({ json: { terms: [{ phrase: 'defer', meaning: '일정을 연기하다',
      similar: ['delay', 'postpone'], example: 'We can defer the decision.' }], questions: [] } });
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Google Cloud + Gemini');
  await page.getByLabel('Audio or text input').selectOption('mic');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('일정을 연기하다')).toBeVisible();
  expect(size).toBe(3200);
  expect(sent).toEqual(['Can we defer the launch?']);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.getByRole('rowheader')).toHaveText('defer');
  await expect(page.getByRole('cell', { name: 'delay, postpone' })).toBeVisible();
  await expect(page.getByText('We can defer the decision.')).toBeVisible();
});

test('three panes fit the viewport and follow the last line after resize', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByRole('textbox');
  for (let i = 1; i <= 10; i++) {
    await field.fill('Review item ' + i + ' with the project team.');
    await field.press('Enter');
  }
  for (const [width,height] of [[2560,1080],[1440,900],[768,720],[667,375],[390,844],[320,620]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: /Review item 10/ })).toBeInViewport();
    await expect(page.locator('.line.current')).toHaveCSS('text-align', 'left');
    await expect(page.locator('.line.current')).toHaveCSS('font-size', '20px');
    const header = await page.locator('header').boundingBox();
    expect(header).toMatchObject({ x: 0, y: 0, width });
    await expect(page.locator('header')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    const grid = await page.locator('.workspace').boundingBox();
    expect(grid).toMatchObject({ x: 0, width, y: header!.height, height: height - header!.height });
    if (width > 640) {
      const panes = await page.locator('.workspace section').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect()));
      expect(panes[0].top).toBe(panes[1].top);
      expect(panes[1].top).toBe(panes[2].top);
      expect(panes[0].right).toBeCloseTo(panes[1].left);
      expect(panes[1].right).toBeCloseTo(panes[2].left);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const heading of await page.getByRole('heading', { level: 2 }).all()) await expect(heading).toBeInViewport();
  }
});

async function dragColumn(page: Page, handle: Locator, dx: number) {
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 5 });
  await page.mouse.up();
}

test('dragging dividers resizes neighbors, remembers proportions and resets on double-click', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 640 });
  await page.goto('/');
  const handles = page.getByRole('separator');
  const widths = () => page.locator('.workspace section').evaluateAll(nodes => nodes.map(n => n.clientWidth));
  await expect(handles).toHaveCount(2);
  await expect.poll(widths).toEqual([500, 300, 400]);
  await dragColumn(page, handles.first(), 80);
  await expect.poll(widths).toEqual([580, 220, 400]);
  await dragColumn(page, handles.last(), 100);
  await expect.poll(widths).toEqual([580, 320, 300]);
  await page.reload();
  await expect.poll(widths).toEqual([580, 320, 300]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(handles).toHaveCount(0);
  await expect.poll(widths).toEqual([390, 390, 390]);
  await page.setViewportSize({ width: 900, height: 640 });
  await expect.poll(widths).toEqual([435, 240, 225]);
  await handles.last().press('ArrowLeft');
  await expect.poll(widths).toEqual([435, 230, 235]);
  await dragColumn(page, handles.first(), -420);
  await expect.poll(widths).toEqual([248, 417, 235]);
  await handles.first().dblclick();
  await expect.poll(widths).toEqual([375, 225, 300]);
  await page.reload();
  await expect.poll(widths).toEqual([375, 225, 300]);
});

test('resizing while reading preserves older captions and follows live captions again after Latest', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 460 });
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByLabel('English caption');
  for (let i = 0; i < 18; i++) {
    await field.fill('Please review the proposed release schedule for item ' + i + ' this afternoon.');
    await field.press('Enter');
  }
  const lines = page.locator('.line');
  await lines.nth(7).evaluate(el => el.scrollIntoView({ block: 'start' }));
  const latest = page.getByRole('button', { name: 'Latest' });
  await expect(latest).toBeVisible();
  const handle = page.getByRole('separator').first();
  await dragColumn(page, handle, -220);
  await expect(lines.nth(7)).toBeInViewport();
  await expect(lines.last()).not.toBeInViewport();
  await latest.click();
  await dragColumn(page, handle, 280);
  await expect(lines.last()).toBeInViewport({ ratio: 1 });
});

test('Phrasebook independently resizes its study columns while keeping actions accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByLabel('English caption');
  await field.fill('We need to push back the deadline.');
  await field.press('Enter');
  const open = page.getByRole('button', { name: 'Phrasebook' });
  await open.click();
  const book = page.getByRole('dialog');
  const handles = book.getByRole('separator');
  const widths = () => book.locator('thead th').evaluateAll(nodes => nodes.map(n => n.offsetWidth));
  await expect(handles).toHaveCount(3);
  const initial = await widths();
  await dragColumn(page, handles.first(), 36);
  await dragColumn(page, handles.nth(1), 60);
  await dragColumn(page, handles.last(), 40);
  const resized = initial.map((n, i) => n + [36, 24, -20, -40, 0][i]);
  await expect.poll(widths).toEqual(resized);
  await book.getByRole('button', { name: 'Close' }).click();
  await open.click();
  await expect.poll(widths).toEqual(resized);
  await expect(book.getByRole('button', { name: 'Edit deadline' })).toBeInViewport();
  await handles.first().press('Enter');
  await expect.poll(widths).toEqual(initial);
});

test('compact controls keep their names, focus and selected caption size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await page.goto('/');
  const more = page.getByRole('button', { name: 'More' });
  await more.press('Enter');
  await expect(page.getByRole('button', { name: 'Pop out' })).toBeInViewport();
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.press('Enter');
  const size = page.getByRole('slider', { name: /Caption size/ });
  await size.press('End');
  await expect(size).toHaveValue('32');
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(settings).toBeHidden();

  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).press('Enter');
  const field = page.getByRole('textbox');
  await expect(field).toBeFocused();
  await expect(page.locator('header time')).toBeInViewport({ ratio: 1 });
  await field.fill('Please follow up with the team.');
  await field.press('Enter');
  await expect(page.locator('.line.current')).toHaveCSS('font-size', '32px');
  await more.click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeInViewport({ ratio: 1 });
});

test('manual scrolling suspends following until the latest caption is requested', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByRole('textbox');
  for (let i = 0; i < 6; i++) {
    await field.fill('We should review the deadline for item ' + i);
    await field.press('Enter');
  }
  const rail = page.locator('.transcript-body');
  await rail.evaluate(el => el.scrollTo(0, 0));
  const latest = page.getByRole('button', { name: 'Latest' });
  await expect(latest).toBeVisible();
  await field.fill('Could we push back the launch?');
  await field.press('Enter');
  await expect(page.locator('.line').first()).toBeInViewport();
  await expect(page.locator('.line').last()).not.toBeInViewport();
  await latest.click();
  await expect(page.locator('.line').last()).toBeInViewport({ ratio: 1 });
  await expect(latest).toHaveCount(0);
});

test('meeting controls stay in one header as More opens and the window resizes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const header = page.locator('header');
  const more = header.getByRole('button', { name: 'More' });
  const settings = header.getByRole('button', { name: 'Settings' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(header).not.toContainText('Unmute');
  await expect(page.locator('footer')).toHaveCount(0);
  await expect(settings).toBeHidden();
  await more.click();
  await expect(settings).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(more).toHaveCount(0);
  await expect(settings).toBeInViewport();
  await expect(header.getByRole('button')).toHaveCount(6);
  await expect(header.getByRole('button', { name: 'Phrasebook' })).toBeInViewport();
  await expect(header.getByRole('button', { name: 'Start' })).toHaveCSS('font-size', '12px');
  await page.setViewportSize({ width: 320, height: 620 });
  await expect(settings).toBeHidden();
  await more.click();
  await page.getByRole('heading', { name: 'Transcript' }).click();
  await expect(settings).toBeHidden();
});

test('phrasebook survives a new meeting and a new tab, deduplicates, filters, exports and deletes', async ({ page, context }) => {
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  const field = page.getByLabel('English caption');
  const enter = async (text: string) => { await field.fill(text); await field.press('Enter'); };
  await enter('Can we push back the deadline for SecretProject?');
  await page.locator('.line').first().click();
  await enter('Let’s iron out the details.');
  await page.getByRole('button', { name: 'New meeting' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'New meeting' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await enter('PUSH BACK the review.');
  await page.close();
  const next = await context.newPage();
  await next.route('**/api/config', r => r.fulfill({ json: { cloud: false } }));
  await next.goto('/');
  await expect(next.locator('.line')).toHaveCount(0);
  expect(await next.evaluate(() => JSON.stringify(localStorage))).not.toContain('SecretProject');
  await next.getByRole('button', { name: 'Phrasebook' }).click();
  const rows = next.locator('tbody tr');
  await expect(rows).toHaveCount(3);
  const search = next.getByRole('searchbox');
  await search.fill('미루다');
  await expect(rows).toHaveCount(1);
  await expect(next.getByRole('rowheader')).toHaveText('push back');
  await expect(next.getByText('postpone, put off')).toBeVisible();
  await expect(next.getByText('Can we push the launch back a week?')).toBeVisible();
  const download = next.waitForEvent('download');
  await next.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv).toContain('"Phrase","Meaning","Similar phrases","Example"');
  expect(csv).toContain('"push back","예정된 일정을 뒤로 미루다","postpone, put off"');
  expect(csv).not.toContain('deadline');
  await search.fill('resolve');
  await expect(next.getByRole('rowheader')).toHaveText('iron out');
  await search.fill('');
  await next.setViewportSize({ width: 320, height: 620 });
  await expect(next.locator('td[lang=ko]').first()).toBeInViewport();
  expect(await next.locator('td[lang=ko]').first().evaluate(el => el.clientWidth)).toBeGreaterThan(230);
  await next.getByRole('button', { name: 'Remove deadline' }).click();
  await next.getByRole('button', { name: 'Cancel' }).click();
  await expect(rows).toHaveCount(3);
  await next.getByRole('button', { name: 'Remove deadline' }).click();
  await next.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await next.reload();
  await next.getByRole('button', { name: 'More' }).click();
  await next.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(next.getByRole('dialog')).toBeVisible();
  expect(await next.getByRole('dialog').boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 620 });
  await expect(rows).toHaveCount(2);
  await expect(next.getByRole('rowheader', { name: 'deadline' })).toHaveCount(0);
});

test('turning off auto-save persists and keeps live guidance available', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Auto-save key phrases').uncheck();
  await page.reload();
  await expect(page.getByText('Auto-save is off.')).toBeVisible();
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('English caption').fill('Can we touch base next week?');
  await page.getByLabel('English caption').press('Enter');
  await expect(page.locator('.term')).toContainText('touch base');
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.getByText('0 phrases')).toBeVisible();
});

test('a full browser quota still permits saving to disk', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('English caption').fill('We have a deadline.');
  await page.getByLabel('English caption').press('Enter');
  await expect(page.locator('.term')).toContainText('deadline');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeEnabled();
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.getByRole('rowheader')).toHaveText('deadline');
});

test('legacy import retries after a failed write and survives clearing all site storage', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('unmute:phrase:defer', JSON.stringify({
    phrase: 'defer', meaning: '연기하다', similar: ['delay', 'postpone'], example: 'Let’s defer the decision.', updated: 1234,
  })));
  await page.route('**/api/phrasebook', r => r.fulfill({ status: 500, json: {} }), { times: 1 });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Could not sync');
  expect(await page.evaluate(() => localStorage.getItem('unmute:phrase:defer'))).toBeTruthy();
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.getByRole('rowheader')).toHaveText('defer');
  expect(await page.evaluate(() => localStorage.getItem('unmute:phrase:defer'))).toBeNull();
  await page.keyboard.press('Escape');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('English caption').fill('We should touch base about SecretProject.');
  await page.getByLabel('English caption').press('Enter');
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  const client = await page.context().newCDPSession(page);
  await client.send('Storage.clearDataForOrigin', { origin: new URL(page.url()).origin, storageTypes: 'all' });
  await page.reload();
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.getByRole('rowheader')).toHaveText(['touch base', 'defer']);
  expect((await readFile('artifacts/playwright/phrasebook.sqlite')).includes('SecretProject')).toBe(false);
});

test('a delayed coach result updates live guidance without restoring a deleted phrase', async ({ page }) => {
  await page.route('**/api/config', r => r.fulfill({ json: { cloud: true, ready: true } }));
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/coach', async route => {
    await pending;
    await route.fulfill({ json: { terms: [{ phrase: 'deadline', meaning: '최종 마감일',
      similar: ['time limit', 'due date'], example: 'When is the deadline?' }], questions: [] } });
  });
  await page.goto('/');
  await page.getByLabel('Audio or text input').selectOption('text');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('English caption').fill('Can we meet the deadline?');
  await page.getByLabel('English caption').press('Enter');
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await page.getByRole('button', { name: 'Remove deadline' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('0 phrases')).toBeVisible();
  release();
  await expect(page.locator('.term')).toContainText('최종 마감일');
  await expect(page.getByText('0 phrases')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await expect(page.getByText('0 phrases')).toBeVisible();
});

test('manual phrases can be added, cancelled, renamed and edited without duplicate rows', async ({ page }) => {
  await page.goto('/');
  const open = () => page.getByRole('button', { name: 'Phrasebook' }).click();
  const add = page.getByRole('button', { name: 'Add phrase' });
  const editor = page.locator('.phrase-editor');
  const field = (name: string) => editor.getByRole('textbox', { name, exact: true });
  const save = () => editor.getByRole('button', { name: 'Save' }).click();
  await open();
  await add.click();
  await field('Phrase').fill('touch base');
  await field('Meaning').fill('잠시 연락하다');
  await save();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('rowheader')).toHaveText('touch base');
  await add.click();
  await field('Phrase').fill('TOUCH  BASE');
  await field('Meaning').fill('중복');
  await save();
  await expect(editor.getByRole('alert')).toContainText('already exists');
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Edit touch base' }).click();
  await expect(field('Phrase')).toHaveValue('touch base');
  await expect(field('Meaning')).toHaveValue('잠시 연락하다');
  await field('Phrase').fill('check in');
  await field('Meaning').fill('안부를 묻다');
  await field('Similar phrases').fill('touch base, catch up');
  await field('Example').fill('Can we check in tomorrow?');
  await save();
  await expect(page.getByRole('rowheader')).toHaveText('check in');
  await page.reload();
  await page.setViewportSize({ width: 320, height: 620 });
  await page.getByRole('button', { name: 'More' }).click();
  await open();
  await page.getByRole('button', { name: 'Edit check in' }).click();
  await expect(field('Example')).toHaveValue('Can we check in tomorrow?');
  await expect(field('Similar phrases')).toHaveValue('touch base, catch up');
  await expect(field('Meaning')).toHaveValue('안부를 묻다');
  await field('Meaning').fill('취소');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('cell', { name: '안부를 묻다' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  expect(await page.locator('.book').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('Dropbox preference persists and manual add works when auto-save is off', async ({ page }) => {
  await page.goto('/');
  const settings = page.getByRole('button', { name: 'Settings' });
  const toggle = page.getByLabel('Sync phrasebook with Dropbox');
  await settings.click();
  await page.getByLabel('Auto-save key phrases').uncheck();
  await toggle.check();
  await expect(toggle).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await page.getByRole('button', { name: 'Add phrase' }).click();
  await page.locator('input[name=phrase]').fill('check in');
  await page.locator('input[name=meaning]').fill('상황을 확인하다');
  await page.locator('.phrase-editor').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('rowheader')).toHaveText('check in');
  await page.reload();
  await settings.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByLabel('Auto-save key phrases')).not.toBeChecked();
});

test('hosted library hides local Dropbox settings and imports only new backup entries', async ({ page }) => {
  await page.route('**/api/phrasebook', async r => {
    const response = await r.fetch();
    await r.fulfill({ response, json: { ...await response.json(), dropbox: 'cloud' } });
  });
  await page.goto('/');
  await expect(page.getByText(/private cloud library/)).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Sync phrasebook with Dropbox')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Phrasebook' }).click();
  await page.getByText('Backup & import').click();
  const row = { phrase: 'catch up', meaning: '밀린 이야기를 나누다', similar: [], example: '' };
  const backup = page.getByLabel('Phrasebook backup');
  await backup.setInputFiles({ name: 'Phrasebook.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, rows: [row, { ...row, meaning: 'duplicate' }] })) });
  await expect(page.getByRole('rowheader')).toHaveText('catch up');
  await expect(page.getByText(row.meaning)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(exported.rows).toHaveLength(1);
  expect(exported.rows[0]).toMatchObject(row);
});
