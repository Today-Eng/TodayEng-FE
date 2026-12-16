import { useEffect, useRef } from 'react';
import { toAbsoluteAudioUrl } from '@/features/retrospect/create/api/diaryApi';
import type { ReflectionUiState } from '@/features/retrospect/create/types';

export function useTtsPlayer(setUiState: (state: ReflectionUiState) => void) {
  const audioRef = useRef(new Audio());

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio.pause();
    };
  }, []);

  const unlockAudio = () => {
    audioRef.current.play().catch(() => {});
    audioRef.current.pause();
  };

  const playQuestion = (audioUrl: string): Promise<void> => {
    const audio = audioRef.current;
    audio.pause();
    audio.src = toAbsoluteAudioUrl(audioUrl);
    audio.load();
    setUiState('AI_SPEAKING');

    return new Promise<void>((resolve) => {
      const cleanup = () => {
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
      };
      const onEnded = () => {
        cleanup();
        setUiState('READY_TO_RECORD');
        resolve();
      };
      const onError = () => {
        cleanup();
        setUiState('READY_TO_RECORD');
        resolve();
      };
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      audio.play().catch(() => {
        cleanup();
        setUiState('READY_TO_RECORD');
        resolve();
      });
    });
  };

  return { playQuestion, unlockAudio };
}
