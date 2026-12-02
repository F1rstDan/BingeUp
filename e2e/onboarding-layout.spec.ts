import { expect, pageUrl, test } from './fixtures';

test.describe('安装引导窄屏布局', () => {
  test('320px 宽度下不产生横向滚动', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(pageUrl(extensionId, 'onboarding.html'));

    await expect(page.getByRole('heading', { level: 1, name: '欢迎使用刷刷升级' })).toBeVisible();

    const widths = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(widths.scroll).toBe(widths.client);

    await page.close();
  });
});
