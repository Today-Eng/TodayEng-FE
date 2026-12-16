import { useState } from 'react';
import { getAnswers } from '@/features/retrospect/create/api/diaryApi';

export interface QnaItem {
  questionId: number;
  questionOrder: number;
  questionText: string;
  koreanTranslation: string;
  originalText: string | null;
  correctedText: string | null;
  correctionReason: string | null;
}

export function useRetrospectQna(diaryId: number) {
  const [qnaList, setQnaList] = useState<QnaItem[]>([]);

  const upsertQna = (item: Partial<QnaItem> & { questionId: number }) => {
    setQnaList((prev) => {
      const index = prev.findIndex((q) => q.questionId === item.questionId);
      if (index >= 0) {
        const next = [...prev];
        next[index] = { ...next[index], ...item };
        return next;
      }
      return [
        ...prev,
        {
          questionId: item.questionId,
          questionOrder: item.questionOrder ?? Number.MAX_SAFE_INTEGER,
          questionText: item.questionText ?? '',
          koreanTranslation: item.koreanTranslation ?? '',
          originalText: item.originalText ?? null,
          correctedText: item.correctedText ?? null,
          correctionReason: item.correctionReason ?? null,
        },
      ];
    });
  };

  const loadPreviousAnswers = async () => {
    try {
      const res = await getAnswers(diaryId);
      res.answers.forEach((answer) => {
        upsertQna({
          questionId: answer.questionId,
          questionOrder: answer.questionOrder,
          questionText: answer.questionText,
          koreanTranslation: answer.koreanTranslation,
          originalText: answer.originalText || null,
          correctedText: answer.correctedText || null,
          correctionReason: answer.correctionReason || null,
        });
      });
    } catch {
      /* 무시 */
    }
  };

  return { qnaList, upsertQna, loadPreviousAnswers };
}
