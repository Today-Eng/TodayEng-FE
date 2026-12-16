import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';

import BackHeaderLayout from '@/shared/components/BackHeaderLayout';
import {
  createDiaryContext,
  startReflectionSession,
} from '@/features/retrospect/create/api/diaryApi';

import loadingGif from '@/assets/loading.gif';

interface DiaryContextState {
  memo?: string;
  images?: File[];
  latitude?: number;
  longitude?: number;
}

export default function RetrospectLoading() {
  const navigate = useNavigate();
  const location = useLocation();
  const { diaryId: diaryIdParam } = useParams<{ diaryId: string }>();
  const diaryId = Number(diaryIdParam);
  const calledRef = useRef(false);
  const activeRef = useRef(true);
  const contextDataRef = useRef(location.state as DiaryContextState | null);
  const [hasError, setHasError] = useState(false);
  const [retryTrigger, setRetryTrigger] = useState(0);

  useEffect(() => {
    activeRef.current = true;

    if (!diaryId || calledRef.current) return () => { activeRef.current = false; };
    calledRef.current = true;

    const delay = new Promise<void>((resolve) => setTimeout(resolve, 3000));

    const run = async () => {
      setHasError(false);
      const ctx = contextDataRef.current;

      if (ctx) {
        try {
          await createDiaryContext(diaryId, {
            memo: ctx.memo,
            images: ctx.images,
            latitude: ctx.latitude,
            longitude: ctx.longitude,
          });
        } catch {
          if (activeRef.current) setHasError(true);
          return;
        }
      }

      const [sessionResult] = await Promise.allSettled([startReflectionSession(diaryId), delay]);

      if (!activeRef.current) return;

      if (sessionResult.status === 'rejected') {
        const status = (sessionResult.reason as { status?: number })?.status;
        if (status !== 409) {
          setHasError(true);
          return;
        }
      }

      navigate(`/retrospect-session/${diaryId}`);
    };

    void run();

    return () => {
      activeRef.current = false;
    };
  }, [diaryId, navigate, retryTrigger]);

  const handleRetry = () => {
    calledRef.current = false;
    setRetryTrigger((c) => c + 1);
  };

  if (hasError) {
    return (
      <div>
        <BackHeaderLayout title="회고하기" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[308px] flex flex-col items-center gap-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <h1 className="text-title2 font-semibold">질문 준비에 실패했어요</h1>
            <p className="text-body text-gray-600">
              입력하신 내용은 그대로 있어요. 다시 시도해주세요.
            </p>
          </div>
          <button
            onClick={handleRetry}
            className="bg-main-500 text-white text-[14px] font-semibold h-[42px] px-4 rounded-[100px] w-[142px]"
          >
            다시 시도하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <BackHeaderLayout title="회고하기" />
      <div className="flex flex-col items-center mt-[208px]">
        <img src={loadingGif} alt="loading" className="w-[247px] h-[247px]" />
        <div className="mt-[30px] flex flex-col items-center">
          <h1 className="text-title2 font-semibold mb-4">오늘의 질문을 준비하고 있어요</h1>
          <p className="text-body text-gray-600 text-center">
            입력한 내용과 오늘의 정보를
            <br /> 바탕으로 대화를 만들고 있어요.
          </p>
        </div>
      </div>
    </div>
  );
}
