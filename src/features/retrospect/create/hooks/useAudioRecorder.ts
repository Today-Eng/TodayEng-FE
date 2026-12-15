import { useEffect, useRef } from 'react';
import type { ReflectionUiState } from '@/features/retrospect/create/types';

export function useAudioRecorder(setUiState: (state: ReflectionUiState) => void) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const pendingBlobRef = useRef<Blob | null>(null);

  useEffect(() => {
    const recorder = recorderRef;
    return () => {
      recorder.current?.stop();
    };
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        pendingBlobRef.current = new Blob(chunksRef.current, { type: 'audio/webm' });
        setUiState('RECORDED');
      };

      recorder.start();
      recorderRef.current = recorder;
      setUiState('RECORDING');
    } catch {
      setUiState('ERROR');
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
  };

  const getPendingBlob = () => pendingBlobRef.current;

  const clearPendingBlob = () => {
    pendingBlobRef.current = null;
  };

  return { startRecording, stopRecording, getPendingBlob, clearPendingBlob };
}
