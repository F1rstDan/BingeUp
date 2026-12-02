import { test, expect, pageUrl } from './fixtures';

test.describe('内置词库', () => {
  test('可以搜索词条并打开详细单词', async ({ context, extensionId }) => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(pageUrl(extensionId, 'dictionary.html'));
    await expect(page.getByRole('heading', { level: 1, name: '内置词库' })).toBeVisible();
    await expect(page.getByLabel('搜索词库')).toBeEnabled({ timeout: 20_000 });

    await page.getByLabel('搜索词库').fill('放弃');
    await expect(page.getByRole('heading', { name: 'abandon' })).toBeVisible();
    await page.getByRole('button', { name: '查看 abandon 的详情' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'abandon' })).toBeVisible();
    await expect(dialog).toContainText('They had to abandon the car');
    const layout = await dialog.evaluate((element) => {
      const body = element.querySelector<HTMLElement>('[id$="-body"]');
      const detail = element.querySelector<HTMLElement>('.bingeup-dictionary-detail');
      const word = element.querySelector<HTMLElement>('.bingeup-word-summary__word');
      const dialogRect = element.getBoundingClientRect();
      const bodyRect = body?.getBoundingClientRect();
      const detailRect = detail?.getBoundingClientRect();
      const wordRect = word?.getBoundingClientRect();
      return {
        bodyWidth: bodyRect?.width ?? 0,
        detailWidth: detailRect?.width ?? 0,
        wordCenterOffset: wordRect
          ? Math.abs(wordRect.left + wordRect.width / 2 - (dialogRect.left + dialogRect.width / 2))
          : Number.POSITIVE_INFINITY,
      };
    });
    expect(layout.detailWidth).toBeGreaterThan(layout.bodyWidth * 0.95);
    expect(layout.wordCenterOffset).toBeLessThan(2);
    expect(errors).toEqual([]);

    await page.close();
  });

  test('显示学习状态并可按状态筛选词条', async ({ context, extensionId }) => {
    const control = await context.newPage();
    await control.goto(pageUrl(extensionId, 'popup.html'));
    await control.evaluate(() =>
      chrome.runtime.sendMessage({ type: 'LEARNING_ACCEPT_NEW_WORD', wordId: 'w-abandon' }),
    );

    const page = await context.newPage();
    await page.goto(pageUrl(extensionId, 'dictionary.html'));
    await page.getByLabel('搜索词库').fill('abandon');

    await expect(page.getByRole('heading', { name: 'abandon' })).toBeVisible();
    await expect(page.getByText('短期学习')).toBeVisible();

    await page.getByRole('button', { name: '查看 abandon 的详情' }).click();
    const dialog = page.getByRole('dialog');
    const progress = dialog.getByRole('region', { name: '个人学习状态' });
    await expect(progress).toBeVisible();
    await expect(progress).toContainText('短期学习');
    await dialog.getByRole('button', { name: '关闭' }).click();

    await page.getByRole('combobox', { name: '筛选学习状态' }).click();
    await page.getByRole('option', { name: /^已学习/ }).click();
    await expect(page.getByText('找到 1 个词条')).toBeVisible();

    await page.close();
    await control.close();
  });

  test('可按当前筛选导出 Anki TSV', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(pageUrl(extensionId, 'dictionary.html'));
    await expect(page.getByLabel('搜索词库')).toBeEnabled({ timeout: 20_000 });
    await page.getByLabel('搜索词库').fill('abandon');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出当前筛选' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^bingeup-words-\d{4}-\d{2}-\d{2}\.tsv$/);

    await page.close();
  });
});
