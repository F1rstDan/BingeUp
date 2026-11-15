import { expect, test } from './fixtures';

test('词卡打开后拦住播放器延迟发起的播放，关闭后继续播放', async ({ page }) => {
  const url = 'https://www.bilibili.com/video/BV1AUTOPLAY';
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
        <div class="bpx-player-container">
          <video controls muted style="width: 800px; height: 450px"></video>
        </div>
        <script>
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          document.querySelector('video').srcObject = canvas.captureStream(30);
          setInterval(() => {
            ctx.fillStyle = Date.now() % 2 ? 'black' : 'white';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }, 33);
        </script>`,
    }),
  );
  await page.goto(url);

  const card = page.locator('#bingeup-overlay-host .bingeup-card');
  const video = page.locator('video');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(video).toHaveJSProperty('paused', true);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    // 先确认 Chromium 发出了原生 play 事件，排除浏览器直接拒绝播放的情况。
    await video.evaluate(
      (element: HTMLVideoElement) =>
        new Promise<void>((resolve, reject) => {
          element.addEventListener('play', () => resolve(), { once: true });
          void element.play().catch(reject);
        }),
    );
    await expect(video).toHaveJSProperty('paused', true, { timeout: 1_000 });
    await expect(card).toBeVisible();
  }

  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(video).toHaveJSProperty('paused', false);
});
