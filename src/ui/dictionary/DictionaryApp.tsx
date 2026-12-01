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
} from '@/dictionary/browser-data';
import { BUILT_IN_DECKS } from '@/dictionary/built-in/decks';
import { FeedbackLink } from '@/ui/FeedbackLink';
import { HugeIcon } from '@/ui/icons/HugeIcon';
import { IslandPage } from '@/ui/island';
import { WordSummary } from '@/ui/overlay/WordSummary';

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

function decksFor(word: DictionaryBrowserWord): { id: string; name: string }[] {
  return word.deckIds.flatMap((deckId) => {
    const deck = BUILT_IN_DECKS.find((candidate) => candidate.id === deckId);
    return deck ? [{ id: deck.id, name: deck.name }] : [];
  });
}

function DictionaryWordCard({
  word,
  onOpen,
}: {
  word: DictionaryBrowserWord;
  onOpen: () => void;
}): JSX.Element {
  const additionalMeanings = word.additionalPrimarySenses?.map((sense) => sense.meaningZh) ?? [];
  const meanings = [...word.coreMeaningZh, ...additionalMeanings].join('；');

  return (
    <Card className="bingeup-dictionary-word">
      <div className="bingeup-dictionary-word-head">
        <h2 lang="en">{word.word}</h2>
        {word.phonetic && <span className="bingeup-dictionary-phonetic">{word.phonetic}</span>}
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
    () => (data === null ? [] : filterDictionaryWords(data.words, query, deckId)),
    [data, deckId, query],
  );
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
          </Card>

          <div className="bingeup-dictionary-summary" aria-live="polite">
            <span>共 {data.words.length.toLocaleString('zh-CN')} 个词条</span>
            <span>
              {query.trim() !== '' || deckId !== ALL_DECKS
                ? `找到 ${filteredWords.length.toLocaleString('zh-CN')} 个词条`
                : '按常用程度排列'}
            </span>
          </div>

          {filteredWords.length === 0 ? (
            <Card type="dashed" className="bingeup-dictionary-empty">
              <p>没有找到匹配的单词</p>
              <span>试试英文单词、中文释义，或切换词库。</span>
              <Button
                onClick={() => {
                  changeQuery('');
                  changeDeck(ALL_DECKS);
                }}
              >
                查看全部词条
              </Button>
            </Card>
          ) : (
            <>
              <div className="bingeup-dictionary-results">
                {visibleWords.map((word) => (
                  <DictionaryWordCard key={word.id} word={word} onOpen={() => setSelected(word)} />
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

      {selected !== null && (
        <Modal
          open
          variant="game"
          title="单词详情"
          typewriter={false}
          onClose={() => setSelected(null)}
          footer={<Button onClick={() => setSelected(null)}>关闭</Button>}
        >
          <div className="bingeup-dictionary-detail">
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
