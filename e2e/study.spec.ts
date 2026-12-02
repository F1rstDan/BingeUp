import { test, expect, pageUrl } from './fixtures';

async function makeCardDue(page: import('@playwright/test').Page, wordId: string): Promise<void> {
  await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('bingeup');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('cards', 'readwrite');
    const store = tx.objectStore('cards');
    const cards = await new Promise<Array<{ wordId: string; nextReviewAt?: number }>>(
      (resolve, reject) => {
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
    const card = cards.find((candidate) => candidate.wordId === id);
    if (!card) throw new Error(`未找到学习卡：${id}`);
    card.nextReviewAt = Date.now() - 1;
    store.put(card);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, wordId);
}

test.describe('独立学习页', () => {
  test('在扩展页完成一题并显示本轮总结', async ({ context, extensionId }) => {
    const control = await context.newPage();
    await control.goto(pageUrl(extensionId, 'popup.html'));
    await control.evaluate(() =>
      chrome.runtime.sendMessage({ type: 'LEARNING_ACCEPT_NEW_WORD', wordId: 'w-abandon' }),
    );
    await makeCardDue(control, 'w-abandon');

    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 800 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pageUrl(extensionId, 'study.html'));

    await expect(page.getByText('abandon', { exact: true }).first()).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('button.bingeup-option').filter({ hasText: '放弃' }).click();
    await page.getByRole('button', { name: /提交并结束/ }).click();

    await expect(page.getByRole('heading', { name: '本轮学习完成' })).toBeVisible();
    await expect(page.getByText('完成 1 道题，答对 1 道。')).toBeVisible();
    expect(
      await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      })),
    ).toEqual({ client: 320, scroll: 320 });
    expect(errors).toEqual([]);

    await page.close();
    await control.close();
  });
});
