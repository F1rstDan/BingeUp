import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Input,
  Modal,
  Pagination,
  Select,
  Tag,
  Title,
  type TagColor,
} from 'animal-island-ui';
import { ArrowRight01Icon, BookOpen01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import {
  filterDictionaryWords,
  loadDictionaryBrowserData,
  type DictionaryBrowserData,
  type DictionaryBrowserWord,
  type DictionaryProgressFilter,
  type DictionaryWordProgress,
} from '@/dictionary/browser-data';
import { buildDictionaryTsv } from '@/dictionary/anki-export';
import { BUILT_IN_DECKS } from '@/dictionary/built-in/decks';
import { FeedbackLink } from '@/ui/FeedbackLink';
import { HugeIcon } from '@/ui/icons/HugeIcon';
import { IslandPage } from '@/ui/island';
import { WordSummary } from '@/ui/overlay/WordSummary';
import { saveStudyScope } from '@/study/study-scope';
import type { CardStage } from '@/types';

const PAGE_SIZE = 24;
const ALL_DECKS = 'all';

const DECK_TAG_COLORS: Record<string, TagColor> = {
  'deck-daily-high-frequency': 'app-teal',
  'deck-cet4': 'app-yellow',
  'deck-cet6': 'app-orange',
};

const DECK_OPTIONS = [
  { key: ALL_DECKS, label: '全部词库' },
  ...BUILT_IN_DECKS.map((deck) => ({ key: deck.id, label: deck.name })),
];

const PROGRESS_OPTIONS: { key: DictionaryProgressFilter; label: string }[] = [
  { key: 'all', label: '全部学习状态' },
  { key: 'learned', label: '已学习' },
  { key: 'due', label: '待复习' },
  { key: 'wrong', label: '错词' },
  { key: 'unlearned', label: '未学习' },
];

const STAGE_LABELS: Record<CardStage, string> = {
  new: '新词',
  'short-term': '短期学习',
  'long-term': '长期复习',
  'self-reported-known': '自报认识',
};

const STAGE_COLORS: Record<CardStage, TagColor> = {
  new: 'default',
  'short-term': 'app-teal',
  'long-term': 'app-green',
  'self-reported-known': 'app-yellow',
};

function initialProgressFilter(): DictionaryProgressFilter {
  const requested = new URLSearchParams(window.location.search).get('progress');
  return PROGRESS_OPTIONS.some((option) => option.key === requested)
    ? (requested as DictionaryProgressFilter)
    : 'all';
}

function formatDateTime(value: number): string {
  return new Date(value).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function decksFor(word: DictionaryBrowserWord): { id: string; name: string }[] {
  return word.deckIds.flatMap((deckId) => {
    const deck = BUILT_IN_DECKS.find((candidate) => candidate.id === deckId);
    return deck ? [{ id: deck.id, name: deck.name }] : [];
  });
}

async function openStudyPage(wordIds?: readonly string[]): Promise<void> {
  const scopeId = wordIds === undefined ? null : await saveStudyScope(wordIds);
  const path =
    scopeId === null ? '/study.html' : `/study.html?scope=${encodeURIComponent(scopeId)}`;
  await chrome.tabs.create({ url: chrome.runtime.getURL(path) });
}

function downloadDictionaryTsv(
  words: readonly DictionaryBrowserWord[],
  data: DictionaryBrowserData,
): void {
  const tsv = buildDictionaryTsv(words, data.progressByWordId);
  const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `bingeup-words-${new Date().toLocaleDateString('sv-SE')}.tsv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function WordProgressTags({ progress }: { progress: DictionaryWordProgress }): JSX.Element {
  return (
    <div className="bingeup-dictionary-word-status" role="group" aria-label="学习状态">
      <Tag size="small" color={STAGE_COLORS[progress.stage]}>
        {STAGE_LABELS[progress.stage]}
      </Tag>
      {progress.due && (
        <Tag size="small" color="app-orange">
          待复习
        </Tag>
      )}
      {progress.wrongCount > 0 && (
        <Tag size="small" color="app-red">
          错 {progress.wrongCount} 次
        </Tag>
      )}
    </div>
  );
}

function DictionaryWordCard({
  word,
  progress,
  onOpen,
}: {
  word: DictionaryBrowserWord;
  progress?: DictionaryWordProgress;
  onOpen: () => void;
}): JSX.Element {
  const additionalMeanings = word.additionalPrimarySenses?.map((sense) => sense.meaningZh) ?? [];
  const meanings = [...word.coreMeaningZh, ...additionalMeanings].join('；');

  return (
    <Card className="bingeup-dictionary-word">
      <div className="bingeup-dictionary-word-head">
        <div className="bingeup-dictionary-word-title">
          <h2 lang="en">{word.word}</h2>
          {word.phonetic && <span className="bingeup-dictionary-phonetic">{word.phonetic}</span>}
        </div>
        {progress && <WordProgressTags progress={progress} />}
      </div>
      <p className="bingeup-dictionary-meaning">{meanings}</p>
      <div className="bingeup-dictionary-word-foot">
        <div className="bingeup-dictionary-tags" aria-label="所属词库">
          {decksFor(word).map((deck) => (
            <Tag key={deck.id} size="small" color={DECK_TAG_COLORS[deck.id] ?? 'default'}>
              {deck.name}
            </Tag>
          ))}
        </div>
        <Button
          type="text"
          size="small"
          icon={<HugeIcon icon={ArrowRight01Icon} size={15} />}
          aria-label={`查看 ${word.word} 的详情`}
          onClick={onOpen}
        >
          查看详情
        </Button>
      </div>
    </Card>
  );
}

export interface DictionaryAppProps {
  /** 测试与预览可替换数据源；扩展页面使用随包词库。 */
  loadData?: () => Promise<DictionaryBrowserData>;
}

export function DictionaryApp({ loadData = loadDictionaryBrowserData }: DictionaryAppProps) {
  const [data, setData] = useState<DictionaryBrowserData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [deckId, setDeckId] = useState(ALL_DECKS);
  const [requestedProgressFilter, setRequestedProgressFilter] =
    useState<DictionaryProgressFilter>(initialProgressFilter);
  const progressFilter = data?.progressAvailable ? requestedProgressFilter : 'all';
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<DictionaryBrowserWord | null>(null);
  const wordOwnerId = useId();

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    void loadData()
      .then((next) => {
        if (!cancelled) setData(next);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, loadData]);

  const filteredWords = useMemo(
    () =>
      data === null
        ? []
        : filterDictionaryWords(data.words, query, deckId, progressFilter, data.progressByWordId),
    [data, deckId, progressFilter, query],
  );
  const filteredDueCount = filteredWords.filter(
    (word) => data?.progressByWordId[word.id]?.due === true,
  ).length;
  const deckWords = useMemo(
    () =>
      data === null
        ? []
        : data.words.filter((word) => deckId === ALL_DECKS || word.deckIds.includes(deckId)),
    [data, deckId],
  );
  const learnedCount = deckWords.filter((word) => data?.progressByWordId[word.id]).length;
  const dueCount = deckWords.filter((word) => data?.progressByWordId[word.id]?.due).length;
  const wrongCount = deckWords.filter(
    (word) => (data?.progressByWordId[word.id]?.wrongCount ?? 0) > 0,
  ).length;
  const selectedProgress =
    selected === null || data === null ? undefined : data.progressByWordId[selected.id];
  const progressOptions = PROGRESS_OPTIONS.map((option) => {
    if (!data?.progressAvailable || option.key === 'all') return option;
    const count =
      option.key === 'learned'
        ? learnedCount
        : option.key === 'due'
          ? dueCount
          : option.key === 'wrong'
            ? wrongCount
            : Math.max(0, deckWords.length - learnedCount);
    return { ...option, label: `${option.label} (${count.toLocaleString('zh-CN')})` };
  });
  const pageCount = Math.max(1, Math.ceil(filteredWords.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleWords = filteredWords.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const changeQuery = (value: string): void => {
    setQuery(value);
    setPage(1);
  };
  const changeDeck = (value: string): void => {
    setDeckId(value);
    setPage(1);
  };
  const changeProgress = (value: string): void => {
    setRequestedProgressFilter(value as DictionaryProgressFilter);
    setPage(1);
  };
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return (
    <IslandPage className="bingeup-dictionary" label="内置词库">
      <header className="bingeup-dictionary-header">
        <div>
          <h1>
            <Title size="large">内置词库</Title>
          </h1>
          <p>搜索词形、中文释义或英文释义，查看完整词条和例句。</p>
        </div>
        <span className="bingeup-dictionary-mark" aria-hidden="true">
          <HugeIcon icon={BookOpen01Icon} size={28} />
        </span>
      </header>

      {error !== null ? (
        <Card className="bingeup-dictionary-state">
          <p className="bingeup-dictionary-error" role="alert">
            词库加载失败：{error}
          </p>
          <Button type="primary" onClick={retry}>
            重试
          </Button>
        </Card>
      ) : data === null ? (
        <Card className="bingeup-dictionary-state">
          <p>正在加载词库…</p>
        </Card>
      ) : (
        <>
          <Card className="bingeup-dictionary-toolbar">
            <Input
              className="bingeup-dictionary-search"
              size="large"
              value={query}
              allowClear
              prefix={<HugeIcon icon={Search01Icon} size={17} />}
              placeholder="搜索英文单词或中文释义"
              aria-label="搜索词库"
              onChange={(event) => changeQuery(event.target.value)}
              onClear={() => changeQuery('')}
            />
            <div className="bingeup-dictionary-select">
              <Select
                aria-label="筛选词库"
                value={deckId}
                options={DECK_OPTIONS}
                onChange={changeDeck}
              />
            </div>
            <div className="bingeup-dictionary-select">
              <Select
                aria-label="筛选学习状态"
                value={progressFilter}
                options={progressOptions}
                disabled={!data.progressAvailable}
                onChange={changeProgress}
              />
            </div>
          </Card>

          <div className="bingeup-dictionary-summary" aria-live="polite">
            <span>共 {data.words.length.toLocaleString('zh-CN')} 个词条</span>
            {data.progressAvailable && (
              <span>
                已学习 {learnedCount.toLocaleString('zh-CN')} 个
                {dueCount > 0 && ` · 待复习 ${dueCount.toLocaleString('zh-CN')} 个`}
                {wrongCount > 0 && ` · 错词 ${wrongCount.toLocaleString('zh-CN')} 个`}
              </span>
            )}
            <span>
              {query.trim() !== '' || deckId !== ALL_DECKS || progressFilter !== 'all'
                ? `找到 ${filteredWords.length.toLocaleString('zh-CN')} 个词条`
                : '按常用程度排列'}
            </span>
            {filteredWords.length > 0 && (
              <Button
                type="text"
                size="small"
                title="按当前筛选导出 Anki 文本导入文件"
                onClick={() => downloadDictionaryTsv(filteredWords, data)}
              >
                导出当前筛选
              </Button>
            )}
          </div>
          {data.progressAvailable && filteredDueCount > 0 && (
            <div className="bingeup-dictionary-study-row">
              <span>
                当前筛选有 {filteredDueCount.toLocaleString('zh-CN')} 个待复习词，可以现在集中复习。
              </span>
              <Button
                type="primary"
                size="small"
                onClick={() => void openStudyPage(filteredWords.map((word) => word.id))}
              >
                开始复习
              </Button>
            </div>
          )}
          {!data.progressAvailable && (
            <p className="bingeup-dictionary-progress-warning" role="status">
              学习状态暂时无法读取，仍可浏览全部词条。
            </p>
          )}

          {filteredWords.length === 0 ? (
            <Card type="dashed" className="bingeup-dictionary-empty">
              <p>没有找到匹配的单词</p>
              <span>试试英文单词、中文释义，或切换词库与学习状态。</span>
              <Button
                onClick={() => {
                  changeQuery('');
                  changeDeck(ALL_DECKS);
                  changeProgress('all');
                }}
              >
                查看全部词条
              </Button>
            </Card>
          ) : (
            <>
              <div className="bingeup-dictionary-results">
                {visibleWords.map((word) => (
                  <DictionaryWordCard
                    key={word.id}
                    word={word}
                    progress={data.progressByWordId[word.id]}
                    onOpen={() => setSelected(word)}
                  />
                ))}
              </div>
              <Pagination
                total={filteredWords.length}
                current={currentPage}
                pageSize={PAGE_SIZE}
                onChange={(nextPage) => setPage(nextPage)}
              />
            </>
          )}
        </>
      )}

      <FeedbackLink />

      {selected !== null && data !== null && (
        <Modal
          open
          variant="game"
          title="单词详情"
          typewriter={false}
          onClose={() => setSelected(null)}
          footer={<Button onClick={() => setSelected(null)}>关闭</Button>}
        >
          <div className="bingeup-dictionary-detail">
            <section className="bingeup-dictionary-detail-progress" aria-label="个人学习状态">
              {!data.progressAvailable ? (
                <p>学习状态暂时无法读取。</p>
              ) : selectedProgress === undefined ? (
                <p>尚未学习这个词。</p>
              ) : (
                <>
                  <div className="bingeup-dictionary-detail-progress-row">
                    <WordProgressTags progress={selectedProgress} />
                  </div>
                  <dl className="bingeup-dictionary-detail-facts">
                    <div>
                      <dt>下次复习</dt>
                      <dd>
                        {selectedProgress.nextReviewAt === undefined
                          ? '未安排'
                          : formatDateTime(selectedProgress.nextReviewAt)}
                      </dd>
                    </div>
                    <div>
                      <dt>累计错题</dt>
                      <dd>{selectedProgress.wrongCount} 次</dd>
                    </div>
                    {selectedProgress.lastWrongAt !== undefined && (
                      <div>
                        <dt>最近错答</dt>
                        <dd>
                          {selectedProgress.lastWrongAnswer ?? '未记录'} ·{' '}
                          {formatDateTime(selectedProgress.lastWrongAt)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </>
              )}
            </section>
            <WordSummary
              key={selected.id}
              ownerId={`${wordOwnerId}:${selected.id}`}
              data={{
                word: selected.word,
                phonetic: selected.phonetic,
                partOfSpeech: selected.partOfSpeech,
                meanings: selected.coreMeaningZh,
                exampleSentence: selected.exampleSentence,
                exampleTranslation: selected.exampleTranslation,
                additionalPrimarySenses: selected.additionalPrimarySenses,
                secondaryMeanings: selected.secondaryMeanings,
                definitionEn: selected.definitionEn,
                definitionTranslationZh: selected.definitionTranslationZh,
                collocations: selected.collocations,
                usageTipZh: selected.usageTipZh,
              }}
            />
          </div>
        </Modal>
      )}
    </IslandPage>
  );
}
