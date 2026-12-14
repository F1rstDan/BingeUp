import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { OptionsApp } from '@/ui/options/OptionsApp';
import { DEFAULT_SETTINGS } from '@/settings/defaults';
import type { AppSettings, StorageDiagnostics } from '@/types';
import type { ExportPayload, ImportResult } from '@/storage/data-transfer';

const NativeURL = globalThis.URL;

const mocks = vi.hoisted(() => ({
  getAppSettings: vi.fn(),
  setAppSettings: vi.fn(),
  resetAppSettings: vi.fn(),
  getSiteState: vi.fn(),
  enableSite: vi.fn(),
  disableSite: vi.fn(),
  setSiteEnabled: vi.fn(),
  updateSiteTriggers: vi.fn(),
  addCustomSite: vi.fn(),
  listSites: vi.fn(),
  removeSite: vi.fn(),
  exportData: vi.fn(),
  exportRecoverySnapshot: vi.fn(),
  importData: vi.fn(),
  clearLearningProgress: vi.fn(),
  clearAllData: vi.fn(),
  rebuildDatabase: vi.fn(),
  getStorageDiagnostics: vi.fn(),
}));

const permissionsContains = vi.fn();
const permissionsRequest = vi.fn();
const permissionsRemove = vi.fn();

vi.mock('@/messaging/message-client', () => ({
  messageClient: {
    getAppSettings: mocks.getAppSettings,
    setAppSettings: mocks.setAppSettings,
    resetAppSettings: mocks.resetAppSettings,
    getSiteState: mocks.getSiteState,
    enableSite: mocks.enableSite,
    disableSite: mocks.disableSite,
    setSiteEnabled: mocks.setSiteEnabled,
    updateSiteTriggers: mocks.updateSiteTriggers,
    addCustomSite: mocks.addCustomSite,
    listSites: mocks.listSites,
    removeSite: mocks.removeSite,
    exportData: mocks.exportData,
    exportRecoverySnapshot: mocks.exportRecoverySnapshot,
    importData: mocks.importData,
    clearLearningProgress: mocks.clearLearningProgress,
    clearAllData: mocks.clearAllData,
    rebuildDatabase: mocks.rebuildDatabase,
    getStorageDiagnostics: mocks.getStorageDiagnostics,
  },
}));

vi.mock('@/ui/stats/StatsPanel', () => ({
  StatsPanel: () => <div>学习统计面板（测试桩）</div>,
}));

const SAMPLE_SETTINGS: AppSettings = { ...DEFAULT_SETTINGS };

const SAMPLE_SITES = {
  sites: [
    {
      hostname: 'bilibili.com',
      settings: { enabled: true, mode: 'full-adaptation' as const, firstQuestionPending: false },
    },
    {
      hostname: 'example.com',
      settings: {
        enabled: true,
        mode: 'basic-web' as const,
        firstQuestionPending: false,
        pageLoadTrigger: true,
        scrollTrigger: false,
      },
    },
  ],
};

const SAMPLE_DIAGNOSTICS: StorageDiagnostics = {
  extensionId: 'test-extension',
  extensionVersion: '0.0.1',
  databaseName: 'bingeup',
  databaseVersion: 1,
  databaseOpen: true,
  startup: {
    startedAt: 1_700_000_000_000,
    databaseOpenedAt: 1_700_000_000_100,
    databaseVersion: 1,
    readAt: 1_700_000_001_000,
    counts: { cards: 18, reviewLogs: 13, sessionLogs: 20, behaviorEvents: 2, words: 0, decks: 0 },
    cardStages: { shortTerm: 2, longTerm: 5, selfReported: 11, other: 0 },
    restoredFromSnapshot: false,
    snapshotPresent: true,
    snapshotSavedAt: 1_700_000_002_000,
    snapshotMode: 'full',
    snapshotCards: 18,
    lastSelfReportAt: 1_700_000_001_500,
    lastSelfReportWordId: 'w-ask',
  },
  current: {
    readAt: 1_700_000_010_000,
    counts: { cards: 18, reviewLogs: 13, sessionLogs: 20, behaviorEvents: 2, words: 0, decks: 0 },
    cardStages: { shortTerm: 2, longTerm: 5, selfReported: 11, other: 0 },
    storageMeta: {
      id: 'current',
      revision: 9,
      generation: 'current-db-generation',
      pendingBackup: false,
      committedAt: 1_700_000_003_000,
    },
  },
  snapshot: {
    present: true,
    savedAt: 1_700_000_002_000,
    mode: 'full',
    counts: { cards: 18, reviewLogs: 13, sessionLogs: 20, behaviorEvents: 2, words: 0, decks: 0 },
    storage: { generation: 'snapshot-db-generation', revision: 8 },
  },
  health: {
    status: 'healthy',
    checkedAt: 1_700_000_010_500,
    currentCounts: {
      cards: 18,
      reviewLogs: 13,
      sessionLogs: 20,
      behaviorEvents: 2,
      words: 0,
      decks: 0,
    },
    issues: [],
  },
  capacity: {
    unlimitedStorage: true,
    persisted: false,
    usage: 1_048_576,
    quota: 10_485_760,
    localBytes: 2_048,
    errors: [],
  },
  history: [
    {
      startedAt: 1_700_000_000_000,
      readAt: 1_700_000_001_000,
      counts: { cards: 18, reviewLogs: 13, sessionLogs: 20, behaviorEvents: 2, words: 0, decks: 0 },
      cardStages: { shortTerm: 2, longTerm: 5, selfReported: 11, other: 0 },
      restoredFromSnapshot: false,
      snapshotPresent: true,
      snapshotSavedAt: 1_700_000_002_000,
      lastSelfReportAt: 1_700_000_001_500,
      lastSelfReportWordId: 'w-ask',
    },
  ],
};

function renderOptions() {
  return render(<OptionsApp />);
}

function getDiagnosticRow(label: string): HTMLElement {
  const row = screen.getByText(label).closest('.bingeup-diagnostics-row');
  if (!(row instanceof HTMLElement)) throw new Error(`找不到诊断行：${label}`);
  return row;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** 渲染设置页并切换到指定分区（原版 Tabs 承载学习设置、统计、网站与数据四个分区）。 */
async function renderOptionsAndOpenTab(
  name: '学习设置' | '学习统计' | '网站管理' | '数据管理',
): Promise<void> {
  renderOptions();
  fireEvent.click(await screen.findByRole('tab', { name }));
}

describe('OptionsApp — Issue #10', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.getAppSettings.mockReset();
    mocks.setAppSettings.mockReset();
    mocks.resetAppSettings.mockReset();
    mocks.getSiteState.mockReset();
    mocks.enableSite.mockReset();
    mocks.disableSite.mockReset();
    mocks.setSiteEnabled.mockReset();
    mocks.updateSiteTriggers.mockReset();
    mocks.addCustomSite.mockReset();
    mocks.listSites.mockReset();
    mocks.removeSite.mockReset();
    mocks.exportData.mockReset();
    mocks.importData.mockReset();
    mocks.clearLearningProgress.mockReset();
    mocks.clearAllData.mockReset();
    mocks.rebuildDatabase.mockReset();
    mocks.getStorageDiagnostics.mockReset();
    window.history.replaceState(null, '', '/');

    mocks.getAppSettings.mockResolvedValue({ ...SAMPLE_SETTINGS });
    mocks.listSites.mockResolvedValue({ sites: [] });
    mocks.getSiteState.mockResolvedValue({
      hostname: 'example.com',
      enabled: false,
      mode: 'unsupported',
      firstQuestionPending: false,
    });
    mocks.enableSite.mockResolvedValue(undefined);
    mocks.disableSite.mockResolvedValue(undefined);
    mocks.setSiteEnabled.mockResolvedValue(undefined);
    mocks.updateSiteTriggers.mockResolvedValue(undefined);
    mocks.addCustomSite.mockResolvedValue(undefined);
    mocks.setAppSettings.mockImplementation(async (s: AppSettings) => s);
    mocks.resetAppSettings.mockResolvedValue({ ...DEFAULT_SETTINGS });
    mocks.removeSite.mockResolvedValue({ released: false });
    mocks.clearLearningProgress.mockResolvedValue({ ok: true, errors: [], warnings: [] });
    mocks.clearAllData.mockResolvedValue({ ok: true, errors: [], warnings: [] });
    mocks.rebuildDatabase.mockResolvedValue({ ok: true, errors: [], warnings: [] });
    mocks.getStorageDiagnostics.mockResolvedValue(SAMPLE_DIAGNOSTICS);
    permissionsContains.mockReset().mockResolvedValue(true);
    permissionsRequest.mockReset().mockResolvedValue(true);
    permissionsRemove.mockReset().mockResolvedValue(true);

    // 模拟 URL.createObjectURL / revokeObjectURL
    class TestURL extends NativeURL {}
    Object.defineProperties(TestURL, {
      createObjectURL: { value: vi.fn(() => 'blob:test') },
      revokeObjectURL: { value: vi.fn() },
    });
    vi.stubGlobal('URL', TestURL);

    vi.stubGlobal('chrome', {
      tabs: {
        create: vi.fn().mockResolvedValue(undefined),
      },
      runtime: {
        getURL: vi.fn((path: string) => `chrome-extension://test-id${path}`),
      },
      permissions: {
        contains: permissionsContains,
        request: permissionsRequest,
        remove: permissionsRemove,
      },
    });

    // jsdom 未实现 File.prototype.text()，用 FileReader polyfill
    if (typeof File.prototype.text !== 'function') {
      File.prototype.text = function (): Promise<string> {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsText(this);
        });
      };
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('学习统计作为设置页分区展示，不再打开独立页面', async () => {
    renderOptions();

    const tab = await screen.findByRole('tab', { name: '学习统计' });
    fireEvent.click(tab);

    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('学习统计面板（测试桩）')).toBeInTheDocument();
    expect(window.location.hash).toBe('#stats');
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('通过 #stats 深链直接打开学习统计分区', async () => {
    window.location.hash = '#stats';
    renderOptions();

    expect(await screen.findByRole('tab', { name: '学习统计' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('学习统计面板（测试桩）')).toBeInTheDocument();
  });

  it('点击浏览词库在新标签页打开内置词库', async () => {
    renderOptions();

    const button = await screen.findByRole('button', { name: '浏览词库' });
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button).toHaveAttribute('title', '在新页面打开内置词库');
    fireEvent.click(button);

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/dictionary.html',
    });
  });

  // ── AC1：学习设置 ──────────────────────────────────────

  it('加载后显示所有学习设置字段（AC1）', async () => {
    renderOptions();

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '学习设置' })).toBeInTheDocument();
    });

    // 词库与学习水平：原版受控 Select（combobox）直接显示当前值文本
    expect(screen.getByRole('combobox', { name: '当前词库' })).toHaveTextContent('日常高频');
    expect(screen.getByRole('combobox', { name: '学习水平' })).toHaveTextContent('一般');
    expect(screen.getByRole('combobox', { name: '朗读音色' })).toHaveTextContent('Microsoft Zira');
    // 每日新词上限
    expect(screen.getByDisplayValue('5')).toBeInTheDocument();
    // 默认冷却
    expect(screen.getAllByDisplayValue('2').length).toBeGreaterThan(0);
    // 连续跳过降频
    expect(screen.getByDisplayValue('5, 15, 60')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '连续跳过自动降频' })).toBeChecked();
    // 长视频定时学习间隔
    expect(screen.getByDisplayValue('10')).toBeInTheDocument();
  });

  it('下拉选择使用原版受控 Select：点击选项更新显示并在保存时写回（AC1）', async () => {
    renderOptions();

    const deckSelect = await screen.findByRole('combobox', { name: '当前词库' });
    expect(deckSelect).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(deckSelect);
    expect(deckSelect).toHaveAttribute('aria-expanded', 'true');
    const deckOption = await screen.findByRole('option', { name: '四级' });
    fireEvent.click(deckOption);

    expect(deckSelect).toHaveTextContent('四级');
    expect(deckSelect).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));
    await waitFor(() => {
      expect(mocks.setAppSettings).toHaveBeenCalledTimes(1);
    });
    const saved = mocks.setAppSettings.mock.calls[0]![0] as AppSettings;
    expect(saved.selectedDeckId).toBe('deck-cet4');
  });

  it('所选词库的描述在 Select 下方可见并随选择更新（工单 #47）', async () => {
    renderOptions();

    const deckSelect = await screen.findByRole('combobox', { name: '当前词库' });
    expect(screen.getByText('基于现代英语语料库词频排序的高频常用词汇')).toBeInTheDocument();

    fireEvent.click(deckSelect);
    const deckOption = await screen.findByRole('option', { name: '四级' });
    fireEvent.click(deckOption);

    expect(screen.getByText('大学英语四级考试（CET-4）核心词汇')).toBeInTheDocument();
    expect(screen.queryByText('基于现代英语语料库词频排序的高频常用词汇')).not.toBeInTheDocument();
  });

  it('可选择本地英语朗读音色并保存，在线语音不出现在列表', async () => {
    const speak = vi.fn();
    class FakeUtterance {
      voice: SpeechSynthesisVoice | null = null;
      lang = '';
      rate = 1;
      volume = 1;
      constructor(readonly text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [
        {
          name: 'Microsoft Zira - English (United States)',
          lang: 'en-US',
          localService: true,
        },
        {
          name: 'Microsoft David - English (United States)',
          lang: 'en-US',
          localService: true,
        },
        {
          name: 'Microsoft Aria Online (Natural) - English (United States)',
          lang: 'en-US',
          localService: false,
        },
      ],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      resume: vi.fn(),
      speak,
    });
    renderOptions();

    const voiceSelect = await screen.findByRole('combobox', { name: '朗读音色' });
    expect(voiceSelect).toHaveTextContent('Microsoft Zira');
    fireEvent.click(voiceSelect);
    expect(screen.queryByRole('option', { name: /Aria Online/ })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('option', { name: /Microsoft David/ }));

    fireEvent.click(screen.getByRole('button', { name: '试听朗读音色' }));
    expect(speak).toHaveBeenCalledTimes(1);
    expect((speak.mock.calls[0]![0] as FakeUtterance).voice?.name).toContain('David');

    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));
    await waitFor(() => expect(mocks.setAppSettings).toHaveBeenCalledTimes(1));
    const saved = mocks.setAppSettings.mock.calls[0]![0] as AppSettings;
    expect(saved.speechVoiceName).toBe('Microsoft David - English (United States)');
  });

  it('下拉选择支持键盘：方向键移动、Enter 选中、Escape 关闭并返回触发区', async () => {
    renderOptions();

    const levelSelect = await screen.findByRole('combobox', { name: '学习水平' });
    levelSelect.focus();

    fireEvent.keyDown(levelSelect, { key: 'ArrowDown' });
    const listbox = await screen.findByRole('listbox');
    expect(levelSelect).toHaveAttribute('aria-activedescendant');
    expect(within(listbox).getByRole('option', { name: '一般' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.keyDown(levelSelect, { key: 'ArrowDown' });
    fireEvent.keyDown(levelSelect, { key: 'Enter' });

    expect(levelSelect).toHaveTextContent('进阶');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.keyDown(levelSelect, { key: 'ArrowDown' });
    await screen.findByRole('listbox');
    fireEvent.keyDown(levelSelect, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(levelSelect).toHaveFocus();
  });

  it('修改设置后点击保存调用 setAppSettings（AC1 / AC3）', async () => {
    mocks.setAppSettings.mockResolvedValue({ ...SAMPLE_SETTINGS, dailyNewWordLimit: 20 });

    renderOptions();
    await waitFor(() => {
      expect(screen.getByText('保存设置')).toBeInTheDocument();
    });

    // 修改每日新词上限
    const limitInput = screen.getByDisplayValue('5');
    fireEvent.change(limitInput, { target: { value: '20' } });

    // 保存
    fireEvent.click(screen.getByText('保存设置'));

    await waitFor(() => {
      expect(mocks.setAppSettings).toHaveBeenCalledTimes(1);
    });
    const saved = mocks.setAppSettings.mock.calls[0]![0] as AppSettings;
    expect(saved.dailyNewWordLimit).toBe(20);
  });

  it('可以逐字编辑连续跳过降频并保存为分钟列表', async () => {
    renderOptions();
    const input = await screen.findByLabelText('连续跳过降频（分钟，逗号分隔）');

    for (const value of ['5,', '5, 1', '5, 15, 90']) {
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveValue(value);
    }

    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));

    await waitFor(() => expect(mocks.setAppSettings).toHaveBeenCalledTimes(1));
    expect(mocks.setAppSettings.mock.calls[0]![0]).toEqual(
      expect.objectContaining({ consecutiveSkipCooldowns: [5, 15, 90] }),
    );
  });

  it('连续跳过降频包含无效分钟时不保存', async () => {
    renderOptions();
    const input = await screen.findByLabelText('连续跳过降频（分钟，逗号分隔）');

    fireEvent.change(input, { target: { value: '5, 稍后' } });
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));

    expect(mocks.setAppSettings).not.toHaveBeenCalled();
    expect(
      screen.getByText('保存失败：连续跳过降频需要填写正数，并用逗号分隔'),
    ).toBeInTheDocument();
  });

  it('保存成功提示可以手动关闭', async () => {
    renderOptions();
    const limitInput = await screen.findByLabelText('每日新词上限');
    fireEvent.change(limitInput, { target: { value: '6' } });

    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));
    await screen.findByText('设置已保存');

    fireEvent.click(screen.getByRole('button', { name: '关闭提示' }));
    expect(screen.queryByText('设置已保存')).not.toBeInTheDocument();
  });

  it('没有修改时禁用保存，修改后提示并允许保存', async () => {
    let stored: AppSettings = { ...SAMPLE_SETTINGS };
    mocks.getAppSettings.mockImplementation(async () => ({ ...stored }));
    mocks.setAppSettings.mockImplementation(async (next: AppSettings) => {
      stored = next;
      return next;
    });
    renderOptions();

    const saveButton = await screen.findByRole('button', { name: '保存设置' });
    expect(saveButton).toBeDisabled();
    expect(screen.queryByText('有未保存的修改')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('每日新词上限'), { target: { value: '7' } });
    expect(screen.getByText('有未保存的修改')).toBeInTheDocument();
    expect(saveButton).toBeEnabled();

    fireEvent.click(saveButton);
    await screen.findByText('设置已保存');
    expect(screen.queryByText('有未保存的修改')).not.toBeInTheDocument();
    expect(saveButton).toBeDisabled();
    expect(stored.dailyNewWordLimit).toBe(7);
  });

  it('连续跳过降频只改排版时不视为未保存修改', async () => {
    renderOptions();

    const cooldownInput = await screen.findByLabelText('连续跳过降频（分钟，逗号分隔）');
    fireEvent.change(cooldownInput, { target: { value: '5,15,60' } });

    expect(screen.queryByText('有未保存的修改')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存设置' })).toBeDisabled();

    fireEvent.change(cooldownInput, { target: { value: '5, 16, 60' } });
    expect(screen.getByText('有未保存的修改')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存设置' })).toBeEnabled();
  });

  it('有未保存修改时在离开页面前触发浏览器提示', async () => {
    const addEventListener = vi.spyOn(window, 'addEventListener');
    renderOptions();

    const limitInput = await screen.findByLabelText('每日新词上限');
    fireEvent.change(limitInput, { target: { value: '8' } });

    await waitFor(() => {
      expect(addEventListener).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    });
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('恢复默认需要二次确认，确认后调用 resetAppSettings', async () => {
    renderOptions();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '恢复默认' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/确定要恢复默认学习设置吗/)).toBeInTheDocument();
    expect(mocks.resetAppSettings).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: '恢复默认' }));

    await waitFor(() => {
      expect(mocks.resetAppSettings).toHaveBeenCalledTimes(1);
    });
  });

  it('取消恢复默认不调用 resetAppSettings', async () => {
    renderOptions();
    await screen.findByRole('button', { name: '恢复默认' });

    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.resetAppSettings).not.toHaveBeenCalled();
  });

  it('恢复默认后重新读取失败时不把当前显示状态报告为成功', async () => {
    mocks.getAppSettings
      .mockResolvedValueOnce({ ...SAMPLE_SETTINGS })
      .mockRejectedValueOnce(new Error('重新读取失败'))
      .mockResolvedValue({ ...DEFAULT_SETTINGS });
    renderOptions();
    await screen.findByRole('button', { name: '恢复默认' });

    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复默认' }));
    await screen.findByText(/加载失败：重新读取失败/);
    expect(
      screen.getByText('默认设置已恢复，但重新读取失败；当前显示状态未确认'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText('重试'));

    await screen.findByText('默认设置已恢复，但重新读取失败；当前显示状态未确认');
    expect(screen.queryByText('已恢复默认设置')).not.toBeInTheDocument();
  });

  it('长视频定时学习关闭时间隔输入框禁用', async () => {
    renderOptions();
    await waitFor(() => {
      expect(screen.getByText('长视频定时学习间隔（开启后，分钟）')).toBeInTheDocument();
    });

    const intervalInput = screen.getByDisplayValue('10') as HTMLInputElement;
    expect(intervalInput.disabled).toBe(true);
  });

  // ── AC2：网站管理 ────────────────────────────────────────

  it('手动添加 HTTPS 网站后申请精确 hostname 权限并刷新列表（Issue #16）', async () => {
    permissionsContains.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    mocks.listSites.mockResolvedValueOnce({ sites: [] }).mockResolvedValueOnce({
      sites: [
        {
          hostname: 'example.com',
          settings: {
            enabled: true,
            mode: 'basic-web' as const,
            firstQuestionPending: true,
          },
        },
      ],
    });

    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: ' https://Example.COM/learn?q=1 ' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    await waitFor(() => {
      expect(chrome.permissions.request).toHaveBeenCalledWith({
        origins: ['https://example.com/*'],
      });
      expect(mocks.addCustomSite).toHaveBeenCalledWith('example.com');
      expect(screen.getByText('example.com')).toBeInTheDocument();
    });
  });

  it('添加默认已启用的专属网站时物化记录并刷新列表', async () => {
    mocks.getSiteState.mockResolvedValue({
      hostname: 'www.youtube.com',
      enabled: true,
      mode: 'full-adaptation',
      firstQuestionPending: true,
    });
    mocks.listSites.mockResolvedValueOnce({ sites: [] }).mockResolvedValueOnce({
      sites: [
        {
          hostname: 'youtube.com',
          settings: {
            enabled: true,
            mode: 'full-adaptation' as const,
            firstQuestionPending: true,
          },
        },
      ],
    });

    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: 'https://www.youtube.com/watch?v=x' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    await waitFor(() => {
      expect(mocks.enableSite).toHaveBeenCalledWith('www.youtube.com');
      expect(screen.getByText('youtube.com')).toBeInTheDocument();
    });
  });

  it('权限被撤销时与 Popup 一致显示未启用和需要权限', async () => {
    permissionsContains.mockResolvedValue(false);
    mocks.listSites.mockResolvedValue({
      sites: [
        {
          hostname: 'example.com',
          settings: {
            enabled: true,
            mode: 'basic-web' as const,
            firstQuestionPending: false,
          },
        },
      ],
    });

    await renderOptionsAndOpenTab('网站管理');

    const hostname = await screen.findByText('example.com');
    const row = hostname.closest('.bingeup-site-row');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('未启用')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('需要权限')).toBeInTheDocument();
  });

  it('非 HTTPS 地址显示拒绝原因且不申请权限', async () => {
    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: 'http://example.com/page' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    expect(await screen.findByText('仅支持普通 HTTPS 网站。')).toBeInTheDocument();
    expect(permissionsRequest).not.toHaveBeenCalled();
  });

  it('非法地址显示校验原因且不读取或写入站点', async () => {
    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: 'not a valid host /' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    expect(await screen.findByText('请输入有效的网站地址。')).toBeInTheDocument();
    expect(mocks.getSiteState).not.toHaveBeenCalled();
    expect(mocks.addCustomSite).not.toHaveBeenCalled();
  });

  it('重复添加已有权限的自定义网站时提示已启用且不重复授权或写入', async () => {
    mocks.getSiteState.mockResolvedValue({
      hostname: 'example.com',
      enabled: true,
      mode: 'basic-web',
      firstQuestionPending: false,
    });
    mocks.listSites.mockResolvedValue({
      sites: [
        {
          hostname: 'example.com',
          settings: {
            enabled: true,
            mode: 'basic-web' as const,
            firstQuestionPending: false,
          },
        },
      ],
    });
    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: 'example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    expect(await screen.findByText('网站 example.com 已启用')).toBeInTheDocument();
    expect(permissionsRequest).not.toHaveBeenCalled();
    expect(mocks.addCustomSite).not.toHaveBeenCalled();
  });

  it('拒绝网站权限时显示失败原因且不写入站点', async () => {
    permissionsContains.mockResolvedValue(false);
    permissionsRequest.mockResolvedValue(false);
    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: 'example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    expect(await screen.findByText('未授予访问权限，无法加入该网站。')).toBeInTheDocument();
    expect(mocks.addCustomSite).not.toHaveBeenCalled();
  });

  it('站点写入失败时显示错误并撤销本次新授予的精确权限', async () => {
    permissionsContains.mockResolvedValue(false);
    mocks.addCustomSite.mockRejectedValue(new Error('storage 不可用'));
    await renderOptionsAndOpenTab('网站管理');

    const input = await screen.findByRole('textbox', { name: '网站地址' });
    fireEvent.change(input, { target: { value: 'example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '添加网站' }));

    expect(await screen.findByText('加入失败：storage 不可用')).toBeInTheDocument();
    expect(permissionsRemove).toHaveBeenCalledWith({
      origins: ['https://example.com/*'],
    });
  });

  it('显示已配置的网站列表与兼容模式（AC2）', async () => {
    mocks.listSites.mockResolvedValue(SAMPLE_SITES);

    await renderOptionsAndOpenTab('网站管理');
    await waitFor(() => {
      expect(screen.getByText('bilibili.com')).toBeInTheDocument();
    });

    expect(screen.getByText('example.com')).toBeInTheDocument();
    expect(screen.getByText('完整适配')).toBeInTheDocument();
    expect(screen.getByText('基础网页')).toBeInTheDocument();
  });

  it('基础网页模式显示触发开关（AC2）', async () => {
    mocks.listSites.mockResolvedValue(SAMPLE_SITES);

    await renderOptionsAndOpenTab('网站管理');
    await waitFor(() => {
      expect(screen.getByText('example.com')).toBeInTheDocument();
    });

    expect(screen.getByText('页面加载触发')).toBeInTheDocument();
    expect(screen.getByText('滚动触发')).toBeInTheDocument();
  });

  it('刷新网站列表时保留学习设置草稿，不自动保存', async () => {
    mocks.listSites.mockResolvedValueOnce(SAMPLE_SITES).mockResolvedValueOnce({
      sites: SAMPLE_SITES.sites.map((entry) => ({
        ...entry,
        settings: { ...entry.settings, enabled: false },
      })),
    });
    await renderOptionsAndOpenTab('学习设置');
    fireEvent.change(screen.getByRole('spinbutton', { name: '每日新词上限' }), {
      target: { value: '17' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: /连续跳过降频/ }), {
      target: { value: '7， 12，' },
    });
    fireEvent.click(screen.getByRole('tab', { name: '网站管理' }));
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    expect(await screen.findByRole('switch', { name: '开启 bilibili.com' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(17);
    expect(screen.getByRole('textbox', { name: /连续跳过降频/ })).toHaveValue('7， 12，');
    expect(screen.getByText('有未保存的修改')).toBeInTheDocument();
    expect(mocks.setAppSettings).not.toHaveBeenCalled();
    expect(mocks.getAppSettings).toHaveBeenCalledTimes(1);
  });

  it('已修改网站但刷新失败时提示状态未确认，且不丢失学习设置草稿', async () => {
    mocks.listSites
      .mockResolvedValueOnce(SAMPLE_SITES)
      .mockRejectedValueOnce(new Error('读取失败'));
    await renderOptionsAndOpenTab('学习设置');
    fireEvent.change(screen.getByRole('spinbutton', { name: '每日新词上限' }), {
      target: { value: '17' },
    });
    fireEvent.click(screen.getByRole('tab', { name: '网站管理' }));
    fireEvent.click(screen.getByRole('switch', { name: '页面加载触发' }));
    expect(await screen.findByRole('status')).toHaveTextContent('网站列表刷新失败');
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(17);
    expect(mocks.setAppSettings).not.toHaveBeenCalled();
  });

  it('较早发出的请求晚到时，不覆盖后一次网站刷新结果', async () => {
    const slow = deferred<typeof SAMPLE_SITES>();
    mocks.listSites
      .mockResolvedValueOnce(SAMPLE_SITES)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({
        sites: SAMPLE_SITES.sites.map((entry) => ({
          ...entry,
          settings: { ...entry.settings, enabled: false },
        })),
      });
    await renderOptionsAndOpenTab('网站管理');
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    await waitFor(() => expect(mocks.listSites).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('switch', { name: '关闭 example.com' }));
    await screen.findByRole('switch', { name: '开启 example.com' });
    await act(async () => slow.resolve(SAMPLE_SITES));
    expect(screen.getByRole('switch', { name: '开启 example.com' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('已关闭网站 example.com');
  });

  it('无草稿时刷新网站，同步其他页面已保存的词库与学习水平', async () => {
    let persisted: AppSettings = { ...SAMPLE_SETTINGS };
    mocks.getAppSettings.mockImplementation(async () => ({ ...persisted }));
    mocks.setAppSettings.mockImplementation(async (next: AppSettings) => {
      persisted = next;
      return next;
    });
    mocks.listSites.mockResolvedValueOnce(SAMPLE_SITES).mockResolvedValueOnce({
      sites: SAMPLE_SITES.sites.map((entry) => ({
        ...entry,
        settings: { ...entry.settings, enabled: false },
      })),
    });

    await renderOptionsAndOpenTab('网站管理');
    persisted = { ...persisted, selectedDeckId: 'deck-cet4', selfRatedLevel: 'advanced' };
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    await screen.findByRole('switch', { name: '开启 bilibili.com' });
    expect(mocks.setAppSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: '每日新词上限' }), {
      target: { value: '17' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));

    expect(await screen.findByText('设置已保存')).toBeInTheDocument();
    expect(persisted).toMatchObject({
      dailyNewWordLimit: 17,
      selectedDeckId: 'deck-cet4',
      selfRatedLevel: 'advanced',
    });
  });

  it('网站刷新期间开始编辑，学习设置的晚到读取不会覆盖新草稿', async () => {
    const slow = deferred<AppSettings>();
    mocks.getAppSettings.mockResolvedValueOnce(SAMPLE_SETTINGS).mockReturnValueOnce(slow.promise);
    mocks.listSites.mockResolvedValueOnce(SAMPLE_SITES).mockResolvedValueOnce({
      sites: SAMPLE_SITES.sites.map((entry) => ({
        ...entry,
        settings: { ...entry.settings, enabled: false },
      })),
    });

    await renderOptionsAndOpenTab('网站管理');
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    await screen.findByRole('switch', { name: '开启 bilibili.com' });
    expect(mocks.getAppSettings).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: '每日新词上限' }), {
      target: { value: '17' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: /连续跳过降频/ }), {
      target: { value: '7， 12，' },
    });
    await act(async () => slow.resolve({ ...SAMPLE_SETTINGS, dailyNewWordLimit: 11 }));

    expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(17);
    expect(screen.getByRole('textbox', { name: /连续跳过降频/ })).toHaveValue('7， 12，');
    expect(screen.getByText('有未保存的修改')).toBeInTheDocument();
    expect(mocks.setAppSettings).not.toHaveBeenCalled();
  });

  it('后台学习设置读取失败不影响网站刷新或当前设置', async () => {
    mocks.getAppSettings
      .mockResolvedValueOnce(SAMPLE_SETTINGS)
      .mockRejectedValueOnce(new Error('读取学习设置失败'));
    mocks.listSites.mockResolvedValueOnce(SAMPLE_SITES).mockResolvedValueOnce({
      sites: SAMPLE_SITES.sites.map((entry) => ({
        ...entry,
        settings: { ...entry.settings, enabled: false },
      })),
    });

    await renderOptionsAndOpenTab('网站管理');
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    expect(await screen.findByRole('switch', { name: '开启 bilibili.com' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('已关闭网站 bilibili.com');
    expect(mocks.getAppSettings).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));

    expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(5);
    expect(screen.getByRole('button', { name: '保存设置' })).toBeDisabled();
    expect(mocks.setAppSettings).not.toHaveBeenCalled();
  });

  it('两个网站刷新逆序完成时，过期的学习设置读取不覆盖最新值', async () => {
    const slow = deferred<AppSettings>();
    mocks.getAppSettings
      .mockResolvedValueOnce(SAMPLE_SETTINGS)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ ...SAMPLE_SETTINGS, dailyNewWordLimit: 17 });
    const disabled = {
      ...SAMPLE_SITES.sites[0]!,
      settings: {
        ...SAMPLE_SITES.sites[0]!.settings,
        enabled: false,
      },
    };
    mocks.listSites
      .mockResolvedValueOnce(SAMPLE_SITES)
      .mockResolvedValueOnce({ sites: [disabled, SAMPLE_SITES.sites[1]!] })
      .mockResolvedValueOnce({
        sites: SAMPLE_SITES.sites.map((entry) => ({
          ...entry,
          settings: { ...entry.settings, enabled: false },
        })),
      });

    await renderOptionsAndOpenTab('网站管理');
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    await screen.findByRole('switch', { name: '开启 bilibili.com' });
    fireEvent.click(screen.getByRole('switch', { name: '关闭 example.com' }));
    await screen.findByRole('switch', { name: '开启 example.com' });
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    await waitFor(() =>
      expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(17),
    );
    await act(async () => slow.resolve({ ...SAMPLE_SETTINGS, dailyNewWordLimit: 11 }));

    expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(17);
    expect(screen.getByRole('button', { name: '保存设置' })).toBeDisabled();
    expect(mocks.setAppSettings).not.toHaveBeenCalled();
  });

  it('网站触发的后台读取晚于显式保存时，不还原已经保存的设置', async () => {
    const slow = deferred<AppSettings>();
    let persisted: AppSettings = { ...SAMPLE_SETTINGS };
    mocks.getAppSettings
      .mockImplementation(async () => ({ ...persisted }))
      .mockResolvedValueOnce(SAMPLE_SETTINGS)
      .mockReturnValueOnce(slow.promise);
    mocks.setAppSettings.mockImplementation(async (next: AppSettings) => {
      persisted = next;
      return next;
    });
    mocks.listSites.mockResolvedValueOnce(SAMPLE_SITES).mockResolvedValue({
      sites: SAMPLE_SITES.sites.map((entry) => ({
        ...entry,
        settings: { ...entry.settings, enabled: false },
      })),
    });

    await renderOptionsAndOpenTab('网站管理');
    fireEvent.click(screen.getByRole('switch', { name: '关闭 bilibili.com' }));
    await screen.findByRole('switch', { name: '开启 bilibili.com' });
    expect(mocks.getAppSettings).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: '每日新词上限' }), {
      target: { value: '17' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));
    await screen.findByText('设置已保存');
    await act(async () => slow.resolve({ ...SAMPLE_SETTINGS, dailyNewWordLimit: 11 }));

    expect(persisted.dailyNewWordLimit).toBe(17);
    expect(screen.getByRole('spinbutton', { name: '每日新词上限' })).toHaveValue(17);
    expect(screen.getByRole('button', { name: '保存设置' })).toBeDisabled();
  });

  it('已配置网站可以关闭并在保存后刷新状态', async () => {
    mocks.listSites.mockResolvedValueOnce(SAMPLE_SITES).mockResolvedValueOnce({
      sites: SAMPLE_SITES.sites.map((entry) =>
        entry.hostname === 'bilibili.com'
          ? { ...entry, settings: { ...entry.settings, enabled: false } }
          : entry,
      ),
    });

    await renderOptionsAndOpenTab('网站管理');
    const host = await screen.findByText('bilibili.com');
    const row = host.closest('.bingeup-site-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('switch', { name: '关闭 bilibili.com' }));

    await waitFor(() => {
      expect(mocks.setSiteEnabled).toHaveBeenCalledWith('bilibili.com', false);
      expect(screen.getByText('已关闭网站 bilibili.com')).toBeInTheDocument();
    });
  });

  it('基础网页模式的页面加载与滚动触发可以独立保存', async () => {
    mocks.listSites.mockResolvedValue(SAMPLE_SITES);

    await renderOptionsAndOpenTab('网站管理');
    const host = await screen.findByText('example.com');
    const row = host.closest('.bingeup-site-row') as HTMLElement;
    const pageLoad = within(row).getByRole('switch', { name: '页面加载触发' });
    const scroll = within(row).getByRole('switch', { name: '滚动触发' });

    expect(pageLoad).toBeEnabled();
    expect(scroll).toBeEnabled();
    fireEvent.click(pageLoad);
    fireEvent.click(scroll);

    await waitFor(() => {
      expect(mocks.updateSiteTriggers).toHaveBeenNthCalledWith(1, 'example.com', {
        pageLoadTrigger: false,
      });
      expect(mocks.updateSiteTriggers).toHaveBeenNthCalledWith(2, 'example.com', {
        scrollTrigger: true,
      });
    });
  });

  it('删除网站需要确认，确认后调用 removeSite（AC2 / AC5）', async () => {
    mocks.listSites.mockResolvedValue(SAMPLE_SITES);
    mocks.removeSite.mockResolvedValue({ released: false });

    await renderOptionsAndOpenTab('网站管理');
    await waitFor(() => {
      expect(screen.getByText('bilibili.com')).toBeInTheDocument();
    });

    // bilibili.com 对应的删除按钮
    const deleteButtons = screen.getAllByRole('button', { name: '删除' });
    fireEvent.click(deleteButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/确定要删除 bilibili.com 吗/)).toBeInTheDocument();
    expect(mocks.removeSite).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));

    await waitFor(() => {
      expect(mocks.removeSite).toHaveBeenCalledTimes(1);
    });
    expect(mocks.removeSite.mock.calls[0]![0]).toBe('bilibili.com');
  });

  it('取消删除网站时不调用 removeSite', async () => {
    mocks.listSites.mockResolvedValue(SAMPLE_SITES);

    await renderOptionsAndOpenTab('网站管理');
    const host = await screen.findByText('bilibili.com');
    const row = host.closest('.bingeup-site-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: '删除' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.removeSite).not.toHaveBeenCalled();
  });

  // ── AC4：数据管理 ────────────────────────────────────────

  it('正常首屏和网站分区不预取诊断，首次进入数据分区才读取', async () => {
    renderOptions();
    await screen.findByRole('tab', { name: '学习设置' });
    await waitFor(() => expect(mocks.getAppSettings).toHaveBeenCalled());
    expect(mocks.getStorageDiagnostics).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: '网站管理' }));
    await Promise.resolve();
    expect(mocks.getStorageDiagnostics).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: '数据管理' }));
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(1));
  });

  it('手动刷新和重新进入数据分区都会读取最新诊断', async () => {
    await renderOptionsAndOpenTab('数据管理');
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: '刷新' }));
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    fireEvent.click(screen.getByRole('tab', { name: '数据管理' }));
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(3));
  });

  it('主加载失败时仍会在错误分支读取诊断', async () => {
    mocks.getAppSettings.mockRejectedValueOnce(new Error('数据库打开失败'));
    renderOptions();

    expect(await screen.findByText(/加载失败：数据库打开失败/)).toBeInTheDocument();
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('存档读取状态')).toBeInTheDocument();
  });

  it('两个诊断请求逆序结束只更新最新结果并正确结束 loading', async () => {
    const first = deferred<StorageDiagnostics>();
    const second = deferred<StorageDiagnostics>();
    mocks.getStorageDiagnostics
      .mockReset()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    renderOptions();
    fireEvent.click(await screen.findByRole('tab', { name: '数据管理' }));
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: '读取中…' })).toBeDisabled();

    fireEvent.click(screen.getByRole('tab', { name: '学习设置' }));
    fireEvent.click(screen.getByRole('tab', { name: '数据管理' }));
    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(2));

    second.resolve({ ...SAMPLE_DIAGNOSTICS, extensionId: 'latest-extension' });
    expect(await screen.findByText(/latest-extension · v/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新' })).toBeEnabled());

    first.reject(new Error('旧请求失败'));
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新' })).toBeEnabled());
    expect(screen.queryByText('旧请求失败')).not.toBeInTheDocument();
    expect(screen.getByText(/latest-extension · v/)).toBeInTheDocument();
  });

  it('数据管理展示启动读取、当前记录和自动快照状态', async () => {
    await renderOptionsAndOpenTab('数据管理');

    await waitFor(() => expect(mocks.getStorageDiagnostics).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('存档读取状态')).toBeInTheDocument();
    expect(screen.getByText('启动已读取到存档')).toBeInTheDocument();
    expect(
      screen.getAllByText(/卡 18 · 复习日志 13 · 会话 20 · 行为事件 2 · 单词 0 · 词库 0/).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('未使用快照')).toBeInTheDocument();
    expect(screen.getAllByText('自报认识 11 · 短期 2 · 长期 5').length).toBeGreaterThan(0);
    expect(screen.getByText(/w-ask/)).toBeInTheDocument();
    expect(screen.getByText(/完整 ·/)).toBeInTheDocument();
    expect(screen.getByText('最近启动记录')).toBeInTheDocument();
  });

  it('分别展示最近数据库提交、快照成功、版本戳和逐类计数', async () => {
    await renderOptionsAndOpenTab('数据管理');

    expect(await screen.findByText('健康状态')).toBeInTheDocument();
    expect(getDiagnosticRow('最近数据库提交')).not.toHaveTextContent('—');
    expect(getDiagnosticRow('最近快照成功')).not.toHaveTextContent('尚无成功快照');
    expect(getDiagnosticRow('数据库修订')).toHaveTextContent(
      '修订 9 · 代次 current-db-generation · 已备份',
    );
    expect(getDiagnosticRow('快照修订')).toHaveTextContent('修订 8 · 代次 snapshot-db-generation');
    expect(getDiagnosticRow('快照计数')).toHaveTextContent(
      '卡 18 · 复习日志 13 · 会话 20 · 行为事件 2 · 单词 0 · 词库 0',
    );
  });

  it('展示实际存储权限、持久化状态、空间估算和本地备份字节', async () => {
    await renderOptionsAndOpenTab('数据管理');

    expect(await screen.findByText('存储权限')).toBeInTheDocument();
    expect(getDiagnosticRow('存储权限')).toHaveTextContent('unlimitedStorage 已授权');
    expect(getDiagnosticRow('持久化状态')).toHaveTextContent('未持久化');
    expect(getDiagnosticRow('空间估算')).toHaveTextContent('已用 1.00 MB · 估算配额 10.0 MB');
    expect(getDiagnosticRow('本地备份')).toHaveTextContent('2.00 KB');
  });

  it('容量读取失败时独立显示错误且保留其他诊断', async () => {
    mocks.getStorageDiagnostics.mockResolvedValue({
      ...SAMPLE_DIAGNOSTICS,
      capacity: {
        unlimitedStorage: null,
        persisted: null,
        errors: ['空间估算失败：unavailable'],
      },
    });

    await renderOptionsAndOpenTab('数据管理');

    expect(await screen.findByText('容量诊断问题')).toBeInTheDocument();
    expect(screen.getByText('空间估算失败：unavailable')).toBeInTheDocument();
    expect(getDiagnosticRow('存储权限')).toHaveTextContent('—');
    expect(getDiagnosticRow('最近数据库提交')).not.toHaveTextContent('—');
  });

  it('展示恢复前后获得的完整分类计数', async () => {
    const restoredStartup = {
      ...SAMPLE_DIAGNOSTICS.startup!,
      restoredFromSnapshot: true,
      restoreBeforeCounts: {
        cards: 0,
        reviewLogs: 0,
        sessionLogs: 0,
        behaviorEvents: 0,
        words: 0,
        decks: 0,
      },
      restoreAfterCounts: {
        cards: 18,
        reviewLogs: 13,
        sessionLogs: 20,
        behaviorEvents: 2,
        words: 4,
        decks: 3,
      },
    };
    mocks.getStorageDiagnostics.mockResolvedValue({
      ...SAMPLE_DIAGNOSTICS,
      startup: restoredStartup,
      history: [restoredStartup],
    });

    await renderOptionsAndOpenTab('数据管理');

    expect(await screen.findByText('恢复前计数')).toBeInTheDocument();
    expect(getDiagnosticRow('恢复前计数')).toHaveTextContent(
      '卡 0 · 复习日志 0 · 会话 0 · 行为事件 0 · 单词 0 · 词库 0',
    );
    expect(getDiagnosticRow('恢复后计数')).toHaveTextContent(
      '卡 18 · 复习日志 13 · 会话 20 · 行为事件 2 · 单词 4 · 词库 3',
    );
    const historyBlock = screen
      .getByText('最近启动记录')
      .closest('.bingeup-diagnostics-history-block');
    expect(historyBlock).toHaveTextContent(/恢复前 卡 0/);
    expect(historyBlock).toHaveTextContent(/恢复后 卡 18/);
  });

  it('没有恢复前后读数时显示未知值而不是零', async () => {
    await renderOptionsAndOpenTab('数据管理');

    expect(await screen.findByText('恢复前计数')).toBeInTheDocument();
    expect(getDiagnosticRow('恢复前计数')).toHaveTextContent(/^恢复前计数—$/);
    expect(getDiagnosticRow('恢复后计数')).toHaveTextContent(/^恢复后计数—$/);
  });

  it('显示健康隔离状态、健康问题和独立错误原因', async () => {
    mocks.getStorageDiagnostics.mockResolvedValue({
      ...SAMPLE_DIAGNOSTICS,
      startup: {
        ...SAMPLE_DIAGNOSTICS.startup!,
        snapshotSaveError: '无法写入快照',
        snapshotSaveErrorAt: 1_700_000_011_000,
      },
      health: {
        ...SAMPLE_DIAGNOSTICS.health!,
        status: 'isolated',
        issues: [
          {
            code: 'restore-failed',
            message: '快照恢复校验失败',
            failedAt: 1_700_000_010_500,
          },
        ],
      },
    });

    await renderOptionsAndOpenTab('数据管理');

    expect(await screen.findByText('存档健康检查已隔离')).toBeInTheDocument();
    expect(screen.getByText('健康检查问题')).toBeInTheDocument();
    expect(screen.getByText(/快照恢复校验失败/)).toBeInTheDocument();
    expect(screen.getByText('错误原因')).toBeInTheDocument();
    expect(screen.getByText('快照保存')).toBeInTheDocument();
    expect(screen.getByText('无法写入快照')).toBeInTheDocument();
  });

  it('元数据非法隔离时在数据面板复用两步确认重建入口', async () => {
    mocks.getStorageDiagnostics.mockResolvedValue({
      ...SAMPLE_DIAGNOSTICS,
      health: {
        ...SAMPLE_DIAGNOSTICS.health!,
        status: 'isolated',
        issues: [{ code: 'metadata-invalid', message: '数据库元数据缺失或无效' }],
      },
    });

    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '清除本地数据并重建' }));

    const firstDialog = await screen.findByRole('dialog');
    fireEvent.click(within(firstDialog).getByRole('button', { name: '继续' }));
    const secondDialog = await screen.findByRole('dialog');
    fireEvent.click(within(secondDialog).getByRole('button', { name: '确定执行' }));

    await waitFor(() => expect(mocks.rebuildDatabase).toHaveBeenCalledTimes(1));
  });

  it('当前记录少于启动读取时给出丢档警告', async () => {
    mocks.getStorageDiagnostics.mockResolvedValue({
      ...SAMPLE_DIAGNOSTICS,
      current: {
        readAt: 1_700_000_010_000,
        counts: { cards: 3, reviewLogs: 2, sessionLogs: 1, behaviorEvents: 2, words: 0, decks: 0 },
      },
    });

    await renderOptionsAndOpenTab('数据管理');
    expect(await screen.findByText('当前数据少于启动读取')).toBeInTheDocument();
  });

  it('点击导出数据调用 exportData（AC4）', async () => {
    // jsdom 未实现 blob URL 导航，stub 掉 anchor.click 避免噪声日志
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const payload: Partial<ExportPayload> = {
      version: 1,
      exportedAt: 0,
      authoritativeState: {} as never,
      data: {} as never,
    };
    mocks.exportData.mockResolvedValue(payload);

    await renderOptionsAndOpenTab('数据管理');
    await waitFor(() => {
      expect(screen.getByText('导出数据')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('导出数据'));

    await waitFor(() => {
      expect(mocks.exportData).toHaveBeenCalledTimes(1);
    });
    // 验证下载锚点被触发（已 stub 避免 jsdom 导航噪声）
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('快照导出显示原生成日期和实际分类数量，提示核对精简明细', async () => {
    mocks.exportRecoverySnapshot.mockReset();
    mocks.exportRecoverySnapshot.mockResolvedValue({
      version: 1,
      exportedAt: Date.UTC(2026, 9, 1),
      authoritativeState: {},
      data: { cards: [{ id: 'saved-card' }], reviewLogs: [], sessionLogs: [], behaviorEvents: [] },
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '导出当前自动快照' }));
    expect(await screen.findByText(/自动快照已导出：生成于/)).toHaveTextContent(
      '卡 1、复习日志 0、会话 0、行为事件 0',
    );
    expect(screen.getByText(/自动快照已导出：生成于/)).toHaveTextContent('快照可能精简了明细');
    expect((click.mock.contexts[0] as HTMLAnchorElement | undefined)?.download).toBe(
      'bingeup-snapshot-current-2026-10-01.json',
    );
  });

  it('当前和上一代快照分别导出，失败显示错误且不执行导入', async () => {
    mocks.exportRecoverySnapshot.mockReset();
    mocks.exportRecoverySnapshot.mockRejectedValueOnce(new Error('所选自动快照不存在'));
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '导出上一代快照' }));
    await waitFor(() => expect(mocks.exportRecoverySnapshot).toHaveBeenCalledWith('previous'));
    expect(await screen.findByText('导出失败：所选自动快照不存在')).toBeInTheDocument();
    mocks.exportRecoverySnapshot.mockRejectedValueOnce(new Error('自动快照校验失败'));
    fireEvent.click(screen.getByRole('button', { name: '导出当前自动快照' }));
    await waitFor(() => expect(mocks.exportRecoverySnapshot).toHaveBeenCalledWith('current'));
    expect(await screen.findByText('导出失败：自动快照校验失败')).toBeInTheDocument();
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('清除学习进度需要原版 Modal 二次确认，取消不执行（AC4）', async () => {
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '清除学习进度' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/确定要清除所有学习进度吗/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.clearLearningProgress).not.toHaveBeenCalled();
  });

  it('确认后清除学习进度调用 clearLearningProgress（AC4）', async () => {
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '清除学习进度' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '清除学习进度' }));

    await waitFor(() => {
      expect(mocks.clearLearningProgress).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('清除学习进度后快照失败时显示未确认警告', async () => {
    mocks.clearLearningProgress.mockResolvedValue({
      ok: true,
      errors: [],
      warnings: ['操作结果待确认，存档保持隔离，请明确重做清除。'],
    });
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '清除学习进度' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '清除学习进度' }));

    expect(await screen.findByText(/操作结果待确认.*请明确重做清除/)).toBeInTheDocument();
  });

  it('清除全部数据需要二次确认（AC4）', async () => {
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '清除全部数据' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/确定要清除全部本地数据吗/)).toBeInTheDocument();
    expect(within(dialog).getByText(/内置词库仍可继续使用/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.clearAllData).not.toHaveBeenCalled();
  });

  it('确认后清除全部数据调用 clearAllData（AC4）', async () => {
    await renderOptionsAndOpenTab('数据管理');
    fireEvent.click(await screen.findByRole('button', { name: '清除全部数据' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '清除全部数据' }));

    await waitFor(() => {
      expect(mocks.clearAllData).toHaveBeenCalledTimes(1);
    });
  });

  it('替换前只显示所选备份的日期与汇总，取消后改选空备份不会沿用旧摘要', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const exportedAt = Date.UTC(2026, 9, 1, 12);
    const backup = {
      version: 1,
      exportedAt,
      authoritativeState: { appSettings: SAMPLE_SETTINGS, sites: {}, onboardingCompleted: true },
      data: {
        cards: [{ id: 'private-card' }],
        reviewLogs: [{}, {}],
        sessionLogs: [{}],
        behaviorEvents: [{}, {}, {}],
        words: [],
        decks: [],
      },
    };
    const select = (payload: unknown) =>
      fireEvent.change(input, {
        target: { files: [new File([JSON.stringify(payload)], 'backup.json')] },
      });
    select(backup);
    const first = await screen.findByRole('dialog');
    expect(first).toHaveTextContent(
      new Date(exportedAt).toLocaleString('zh-CN', { hour12: false }),
    );
    expect(first).toHaveTextContent('卡 1、复习日志 2、会话 1、行为事件 3');
    expect(first).not.toHaveTextContent('private-card');
    expect(first).toHaveTextContent('完整替换当前本地数据');
    fireEvent.click(within(first).getByRole('button', { name: '取消' }));
    expect(mocks.importData).not.toHaveBeenCalled();

    const empty = {
      ...backup,
      data: { ...backup.data, cards: [], reviewLogs: [], sessionLogs: [], behaviorEvents: [] },
    };
    mocks.importData.mockResolvedValue({ ok: true, errors: [], warnings: [] });
    select(empty);
    const second = await screen.findByRole('dialog');
    expect(second).toHaveTextContent('卡 0、复习日志 0、会话 0、行为事件 0');
    expect(mocks.importData).not.toHaveBeenCalled();
    fireEvent.click(within(second).getByRole('button', { name: '恢复数据' }));
    expect(await screen.findByText('数据导入成功')).toBeInTheDocument();
    expect(mocks.importData).toHaveBeenCalledTimes(1);
    expect(mocks.importData).toHaveBeenCalledWith(empty);
  });

  function backupAt(exportedAt: number): ExportPayload {
    return {
      version: 1,
      exportedAt,
      authoritativeState: { appSettings: SAMPLE_SETTINGS, sites: {}, onboardingCompleted: true },
      data: {
        cards: [],
        reviewLogs: [],
        sessionLogs: [],
        behaviorEvents: [],
        words: [],
        decks: [],
      },
    };
  }

  function selectBackup(file: File) {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
  }

  it('较早的备份读取较晚完成时，确认只导入最后选择的备份', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const older = backupAt(1_700_000_000_000);
    const latest = backupAt(1_700_000_100_000);
    const firstRead = deferred<string>();
    const firstFile = new File([], 'older.json');
    vi.spyOn(firstFile, 'text').mockReturnValue(firstRead.promise);
    mocks.importData.mockResolvedValue({ ok: true, errors: [], warnings: [] });

    selectBackup(firstFile);
    selectBackup(new File([JSON.stringify(latest)], 'latest.json'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('latest.json');
    await act(async () => firstRead.resolve(JSON.stringify(older)));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('latest.json');
    expect(dialog).not.toHaveTextContent('older.json');
    expect(mocks.importData).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复数据' }));

    expect(await screen.findByText('数据导入成功')).toBeInTheDocument();
    expect(mocks.importData).toHaveBeenCalledExactlyOnceWith(latest);
    expect(mocks.getAppSettings).toHaveBeenCalledTimes(2);
  });

  it('忽略过期的读取错误，不影响正在确认的备份', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const firstRead = deferred<string>();
    const firstFile = new File([], 'unreadable.json');
    vi.spyOn(firstFile, 'text').mockReturnValue(firstRead.promise);
    const latest = backupAt(1_700_000_100_000);

    selectBackup(firstFile);
    selectBackup(new File([JSON.stringify(latest)], 'latest.json'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('latest.json');
    await act(async () => firstRead.reject(new Error('旧备份读不到')));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('latest.json');
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('最新备份解析失败时，过期读取不能覆盖错误提示或打开确认', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const firstRead = deferred<string>();
    const firstFile = new File([], 'older.json');
    vi.spyOn(firstFile, 'text').mockReturnValue(firstRead.promise);

    selectBackup(firstFile);
    selectBackup(new File(['{not-json'], 'broken.json'));
    expect(await screen.findByRole('alert')).toHaveTextContent('文件不是有效的 JSON');
    await act(async () => firstRead.resolve(JSON.stringify(backupAt(1_700_000_000_000))));

    expect(screen.getByRole('alert')).toHaveTextContent('文件不是有效的 JSON');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('取消最新备份时过期读取不会重开对话框，且仍可重选同一个文件', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const firstRead = deferred<string>();
    const firstFile = new File([], 'older.json');
    vi.spyOn(firstFile, 'text').mockReturnValue(firstRead.promise);
    const latestFile = new File([JSON.stringify(backupAt(1_700_000_100_000))], 'latest.json');

    selectBackup(firstFile);
    selectBackup(latestFile);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await act(async () => firstRead.resolve(JSON.stringify(backupAt(1_700_000_000_000))));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.importData).not.toHaveBeenCalled();

    selectBackup(latestFile);
    expect(await screen.findByRole('dialog')).toHaveTextContent('latest.json');
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('改选尚在读取的备份时，之前的备份不再可确认', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const latestRead = deferred<string>();
    const latestFile = new File([], 'latest.json');
    vi.spyOn(latestFile, 'text').mockReturnValue(latestRead.promise);

    selectBackup(new File([JSON.stringify(backupAt(1_700_000_000_000))], 'older.json'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('older.json');
    selectBackup(latestFile);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => latestRead.resolve(JSON.stringify(backupAt(1_700_000_100_000))));
    expect(screen.getByRole('dialog')).toHaveTextContent('latest.json');
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('备份读取完成不覆盖已经打开的其他确认对话框', async () => {
    await renderOptionsAndOpenTab('数据管理');
    const read = deferred<string>();
    const file = new File([], 'backup.json');
    vi.spyOn(file, 'text').mockReturnValue(read.promise);

    selectBackup(file);
    fireEvent.click(screen.getByRole('button', { name: '清除学习进度' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('确定要清除所有学习进度吗');
    await act(async () => read.resolve(JSON.stringify(backupAt(1_700_000_000_000))));

    expect(screen.getByRole('dialog')).toHaveTextContent('确定要清除所有学习进度吗');
    expect(mocks.importData).not.toHaveBeenCalled();
    expect(mocks.clearLearningProgress).not.toHaveBeenCalled();
  });

  it.each([null, { exportedAt: 1e30, data: {} }, { exportedAt: 0, data: { cards: 'not-array' } }])(
    '缺少有效日期或记录数组时不伪造备份摘要：%j',
    async (payload) => {
      await renderOptionsAndOpenTab('数据管理');
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, {
        target: { files: [new File([JSON.stringify(payload)], 'backup.json')] },
      });
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('无法读取备份摘要');
      expect(dialog).not.toHaveTextContent(/Invalid Date|卡 0/);
      expect(mocks.importData).not.toHaveBeenCalled();
    },
  );

  it('导入数据先校验再写入：非法 payload 显示错误不调用 reload（AC4）', async () => {
    const importResult: ImportResult = {
      ok: false,
      errors: ['备份格式无效'],
      warnings: [],
    };
    mocks.importData.mockResolvedValue(importResult);

    await renderOptionsAndOpenTab('数据管理');
    await waitFor(() => {
      expect(screen.getByText('导入数据')).toBeInTheDocument();
    });

    // 模拟文件选择
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({ version: 999 })], 'backup.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('backup.json');
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复数据' }));

    await waitFor(() => {
      expect(mocks.importData).toHaveBeenCalledTimes(1);
    });
    // 导入失败时不应显示成功通知
    await waitFor(() => {
      const feedback = screen.getByRole('alert');
      expect(feedback).toHaveTextContent(/导入失败/);
      expect(feedback.querySelector('[class*="animal-tag"]')).not.toBeNull();
    });
  });

  it('导入合法数据后显示成功通知（AC4）', async () => {
    const importResult: ImportResult = { ok: true, errors: [], warnings: [] };
    mocks.importData.mockResolvedValue(importResult);

    await renderOptionsAndOpenTab('数据管理');
    await waitFor(() => {
      expect(screen.getByText('导入数据')).toBeInTheDocument();
    });

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({ version: 1 })], 'backup.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复数据' }));

    await waitFor(() => {
      expect(mocks.importData).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      const feedback = screen.getByRole('status');
      expect(feedback).toHaveTextContent('数据导入成功');
      expect(feedback.querySelector('[class*="animal-tag"]')).not.toBeNull();
      expect(screen.getByRole('button', { name: '导入数据' }).nextElementSibling).toBe(feedback);
    });
  });

  it('取消恢复时不会覆盖当前数据', async () => {
    await renderOptionsAndOpenTab('数据管理');

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({ version: 1 })], 'backup.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('导入非 JSON 文件时显示就地错误提示', async () => {
    await renderOptionsAndOpenTab('数据管理');
    await waitFor(() => {
      expect(screen.getByText('导入数据')).toBeInTheDocument();
    });

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['{not-json'], 'broken.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      const feedback = screen.getByRole('alert');
      expect(feedback).toHaveTextContent('导入失败：文件不是有效的 JSON');
      expect(feedback.querySelector('[class*="animal-tag"]')).not.toBeNull();
    });
    expect(mocks.importData).not.toHaveBeenCalled();
  });

  it('数据库加载失败时先提供重试，并仅在两步确认后执行重建', async () => {
    mocks.getAppSettings.mockRejectedValueOnce(new Error('数据库打开失败'));
    renderOptions();
    await screen.findByText(/加载失败：数据库打开失败/);

    fireEvent.click(screen.getByRole('button', { name: '清除本地数据并重建' }));

    const firstDialog = await screen.findByRole('dialog');
    expect(within(firstDialog).getByText(/重建会永久删除全部本地用户数据/)).toBeInTheDocument();

    fireEvent.click(within(firstDialog).getByRole('button', { name: '继续' }));
    await screen.findByText(/最后确认：永久清除本地用户数据并重建/);

    const secondDialog = screen.getByRole('dialog');
    fireEvent.click(within(secondDialog).getByRole('button', { name: '确定执行' }));

    await waitFor(() => expect(mocks.rebuildDatabase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('本地数据已清除并重建')).toBeInTheDocument());
  });

  it('重建第一步取消时不执行重建', async () => {
    mocks.getAppSettings.mockRejectedValueOnce(new Error('数据库打开失败'));
    renderOptions();
    await screen.findByText(/加载失败：数据库打开失败/);

    fireEvent.click(screen.getByRole('button', { name: '清除本地数据并重建' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.rebuildDatabase).not.toHaveBeenCalled();
  });

  it('非数据库加载错误不提供破坏性重建入口', async () => {
    mocks.getAppSettings.mockRejectedValueOnce(new Error('权限查询失败'));
    renderOptions();
    await screen.findByText(/加载失败：权限查询失败/);
    expect(screen.queryByText('清除本地数据并重建')).not.toBeInTheDocument();
    expect(screen.getByText('重试')).toBeInTheDocument();
  });
});
