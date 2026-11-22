import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MultipleChoiceQuestion, SubmissionResult } from '@/types';
import { LearningFeedback } from '@/ui/overlay/LearningFeedback';
import { OverlayApp } from '@/ui/overlay/OverlayApp';

const RESULT: SubmissionResult = {
  isCorrect: true,
  correctAnswer: '放弃',
  cardId: 'card-abandon',
  reviewLogId: 'review-abandon',
  explanation: {
    word: 'abandon',
    phonetic: '/əˈbændən/',
    partOfSpeech: ['v.'],
    meanings: ['放弃'],
    exampleSentence: 'We had to abandon the plan.',
    exampleTranslation: '我们不得不放弃这个计划。',
    definitionEn: 'To leave something behind permanently.',
    definitionTranslationZh: '永久地舍弃某物。',
    collocations: [{ en: 'abandon a plan', zh: '放弃计划' }],
    usageTipZh: '强调彻底离开或停止。',
    additionalPrimarySenses: [
      {
        partOfSpeech: 'n.',
        meaningZh: '放任；无拘无束',
        exampleSentence: 'She danced with abandon.',
        exampleTranslation: '她尽情地跳舞。',
        surfaceFormInExample: 'abandon',
      },
    ],
  },
};

const QUESTION: MultipleChoiceQuestion = {
  id: 'question-abandon',
  type: 'en-to-zh',
  cardId: RESULT.cardId,
  wordId: 'word-abandon',
  prompt: 'abandon',
  options: ['放弃', '释放', '反射', '聚集'],
  correctIndex: 0,
  explanation: RESULT.explanation,
};

describe('LearningFeedback — 当前义项', () => {
  it('默认紧凑显示当前义项，图标可切换为详细单词', () => {
    render(<LearningFeedback result={RESULT} onClose={vi.fn()} staticPreview />);

    const feedback = screen.getByRole('region', { name: '答题反馈' });
    expect(feedback).toHaveTextContent('放弃');
    expect(feedback).not.toHaveTextContent('We had to abandon the plan.');
    expect(feedback).not.toHaveTextContent('我们不得不放弃这个计划。');
    expect(feedback).not.toHaveTextContent('To leave something behind permanently.');
    expect(feedback).not.toHaveTextContent('放任；无拘无束');

    const details = screen.getByRole('button', { name: '查看详细单词' });
    expect(details).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(details);

    const returnButton = screen.getByRole('button', { name: '返回答题摘要' });
    expect(returnButton).toHaveAttribute('aria-expanded', 'true');
    expect(feedback).toHaveTextContent('We had to abandon the plan.');
    expect(feedback).toHaveTextContent('我们不得不放弃这个计划。');
    expect(feedback).not.toHaveTextContent('To leave something behind permanently.');
    expect(feedback).toHaveTextContent('放任；无拘无束');
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(feedback).toHaveTextContent('英文释义');
    expect(feedback).toHaveTextContent('To leave something behind permanently.');
    expect(feedback).toHaveTextContent('永久地舍弃某物。');
    fireEvent.click(screen.getByRole('button', { name: '词条详情' }));
    expect(feedback).toHaveTextContent('abandon a plan');
    expect(feedback).toHaveTextContent('放弃计划');
    expect(feedback).toHaveTextContent('强调彻底离开或停止。');

    fireEvent.click(screen.getByRole('button', { name: '返回答题摘要' }));
    expect(screen.getByRole('button', { name: '查看详细单词' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(feedback).not.toHaveTextContent('We had to abandon the plan.');
    expect(feedback).not.toHaveTextContent('放任；无拘无束');
  });

  it('没有补充详情但存在例句时仍可切换为详细单词', () => {
    render(
      <LearningFeedback
        result={{
          ...RESULT,
          explanation: {
            word: 'absorb',
            partOfSpeech: ['v.'],
            meanings: ['吸收'],
            exampleSentence: 'Plants absorb sunlight.',
          },
        }}
        onClose={vi.fn()}
        staticPreview
      />,
    );

    const details = screen.getByRole('button', { name: '查看详细单词' });
    expect(screen.getByRole('region', { name: '答题反馈' })).not.toHaveTextContent(
      'Plants absorb sunlight.',
    );

    fireEvent.click(details);

    expect(screen.getByRole('region', { name: '答题反馈' })).toHaveTextContent(
      'Plants absorb sunlight.',
    );
    expect(screen.queryByText('英文释义')).not.toBeInTheDocument();
    expect(screen.queryByText('常见搭配')).not.toBeInTheDocument();
    expect(screen.queryByText('用法提示')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '词条详情' })).not.toBeInTheDocument();
  });

  it('在查看详细单词按钮上按 Enter 不会提交背后的当前题', () => {
    const onAction = vi.fn();
    render(
      <>
        <OverlayApp item={{ kind: 'question', question: QUESTION }} onAction={onAction} />
        <LearningFeedback result={RESULT} onClose={vi.fn()} staticPreview />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: '放弃' }));

    const details = screen.getByRole('button', { name: '查看详细单词' });
    details.focus();
    fireEvent.keyDown(details, { key: 'Enter' });

    expect(onAction).not.toHaveBeenCalled();
    expect(details).toHaveAttribute('aria-expanded', 'false');
  });
});
