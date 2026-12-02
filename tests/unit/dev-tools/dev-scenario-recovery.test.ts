import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATABASE_NAME, idbDelete, idbGetAll, openDatabase, STORES } from '@/storage/database';
import {
  RECOVERY_PENDING_OPERATION_KEY,
  clearStorageIsolation,
  saveRecoverySnapshot,
} from '@/storage/recovery-snapshot';
import { LocalSettingsStore } from '@/storage/local-settings';
import { BuiltInWordBank } from '@/dictionary/built-in-word-bank';
import type { CardRecord, DeckRecord, StorageHealth, WordRecord } from '@/types';

vi.mock('@/sites/custom-content-script', () => ({
  syncCustomContentScripts: vi.fn().mockResolvedValue(undefined),
  registerCustomContentScript: vi.fn().mockResolvedValue(undefined),
  unregisterCustomContentScript: vi.fn().mockResolvedValue(undefined),
}));

const WORDS: WordRecord[] = Array.from({ length: 40 }, (_, index) => ({
  id: `w-seed-${index + 1}`,
  word: `seed${index + 1}`,
  lemma: `seed${index + 1}`,
  phonetic: `/siːd${index + 1}/`,
  partOfSpeech: ['n.'],
  coreMeaningZh: [`释义${index + 1}`],
  exampleSentence: `This is seed${index + 1}.`,
  exampleTranslation: `这是例句 ${index + 1}。`,
  surfaceFormInExample: `seed${index + 1}`,
  difficulty: 1 + (index % 4),
  frequencyRank: index + 1,
  source: 'test',
  license: 'CC0',
}));

const DECK: DeckRecord = {
  id: 'deck-daily-high-frequency',
  name: '测试词库',
  source: 'test',
  license: 'CC0',
  wordIds: WORDS.map((word) => word.id),
};

type MessageListener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  respond: (response: unknown) => void,
) => boolean;

describe('DEV_SEED_SCENARIO 与存档恢复快照集成', () => {
  let listener: MessageListener;
  let values: Record<string, unknown>;

  const send = <T = unknown>(message: unknown): Promise<T> =>
    new Promise((resolve) => {
      expect(listener(message, {}, (response) => resolve(response as T))).toBe(true);
    });

  beforeEach(async () => {
    values = {};
    vi.spyOn(BuiltInWordBank.prototype, 'getDefaultDeck').mockResolvedValue(DECK);
    vi.spyOn(BuiltInWordBank.prototype, 'getDeck').mockImplementation(async (deckId) =>
      deckId === DECK.id ? DECK : null,
    );
    vi.spyOn(BuiltInWordBank.prototype, 'listWords').mockResolvedValue(WORDS);
    vi.spyOn(BuiltInWordBank.prototype, 'getWord').mockImplementation(
      async (wordId) => WORDS.find((word) => word.id === wordId) ?? null,
    );
    vi.stubGlobal('defineBackground', (initialize: () => void) => initialize);
    vi.stubGlobal('chrome', {
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
        onMessage: {
          addListener: (handler: MessageListener) => {
            listener = handler;
          },
        },
        onInstalled: { addListener: vi.fn() },
      },
      storage: {
        local: {
          get: async (keys: string | string[]) => {
            const list = Array.isArray(keys) ? keys : [keys];
            return structuredClone(Object.fromEntries(list.map((key) => [key, values[key]])));
          },
          set: async (entries: Record<string, unknown>) => {
            Object.assign(values, structuredClone(entries));
          },
        },
      },
    });
    await clearStorageIsolation();
    const background = await import('@/entrypoints/background');
    (background.default as unknown as () => void)();
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('在已有学习记录、跨场景切换（含卡数减少）点击 1 年不触发存档隔离并可继续学习', async () => {
    // 1) 先有真实学习卡 -> 点击 1 年
    await send({ type: 'LEARNING_ACCEPT_NEW_WORD', wordId: WORDS[0]!.id });
    expect(await send({ type: 'DEV_SEED_SCENARIO', scenario: 'year' })).toEqual({ ok: true });
    expect(values[RECOVERY_PENDING_OPERATION_KEY]).toBeNull();
    expect(
      (await send<{ storageStatus: string }>({ type: 'GET_POPUP_DATA', hostname: 'bilibili.com' }))
        .storageStatus,
    ).toBe('ok');
    expect((await send<StorageHealth>({ type: 'GET_STORAGE_HEALTH' })).status).toBe('healthy');

    // 2) 从 1 年（22 张卡）切到更小场景（month 12 张卡），再切回 1 年，均不触发隔离
    expect(await send({ type: 'DEV_SEED_SCENARIO', scenario: 'month' })).toEqual({ ok: true });
    expect(await send({ type: 'DEV_SEED_SCENARIO', scenario: 'year' })).toEqual({ ok: true });
    expect(
      (await send<{ storageStatus: string }>({ type: 'GET_POPUP_DATA', hostname: 'bilibili.com' }))
        .storageStatus,
    ).toBe('ok');
    expect((await send<StorageHealth>({ type: 'GET_STORAGE_HEALTH' })).status).toBe('healthy');

    // 3) 模拟 1 年后继续学习写入正常
    const accepted = await send<{ __bingeupErrorCode?: string } | undefined>({
      type: 'LEARNING_SELF_REPORT_KNOWN',
      wordId: WORDS[WORDS.length - 1]!.id,
    });
    expect(accepted?.__bingeupErrorCode).toBeUndefined();
    expect((await send<StorageHealth>({ type: 'GET_STORAGE_HEALTH' })).status).toBe('healthy');
  });

  it('已处于存档隔离时点击模拟学习历史可安全替换数据并解除隔离', async () => {
    await send({ type: 'LEARNING_ACCEPT_NEW_WORD', wordId: WORDS[0]!.id });
    const db = await openDatabase(DATABASE_NAME);
    try {
      const cards = await idbGetAll<CardRecord>(db, STORES.cards);
      await idbDelete(db, STORES.cards, cards[0]!.id);
      await saveRecoverySnapshot(new LocalSettingsStore(db));
    } finally {
      db.close();
    }
    expect((await send<StorageHealth>({ type: 'GET_STORAGE_HEALTH' })).status).toBe('isolated');

    expect(await send({ type: 'DEV_SEED_SCENARIO', scenario: 'year' })).toEqual({ ok: true });
    expect((await send<StorageHealth>({ type: 'GET_STORAGE_HEALTH' })).status).toBe('healthy');
    expect(
      (await send<{ storageStatus: string }>({ type: 'GET_POPUP_DATA', hostname: 'bilibili.com' }))
        .storageStatus,
    ).toBe('ok');
  });
});
