import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { PopupApp } from '@/ui/popup/PopupApp';
import { endOfToday } from '@/pause/pause-rules';

const mocks = vi.hoisted(() => ({
  getPopupData: vi.fn(),
  getSiteState: vi.fn(),
  enableSite: vi.fn(),
  disableSite: vi.fn(),
  setSiteEnabled: vi.fn(),
  pauseTenMinutes: vi.fn(),
  pauseToday: vi.fn(),
  resumeGlobalPause: vi.fn(),
  addCustomSite: vi.fn(),
}));

const {
  getPopupData,
  enableSite,
  disableSite,
  setSiteEnabled,
  pauseTenMinutes,
  pauseToday,
  resumeGlobalPause,
  addCustomSite,
} = mocks;

vi.mock('@/messaging/message-client', () => ({
  messageClient: {
    getPopupData: mocks.getPopupData,
    getSiteState: mocks.getSiteState,
    enableSite: mocks.enableSite,
    disableSite: mocks.disableSite,
    setSiteEnabled: mocks.setSiteEnabled,
    pauseTenMinutes: mocks.pauseTenMinutes,
    pauseToday: mocks.pauseToday,
    resumeGlobalPause: mocks.resumeGlobalPause,
    addCustomSite: mocks.addCustomSite,
  },
}));

interface TabStub {
  url: string;
  id: number;
}

function installChromeStub(tab: TabStub | null, hasPermission = true) {
  const stub = {
    tabs: {
      query: vi.fn(async () => (tab ? [tab] : [])),
      sendMessage: vi.fn(async (_tabId: number, _message: unknown): Promise<unknown> => undefined),
      create: vi.fn(async () => undefined),
    },
    permissions: {
      contains: vi.fn(async () => hasPermission),
      request: vi.fn(async () => true),
      remove: vi.fn(async () => true),
    },
    runtime: {
      getURL: vi.fn((p: string) => `chrome-extension://test-id${p}`),
      openOptionsPage: vi.fn(async () => undefined),
    },
  };
  vi.stubGlobal('chrome', stub);
  return stub;
}

describe('PopupApp — 状态显示（Issue #9 AC3/AC5）', () => {
  beforeEach(() => {
    vi.resetModules();
    getPopupData.mockReset();
    mocks.getSiteState.mockReset();
    enableSite.mockReset();
    disableSite.mockReset();
    setSiteEnabled.mockReset();
    pauseTenMinutes.mockReset();
    pauseToday.mockReset();
    resumeGlobalPause.mockReset();
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('受保护页面显示可理解状态（AC5）', async () => {
    installChromeStub({ url: 'chrome://settings/', id: 1 });
    getPopupData.mockResolvedValue({
      site: { hostname: '', enabled: false, mode: 'unsupported', firstQuestionPending: false },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    await waitFor(() => {
      expect(screen.getByText(/受保护页面/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '开始学习' })).toBeDisabled();
      expect(screen.getByText('开发工具')).toBeInTheDocument();
    });
  });

  it('存档隔离时显示告警并可打开设置页', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      storageStatus: 'isolated',
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const alert = await screen.findByRole('alert', { name: '存档隔离' });
    expect(alert).toHaveTextContent('学习记录处于隔离状态，新的学习答案不会保存');
    fireEvent.click(within(alert).getByRole('button', { name: '打开设置' }));
    expect(stub.runtime.openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it('存档正常时不显示隔离告警', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      storageStatus: 'ok',
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    expect(await screen.findByText('www.bilibili.com')).toBeInTheDocument();
    expect(screen.queryByRole('alert', { name: '存档隔离' })).not.toBeInTheDocument();
  });

  it('无活动标签时仍可独立学习，不申请网站权限或连接内容脚本', async () => {
    const stub = installChromeStub(null);
    render(<PopupApp />);
    const error = await screen.findByText('无法获取当前标签页');
    const card = error.closest('.bingeup-state-card');
    if (!(card instanceof HTMLElement)) throw new Error('找不到标签页提示卡片');
    expect(within(card).getByRole('button', { name: '重试' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '打开独立学习页' }));
    expect(stub.tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://test-id/study.html' });
    expect(stub.tabs.sendMessage).not.toHaveBeenCalled();
    expect(stub.permissions.request).not.toHaveBeenCalled();
    expect(getPopupData).not.toHaveBeenCalled();
  });

  it('加载失败后可以直接重试', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockRejectedValueOnce(new Error('临时读取失败')).mockResolvedValueOnce({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const error = await screen.findByText('加载失败：临时读取失败');
    expect(screen.queryByRole('button', { name: '打开独立学习页' })).not.toBeInTheDocument();
    const errorCard = error.closest('.bingeup-state-card');
    if (!(errorCard instanceof HTMLElement)) throw new Error('找不到加载失败卡片');
    fireEvent.click(within(errorCard).getByRole('button', { name: '重试' }));

    expect(await screen.findByText('www.bilibili.com')).toBeInTheDocument();
    expect(getPopupData).toHaveBeenCalledTimes(2);
  });

  it('引导未完成 + 默认站点未启用：显示正常网站状态与开启入口（Issue #21 AC3/AC6）', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: false,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: false,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    await waitFor(() => {
      expect(screen.getByText('www.bilibili.com')).toBeInTheDocument();
      expect(screen.getByText('未启用')).toBeInTheDocument();
      expect(screen.getByText('完整适配')).toBeInTheDocument();
      const status = screen.getByRole('region', { name: '当前网站状态' });
      expect(within(status).getByRole('switch', { name: '开启当前网站' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '开始学习' })).toBeDisabled();
    });
  });

  it('当前网站状态区域可关闭已启用网站', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData
      .mockResolvedValueOnce({
        site: {
          hostname: 'www.bilibili.com',
          enabled: true,
          mode: 'full-adaptation',
          firstQuestionPending: false,
        },
        onboardingCompleted: true,
        globalPausedUntil: 0,
        dailyNewWordLimit: 5,
      })
      .mockResolvedValueOnce({
        site: {
          hostname: 'www.bilibili.com',
          enabled: false,
          mode: 'full-adaptation',
          firstQuestionPending: false,
        },
        onboardingCompleted: true,
        globalPausedUntil: 0,
        dailyNewWordLimit: 5,
      });
    setSiteEnabled.mockResolvedValue({
      hostname: 'www.bilibili.com',
      enabled: false,
      mode: 'full-adaptation',
      firstQuestionPending: false,
    });

    render(<PopupApp />);
    const status = await screen.findByRole('region', { name: '当前网站状态' });
    fireEvent.click(within(status).getByRole('switch', { name: '关闭当前网站' }));

    await waitFor(() => {
      expect(setSiteEnabled).toHaveBeenCalledWith('www.bilibili.com', false);
      expect(
        within(screen.getByRole('region', { name: '当前网站状态' })).getByRole('switch', {
          name: '开启当前网站',
        }),
      ).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('今日摘要显示今日完成题目、今日复习词和今日新词', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
      stats: {
        today: {
          completedQuestions: 3,
          reviewedWords: 2,
          newWords: 1,
          longTermCompleted: 2,
          longTermAccuracy: 0.5,
        },
        dueReviewCount: 0,
      },
    });

    render(<PopupApp />);

    expect(await screen.findByText('今日自然完成题目')).toBeInTheDocument();
    expect(screen.getByText('今日复习词')).toBeInTheDocument();
    expect(screen.getByText('今日新词 / 上限')).toBeInTheDocument();
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
    expect(screen.queryByText(/待复习/)).not.toBeInTheDocument();
    expect(screen.getByText('2 · 50%')).toBeInTheDocument();
    expect(screen.getByText('长期复习 · 正确率')).toBeInTheDocument();
  });

  it('今日新词显示每日上限', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
      stats: {
        today: { completedQuestions: 3, reviewedWords: 2, newWords: 2 },
        dueReviewCount: 0,
      },
    });

    render(<PopupApp />);

    expect(await screen.findByText('2 / 5')).toBeInTheDocument();
    expect(screen.getByText('今日新词 / 上限')).toBeInTheDocument();
  });

  it('引导未完成 + 默认站点已启用：显示正常状态且开始学习可用（Issue #21 AC3/AC6）', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    stub.tabs.sendMessage.mockResolvedValue({ ok: true });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: false,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    await waitFor(() => {
      expect(screen.getByText('www.bilibili.com')).toBeInTheDocument();
      expect(screen.getByText('已启用')).toBeInTheDocument();
      expect(screen.getByText('视频区域覆盖 · 可控制视频')).toBeInTheDocument();
      expect(screen.getByText('完整适配')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '开始学习' })).toBeEnabled();
    });
  });

  it('缺少主机权限时保留禁用的开始学习入口', async () => {
    installChromeStub({ url: 'https://example.com/', id: 1 }, false);
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: true,
        mode: 'basic-web',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    expect(await screen.findByText(/缺少主机权限/)).toBeInTheDocument();
    expect(screen.getByText('需要权限 · 无学习遮罩 · 不控制视频')).toBeInTheDocument();
    expect(screen.getByText('需权限')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始学习' })).toBeDisabled();
    expect(screen.getByText('开发工具')).toBeInTheDocument();
  });

  it('缺少主机权限时可以直接授予权限并提示刷新', async () => {
    const stub = installChromeStub({ url: 'https://example.com/', id: 1 }, false);
    let granted = false;
    stub.permissions.contains.mockImplementation(async () => granted);
    stub.permissions.request.mockImplementation(async () => {
      granted = true;
      return true;
    });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: true,
        mode: 'basic-web',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    fireEvent.click(await screen.findByRole('button', { name: '授予权限' }));

    await waitFor(() => {
      expect(stub.permissions.request).toHaveBeenCalledWith({
        origins: ['https://example.com/*'],
      });
      expect(screen.getByText('已授予访问权限，请刷新当前页面后开始学习。')).toBeInTheDocument();
    });
  });

  it('HTTP 页面即使 hostname 已启用也禁用开始学习并说明不支持', async () => {
    installChromeStub({ url: 'http://example.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: true,
        mode: 'basic-web',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    expect(await screen.findByText('当前网站不支持学习。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始学习' })).toBeDisabled();
  });

  it('已启用站点显示域名、启用状态、兼容等级与今日学习统计（AC3）', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/video/BV1', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
      stats: {
        today: { completedQuestions: 12, reviewedWords: 9, newWords: 5 },
        dueReviewCount: 5,
      },
    });

    render(<PopupApp />);

    await waitFor(() => {
      expect(screen.getByText('www.bilibili.com')).toBeInTheDocument();
      expect(screen.getByText('已启用')).toBeInTheDocument();
      expect(screen.getByText('可学习')).toBeInTheDocument();
      expect(screen.getByText('今日学习')).toBeInTheDocument();
      expect(screen.getByText('12')).toBeInTheDocument();
      expect(screen.getByText('9')).toBeInTheDocument();
      expect(screen.getByText('5 / 5')).toBeInTheDocument();
      expect(screen.getByText('待复习 5')).toBeInTheDocument();
    });
    expect(stub.permissions.contains).toHaveBeenCalledWith({
      origins: ['https://www.bilibili.com/*'],
    });
  });

  it('未启用但可提示时显示"开启当前网站"开关，切换后调用 setSiteEnabled(true)', async () => {
    installChromeStub({ url: 'https://www.youtube.com/watch?v=x', id: 1 });
    getPopupData
      .mockResolvedValueOnce({
        site: {
          hostname: 'www.youtube.com',
          enabled: false,
          mode: 'full-adaptation',
          firstQuestionPending: false,
          promptDeclineCount: 0,
        },
        onboardingCompleted: true,
        globalPausedUntil: 0,
        dailyNewWordLimit: 5,
      })
      .mockResolvedValueOnce({
        site: {
          hostname: 'www.youtube.com',
          enabled: true,
          mode: 'full-adaptation',
          firstQuestionPending: false,
          promptDeclineCount: 0,
        },
        onboardingCompleted: true,
        globalPausedUntil: 0,
        dailyNewWordLimit: 5,
      });
    setSiteEnabled.mockResolvedValue({
      hostname: 'www.youtube.com',
      enabled: true,
      mode: 'full-adaptation',
      firstQuestionPending: false,
    });

    render(<PopupApp />);

    const toggle = await screen.findByRole('switch', { name: '开启当前网站' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(setSiteEnabled).toHaveBeenCalledWith('www.youtube.com', true);
    });
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: '关闭当前网站' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
  });
});

describe('PopupApp — 暂停控制（Issue #9 AC4）', () => {
  beforeEach(() => {
    vi.resetModules();
    getPopupData.mockReset();
    mocks.getSiteState.mockReset();
    enableSite.mockReset();
    pauseTenMinutes.mockReset();
    pauseToday.mockReset();
    resumeGlobalPause.mockReset();
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('点击"暂停 10 分钟"后在原按钮显示倒计时', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });
    pauseTenMinutes.mockImplementation(async () => {
      const globalPausedUntil = Date.now() + 10 * 60 * 1000;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { globalPausedUntil };
    });

    render(<PopupApp />);

    const btn = await screen.findByRole('button', { name: '暂停 10 分钟' });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(pauseTenMinutes).toHaveBeenCalled();
      const countdownButton = screen.getByRole('button', { name: /恢复 \d+:\d\d/ });
      expect(countdownButton).toBeInTheDocument();
      expect(countdownButton).toBe(btn);
    });

    const initialLabel = btn.textContent;
    await waitFor(
      () => {
        expect(btn.textContent).not.toBe(initialLabel);
      },
      { timeout: 2500 },
    );
  });

  it('点击"暂停今天"调用 pauseToday', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });
    pauseToday.mockResolvedValue({ globalPausedUntil: 9999999999999 });

    render(<PopupApp />);

    const btn = await screen.findByText('暂停今天');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(pauseToday).toHaveBeenCalled();
    });
  });

  it('暂停操作失败时显示提示并保留原按钮', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });
    pauseToday.mockRejectedValue(new Error('storage 不可用'));

    render(<PopupApp />);
    fireEvent.click(await screen.findByRole('button', { name: '暂停今天' }));

    expect(await screen.findByText('暂停状态更新失败：storage 不可用')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '暂停今天' })).toBeInTheDocument();
  });

  it('暂停 10 分钟后显示倒计时，点击倒计时恢复全局临时暂停', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: Date.now() + 10 * 60 * 1000,
      dailyNewWordLimit: 5,
    });
    resumeGlobalPause.mockResolvedValue({ globalPausedUntil: 0 });

    render(<PopupApp />);

    const btn = await screen.findByRole('button', { name: /恢复 \d+:\d\d/ });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(resumeGlobalPause).toHaveBeenCalled();
    });
  });

  it('暂停今天后显示“今天恢复”，点击后恢复全局临时暂停', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: endOfToday(Date.now()),
      dailyNewWordLimit: 5,
    });
    resumeGlobalPause.mockResolvedValue({ globalPausedUntil: 0 });

    render(<PopupApp />);

    const btn = await screen.findByText('今天恢复');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(resumeGlobalPause).toHaveBeenCalled();
    });
  });

  it('Popup 不提供“暂停全部网站”或“恢复全部”入口', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    await screen.findByText('暂停今天');
    expect(screen.queryByText('暂停全部网站')).not.toBeInTheDocument();
    expect(screen.queryByText('恢复全部')).not.toBeInTheDocument();
  });

  it('点击"开始学习"向内容脚本发送消息', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 42 });
    stub.tabs.sendMessage.mockResolvedValue({ ok: true });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const btn = await screen.findByText('开始学习');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(stub.tabs.sendMessage).toHaveBeenCalledWith(42, { type: 'START_CONTINUOUS_LEARNING' });
      expect(window.close).toHaveBeenCalled();
    });
  });

  it('没有学习内容时保留面板并显示具体原因', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 42 });
    stub.tabs.sendMessage.mockResolvedValue({ ok: false, reason: 'no-learning-content' });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);
    fireEvent.click(await screen.findByText('开始学习'));

    await waitFor(() => {
      expect(screen.getByText('暂无可学习内容。')).toBeInTheDocument();
    });
    expect(window.close).not.toHaveBeenCalled();
  });

  it('开始学习发送失败时显示可理解提示而非静默失败（AC5）', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 42 });
    stub.tabs.sendMessage.mockRejectedValue(new Error('Receiving end does not exist'));
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const btn = await screen.findByText('开始学习');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getByText(/无法开始学习/)).toBeInTheDocument();
    });
  });

  it('全局暂停时"开始学习"按钮禁用', async () => {
    installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: endOfToday(Date.now()),
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const btn = await screen.findByRole('button', { name: '开始学习' });
    expect(btn).toBeDisabled();
  });

  it('基础网页模式允许主动开始学习', async () => {
    const stub = installChromeStub({ url: 'https://example.com/article', id: 7 });
    stub.tabs.sendMessage.mockResolvedValue({ ok: true });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: true,
        mode: 'basic-web',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const button = await screen.findByRole('button', { name: '开始学习' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => {
      expect(stub.tabs.sendMessage).toHaveBeenCalledWith(7, {
        type: 'START_CONTINUOUS_LEARNING',
      });
    });
  });
});

describe('PopupApp — 加入当前网站（Issue #11 AC1/AC5）', () => {
  beforeEach(() => {
    vi.resetModules();
    getPopupData.mockReset();
    mocks.getSiteState.mockReset();
    mocks.getSiteState.mockResolvedValue({
      hostname: 'example.com',
      enabled: false,
      mode: 'unsupported',
      firstQuestionPending: false,
    });
    addCustomSite.mockReset();
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('未加入 HTTPS 网站在顶部状态区显示唯一加入按钮，并保留禁用的开始学习入口', async () => {
    installChromeStub({ url: 'https://example.com/', id: 1 }, false);
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: false,
        mode: 'unsupported',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const status = await screen.findByRole('region', { name: '当前网站状态' });
    expect(within(status).getByRole('button', { name: '加入当前网站' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '加入当前网站' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: '开始学习' })).toBeDisabled();
    expect(screen.getByText('请先加入当前网站。')).toBeInTheDocument();
  });

  it('HTTP 页面不显示"加入当前网站"按钮（规范要求 HTTPS）', async () => {
    installChromeStub({ url: 'http://example.com/', id: 1 }, false);
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: false,
        mode: 'unsupported',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    await waitFor(() => {
      expect(screen.queryByText('加入当前网站')).not.toBeInTheDocument();
      expect(screen.getByText('当前网站不支持学习。')).toBeInTheDocument();
    });
  });

  it('用户拒绝授权 → 显示可理解提示而非静默失败（AC5 权限拒绝）', async () => {
    const stub = installChromeStub({ url: 'https://example.com/', id: 1 }, false);
    stub.permissions.request.mockResolvedValue(false);
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: false,
        mode: 'unsupported',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    const btn = await screen.findByText('加入当前网站');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getByText(/未授予访问权限/)).toBeInTheDocument();
    });
    expect(addCustomSite).not.toHaveBeenCalled();
  });

  it('用户授权成功 → 调用 addCustomSite 并提示刷新（AC1）', async () => {
    const stub = installChromeStub({ url: 'https://example.com/', id: 1 }, false);
    stub.permissions.request.mockResolvedValue(true);
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: false,
        mode: 'unsupported',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });
    addCustomSite.mockResolvedValue({
      hostname: 'example.com',
      enabled: true,
      mode: 'basic-web',
      firstQuestionPending: false,
    });

    render(<PopupApp />);

    const btn = await screen.findByText('加入当前网站');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(stub.permissions.request).toHaveBeenCalledWith({
        origins: ['https://example.com/*'],
      });
      expect(addCustomSite).toHaveBeenCalledWith('example.com');
      expect(screen.getByText(/已加入当前网站/)).toBeInTheDocument();
    });
  });

  it('addCustomSite 抛错 → 显示可理解错误提示（AC5）', async () => {
    const stub = installChromeStub({ url: 'https://example.com/', id: 1 }, false);
    stub.permissions.request.mockResolvedValue(true);
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'example.com',
        enabled: false,
        mode: 'unsupported',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });
    addCustomSite.mockRejectedValue(new Error('storage 不可用'));

    render(<PopupApp />);

    const btn = await screen.findByText('加入当前网站');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getByText(/加入失败/)).toBeInTheDocument();
    });
  });
});

describe('PopupApp — 标题栏固定入口（工单 #39）', () => {
  beforeEach(() => {
    vi.resetModules();
    getPopupData.mockReset();
    mocks.getSiteState.mockReset();
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('点击“设置”打开扩展设置页', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    // 先等待加载完成，避免点击到加载分支即将被替换的按钮节点。
    await screen.findByText('可学习');
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    expect(stub.runtime.openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it('点击“统计”打开设置页的学习统计分区', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    fireEvent.click(await screen.findByRole('button', { name: '查看统计' }));
    expect(stub.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/options.html#stats',
    });
  });

  it('点击“浏览词库”在扩展页打开内置词库', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    await screen.findByText('可学习');
    fireEvent.click(screen.getByRole('button', { name: '浏览词库' }));
    expect(stub.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/dictionary.html',
    });
  });

  it('点击“独立学习”打开独立学习页', async () => {
    const stub = installChromeStub({ url: 'https://www.bilibili.com/', id: 1 });
    getPopupData.mockResolvedValue({
      site: {
        hostname: 'www.bilibili.com',
        enabled: true,
        mode: 'full-adaptation',
        firstQuestionPending: false,
      },
      onboardingCompleted: true,
      globalPausedUntil: 0,
      dailyNewWordLimit: 5,
    });

    render(<PopupApp />);

    fireEvent.click(await screen.findByRole('button', { name: '打开独立学习页' }));
    expect(stub.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/study.html',
    });
  });
});
