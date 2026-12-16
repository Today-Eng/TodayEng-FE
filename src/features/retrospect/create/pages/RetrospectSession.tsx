import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import AiMessage from '@/features/retrospect/create/components/AiMessage';
import UserMessage from '@/features/retrospect/create/components/UserMessage';
import Modal from '@/shared/components/Modal';
import RetrospectStartModal from '@/features/retrospect/create/components/RetrospectStartModal';

import { subscribeDiarySSE } from '@/features/retrospect/create/api/diarySSE';
import { getCurrentQuestion, uploadAnswer } from '@/features/retrospect/create/api/diaryApi';
import { usePauseDiaryMutation } from '@/features/retrospect/create/queries/diaryQueries';

import { useTtsPlayer } from '@/features/retrospect/create/hooks/useTtsPlayer';
import { useAudioRecorder } from '@/features/retrospect/create/hooks/useAudioRecorder';
import { useRetrospectQna } from '@/features/retrospect/create/hooks/useRetrospectQna';

import type {
  ReflectionUiState,
  SseEnvelope,
  SseQuestionReadyData,
  SseAnswerTranscribedData,
  SseAnswerCorrectedData,
} from '@/features/retrospect/create/types';

import speakIcon from '@/assets/icons/mic_regular.svg';
import checkIcon from '@/assets/icons/check_regular.svg';
import speakingGif from '@/assets/speaking.gif';

export default function RetrospectSession() {
  const navigate = useNavigate();
  const { diaryId: diaryIdParam } = useParams<{ diaryId: string }>();
  const diaryId = Number(diaryIdParam);

  const [isStartModalOpen, setIsStartModalOpen] = useState(true);
  const [isStopModalOpen, setIsStopModalOpen] = useState(false);
  const [uiState, setUiState] = useState<ReflectionUiState>('INITIALIZING');
  const [currentQuestionId, setCurrentQuestionId] = useState<number | null>(null);

  const uiStateRef = useRef(uiState);
  useEffect(() => {
    uiStateRef.current = uiState;
  }, [uiState]);

  const { playQuestion, unlockAudio } = useTtsPlayer(setUiState);
  const { startRecording, stopRecording, getPendingBlob, clearPendingBlob } = useAudioRecorder(setUiState);
  const { qnaList, upsertQna, loadPreviousAnswers } = useRetrospectQna(diaryId);

  const playedQuestionIdsRef = useRef<Set<number>>(new Set());
  const uploadedQuestionIdsRef = useRef<Set<number>>(new Set());
  const sseAbortRef = useRef<AbortController | null>(null);

  const { mutateAsync: pauseDiaryMutation } = usePauseDiaryMutation();

  const tryPlayQuestion = (questionId: number, audioUrl: string) => {
    const alreadyPlayed = playedQuestionIdsRef.current.has(questionId);
    const wasUploaded = uploadedQuestionIdsRef.current.has(questionId);
    const isRecording = uiStateRef.current === 'RECORDING';
    if (!isRecording && (!alreadyPlayed || wasUploaded)) {
      playedQuestionIdsRef.current.add(questionId);
      void playQuestion(audioUrl);
    }
  };

  const handleSseMessage = (eventName: string, envelope: SseEnvelope) => {
    switch (eventName) {
      case 'question.ready':
      case 'follow-up.ready': {
        const data = envelope.data as SseQuestionReadyData;
        setCurrentQuestionId(data.questionId);
        upsertQna({ questionId: data.questionId, questionText: data.questionText, koreanTranslation: data.koreanTranslation });
        tryPlayQuestion(data.questionId, data.audioUrl);
        break;
      }
      case 'answer.transcribed': {
        const data = envelope.data as SseAnswerTranscribedData;
        upsertQna({ questionId: data.questionId, originalText: data.originalText });
        break;
      }
      case 'answer.corrected': {
        const data = envelope.data as SseAnswerCorrectedData;
        upsertQna({ questionId: data.questionId, correctedText: data.correctedText, correctionReason: data.correctionReason });
        break;
      }
      case 'processing_failed':
        setUiState('PROCESSING');
        break;
      case 'ready-to-complete':
        setUiState('READY_TO_COMPLETE');
        navigate(`/retrospect-memo/${diaryId}`);
        break;
    }
  };

  const handleSseMessageRef = useRef(handleSseMessage);
  useEffect(() => {
    handleSseMessageRef.current = handleSseMessage;
  });

  const syncCurrentQuestion = async (preserveActiveState = false) => {
    try {
      const res = await getCurrentQuestion(diaryId);
      if (res.status === 'READY_TO_COMPLETE') {
        navigate(`/retrospect-memo/${diaryId}`);
      } else if (res.status === 'QUESTION_READY' && res.question?.ttsAudioUrl) {
        const q = res.question;
        setCurrentQuestionId(q.questionId);
        upsertQna({ questionId: q.questionId, questionOrder: q.questionOrder, questionText: q.questionText, koreanTranslation: q.koreanTranslation });
        tryPlayQuestion(q.questionId, q.ttsAudioUrl!);
      } else {
        setUiState('PROCESSING');
      }
    } catch {
      const activeStates: ReflectionUiState[] = ['RECORDING', 'RECORDED', 'UPLOADING'];
      if (!preserveActiveState || !activeStates.includes(uiStateRef.current)) {
        setUiState('ERROR');
      }
    }
  };

  const handleStart = () => {
    unlockAudio();
    setIsStartModalOpen(false);
    void loadPreviousAnswers();

    const controller = subscribeDiarySSE(diaryId, {
      onMessage: (eventName, envelope) => handleSseMessageRef.current(eventName, envelope),
      onError: () => { void syncCurrentQuestion(true); },
    });
    sseAbortRef.current = controller;
    void syncCurrentQuestion();
  };

  useEffect(() => {
    return () => {
      sseAbortRef.current?.abort();
    };
  }, []);

  const confirmUpload = async () => {
    const blob = getPendingBlob();
    if (!currentQuestionId || !blob) return;
    if (blob.size > 10 * 1024 * 1024) {
      setUiState('ERROR');
      return;
    }
    clearPendingBlob();
    setUiState('UPLOADING');
    try {
      await uploadAnswer(diaryId, currentQuestionId, blob);
      uploadedQuestionIdsRef.current.add(currentQuestionId);
      setUiState('PROCESSING');
    } catch {
      setUiState('ERROR');
    }
  };

  const handleMicClick = () => {
    if (uiState === 'READY_TO_RECORD') void startRecording();
    else if (uiState === 'RECORDING') stopRecording();
    else if (uiState === 'RECORDED') void confirmUpload();
  };

  const handleStop = async () => {
    try {
      await pauseDiaryMutation(diaryId);
    } catch {
      /* 무시 */
    }
    navigate('/home');
  };

  const isMicDisabled = !['READY_TO_RECORD', 'RECORDING', 'RECORDED'].includes(uiState);
  const isAiSpeaking = uiState === 'AI_SPEAKING';

  return (
    <div
      className="min-h-screen"
      style={{ background: 'linear-gradient(to bottom, #202939, #000000)' }}
    >
      <div className="pt-[calc(var(--sat)+16px)] flex flex-col gap-4 pb-[120px]">
        {[...qnaList]
          .sort((a, b) => a.questionOrder - b.questionOrder)
          .map((item, index, sorted) => {
            const isCurrentQuestion = currentQuestionId === item.questionId;
            const isPenultimateQuestion = index === sorted.length - 2;
            const showLoading =
              !item.originalText &&
              ((isCurrentQuestion && (uiState === 'UPLOADING' || uiState === 'PROCESSING')) ||
                isPenultimateQuestion);
            return (
              <div key={item.questionId}>
                <AiMessage
                  questionText={item.questionText}
                  koreanTranslation={item.koreanTranslation}
                  isSpeaking={isAiSpeaking && isCurrentQuestion}
                />
                {item.originalText ? (
                  <div className="mt-4">
                    <UserMessage
                      originalText={item.originalText}
                      correctedText={item.correctedText}
                      correctionReason={item.correctionReason}
                    />
                  </div>
                ) : showLoading ? (
                  <div className="mt-4 w-full pr-4 pl-20">
                    <div className="p-4 bg-main-500/30 rounded-[24px]">
                      <div className="flex gap-1 items-center h-5">
                        <span className="w-2 h-2 bg-white/50 rounded-full animate-bounce [animation-delay:0ms]" />
                        <span className="w-2 h-2 bg-white/50 rounded-full animate-bounce [animation-delay:150ms]" />
                        <span className="w-2 h-2 bg-white/50 rounded-full animate-bounce [animation-delay:300ms]" />
                      </div>
                    </div>
                  </div>
                ) : (
                  !isCurrentQuestion && (
                    <div className="mt-4 w-full pr-4 pl-20">
                      <div className="p-4 bg-main-500/30 rounded-[24px]">
                        <p className="text-subheadline text-white/50">답변 없음</p>
                      </div>
                    </div>
                  )
                )}
              </div>
            );
          })}
      </div>

      <div
        className="fixed z-10 left-0 right-0 px-4 flex items-center"
        style={{ bottom: 'max(var(--sab), 16px)' }}
      >
        <button
          onClick={() => setIsStopModalOpen(true)}
          className="w-[74px] h-[42px] bg-error-100 text-error-500 text-[14px] font-semibold rounded-[100px] hover:bg-error-200"
        >
          종료
        </button>

        {uiState === 'RECORDING' && (
          <img
            src={speakingGif}
            alt=""
            className="absolute -top-[120px] left-1/2 -translate-x-1/2"
          />
        )}

        <button
          onClick={handleMicClick}
          disabled={isMicDisabled}
          className="absolute left-1/2 -translate-x-1/2 flex justify-center items-center w-[60px] h-[60px] rounded-[100px]"
          style={{
            background: isMicDisabled
              ? 'linear-gradient(to bottom, #A6B2BF, #697586)'
              : 'linear-gradient(to bottom, #A487D4, #643DA8)',
          }}
        >
          {uiState === 'RECORDED' ? (
            <img src={checkIcon} alt="전송" />
          ) : (
            <img src={speakIcon} alt="녹음" />
          )}
        </button>
      </div>

      {isStartModalOpen && <RetrospectStartModal onStart={handleStart} />}

      {isStopModalOpen && (
        <Modal
          mainText="회고를 종료할까요?"
          subText={'지금까지 나눈 대화는 저장되지만,\n오늘 회고는 여기서 끝나요.'}
          leftButtonText="계속하기"
          rightButtonText="종료하기"
          onLeftClick={() => setIsStopModalOpen(false)}
          onRightClick={handleStop}
        />
      )}
    </div>
  );
}
