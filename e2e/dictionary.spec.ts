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
    expect(errors).toEqual([]);

    await page.close();
  });
});
