import { test, expect, pageUrl } from './fixtures';

/**
 * 设置页学习统计 E2E（Issue #27；2026-12-02 统计并入设置页）。
 *
 * 验证统计分区可通过 #stats 深链打开，且不因缺少数据而空白或报错。
 */
test.describe('设置页学习统计', () => {
  test('通过深链打开统计分区并渲染概览', async ({ context, extensionId }) => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(pageUrl(extensionId, 'options.html#stats'));
    await expect(page.getByRole('heading', { name: '刷刷升级 — 设置' })).toBeVisible();
    const settingsTabs = page.getByRole('tablist', { name: '设置分区' });
    await expect(settingsTabs.getByRole('tab', { name: '学习统计' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const dueForecast = page.getByRole('region', { name: '复习到期分布' });
    await expect(dueForecast).toContainText('今天（含逾期）');
    await expect(dueForecast).toContainText('未来 7 天（含今天）');
    expect(errors).toEqual([]);

    await page.close();
  });

  test('趋势页显示七日柱状图和题型表现', async ({ context, extensionId }) => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(pageUrl(extensionId, 'options.html#stats'));
    await page.getByRole('tab', { name: '趋势' }).click();

    const trend = page.getByRole('region', { name: '近 7 日趋势' });
    await expect(trend).toBeVisible();
    await expect(
      trend.getByRole('figure', { name: '近 7 日完成题数趋势' }).locator('[data-chart-mark]'),
    ).toHaveCount(7);

    const types = page.getByRole('region', { name: '题型表现' });
    await expect(types).toContainText('英选中');
    await expect(types).toContainText('中选英');
    await expect(types).toContainText('语境选择');
    await expect(types).toContainText('拼写');
    expect(errors).toEqual([]);

    await page.close();
  });
});
