import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DictionaryBrowserData } from '@/dictionary/browser-data';
import { DictionaryApp } from '@/ui/dictionary/DictionaryApp';

const DATA: DictionaryBrowserData = {
  words: [
    {
      id: 'w-abandon',
      word: 'abandon',
      lemma: 'abandon',
      phonetic: '/əˈbændən/',
      partOfSpeech: ['v.'],
      coreMeaningZh: ['放弃'],
      additionalPrimarySenses: [
        {
          partOfSpeech: 'n.',
          meaningZh: '放任',
          exampleSentence: 'She danced with abandon.',
          exampleTranslation: '她尽情地跳舞。',
          surfaceFormInExample: 'abandon',
        },
      ],
      exampleSentence: 'They had to abandon the car.',
      exampleTranslation: '他们不得不弃车。',
      definitionEn: 'to leave something behind',
      collocations: [{ en: 'abandon a plan', zh: '放弃计划' }],
      difficulty: 1,
      frequencyRank: 20,
      source: 'test',
      license: 'test',
      deckIds: ['deck-daily-high-frequency', 'deck-cet4'],
      searchText: 'abandon 放弃 放任 leave behind',
    },
    {
      id: 'w-able',
      word: 'able',
      lemma: 'able',
      partOfSpeech: ['adj.'],
      coreMeaningZh: ['能够'],
      exampleSentence: 'She is able to swim.',
      exampleTranslation: '她会游泳。',
      difficulty: 1,
      frequencyRank: 2,
      source: 'test',
      license: 'test',
      deckIds: ['deck-daily-high-frequency'],
      searchText: 'able 能够 ability',
    },
  ],
  progressByWordId: {
    'w-abandon': {
      stage: 'long-term',
      nextReviewAt: 1,
      due: true,
      wrongCount: 2,
      lastWrongAt: 1,
      lastWrongAnswer: '阅读理解',
    },
  },
  progressAvailable: true,
};

describe('DictionaryApp', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('搜索词条并打开详细单词', async () => {
    const loadData = vi.fn().mockResolvedValue(DATA);
    render(<DictionaryApp loadData={loadData} />);

    expect(await screen.findByText('共 2 个词条')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'able' })).toBeInTheDocument();
    expect(screen.getByText('长期复习')).toBeInTheDocument();
    expect(screen.getByText('待复习')).toBeInTheDocument();
    expect(screen.getByText('错 2 次')).toBeInTheDocument();
    expect(screen.getByText('已学习 1 个 · 待复习 1 个 · 错词 1 个')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('搜索词库'), { target: { value: '放弃' } });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'able' })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '查看 abandon 的详情' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('They had to abandon the car.');
    expect(dialog).toHaveTextContent('放任');
    expect(dialog).toHaveTextContent('长期复习');
    expect(dialog).toHaveTextContent('待复习');
    expect(dialog).toHaveTextContent('累计错题2 次');
    expect(dialog).toHaveTextContent('最近错答阅读理解');

    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('没有结果时显示空状态', async () => {
    render(<DictionaryApp loadData={async () => DATA} />);

    fireEvent.change(await screen.findByLabelText('搜索词库'), {
      target: { value: '不存在的词' },
    });

    expect(await screen.findByText('没有找到匹配的单词')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看全部词条' }));
    expect(screen.getByLabelText('搜索词库')).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'able' })).toBeInTheDocument();
  });

  it('可以按学习状态筛选词条', async () => {
    render(<DictionaryApp loadData={async () => DATA} />);

    const statusFilter = await screen.findByRole('combobox', { name: '筛选学习状态' });
    fireEvent.click(statusFilter);
    fireEvent.click(await screen.findByRole('option', { name: '待复习 (1)' }));

    expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'able' })).not.toBeInTheDocument();
    expect(screen.getByText('找到 1 个词条')).toBeInTheDocument();

    fireEvent.click(statusFilter);
    fireEvent.click(await screen.findByRole('option', { name: '错词 (1)' }));

    expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'able' })).not.toBeInTheDocument();
  });

  it('有待复习词时可以打开独立学习页', async () => {
    const createTab = vi.fn();
    const setScope = vi.fn(async (_value: Record<string, unknown>) => undefined);
    vi.stubGlobal('chrome', {
      tabs: { create: createTab },
      runtime: { getURL: (path: string) => `chrome-extension://test${path}` },
      storage: { session: { set: setScope } },
    });
    render(<DictionaryApp loadData={async () => DATA} />);

    fireEvent.click(await screen.findByRole('button', { name: '开始复习' }));

    await waitFor(() => {
      expect(createTab).toHaveBeenCalledWith({
        url: expect.stringMatching(/^chrome-extension:\/\/test\/study\.html\?scope=/),
      });
    });
    const stored = setScope.mock.calls[0]?.[0] as Record<string, { wordIds: string[] }> | undefined;
    expect(stored?.['bingeup-study-scope']?.wordIds).toEqual(['w-abandon', 'w-able']);
  });

  it('可以按当前筛选导出 Anki TSV', async () => {
    const NativeURL = globalThis.URL;
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:tsv');
    const revokeObjectURL = vi.fn();
    class TestURL extends NativeURL {}
    Object.defineProperties(TestURL, {
      createObjectURL: { value: createObjectURL },
      revokeObjectURL: { value: revokeObjectURL },
    });
    vi.stubGlobal('URL', TestURL);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    render(<DictionaryApp loadData={async () => DATA} />);

    fireEvent.click(await screen.findByRole('button', { name: '导出当前筛选' }));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(createObjectURL.mock.calls[0]![0]).toBeInstanceOf(Blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:tsv');
    click.mockRestore();
  });

  it('可从错词链接直接打开错词筛选', async () => {
    window.history.replaceState(null, '', '/?progress=wrong');
    render(<DictionaryApp loadData={async () => DATA} />);

    expect(await screen.findByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'able' })).not.toBeInTheDocument();
  });

  it('从错词链接进入但进度不可读时，可检索全部词条，恢复后重新筛选错词', async () => {
    window.history.replaceState(null, '', '/?progress=wrong');
    const unavailable = { ...DATA, progressAvailable: false, progressByWordId: {} };
    const { rerender } = render(<DictionaryApp loadData={async () => unavailable} />);

    expect(await screen.findByText('学习状态暂时无法读取，仍可浏览全部词条。')).toBeInTheDocument();
    const filter = screen.getByRole('combobox', { name: '筛选学习状态' });
    expect(filter).toHaveAttribute('aria-disabled', 'true');
    expect(filter).toHaveTextContent('全部学习状态');
    expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'able' })).toBeInTheDocument();

    const search = screen.getByLabelText('搜索词库');
    fireEvent.change(search, { target: { value: '能够' } });
    expect(screen.queryByRole('heading', { name: 'abandon' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'able' })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: '' } });

    rerender(<DictionaryApp loadData={async () => DATA} />);
    expect(await screen.findByText('错词 (1)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'abandon' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'able' })).not.toBeInTheDocument();
    expect(window.location.search).toBe('?progress=wrong');
  });

  it('加载失败后可以重试', async () => {
    const loadData = vi
      .fn()
      .mockRejectedValueOnce(new Error('词库资源损坏'))
      .mockResolvedValueOnce(DATA);

    render(<DictionaryApp loadData={loadData} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('词库加载失败：词库资源损坏');

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('共 2 个词条')).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(2);
  });
});
