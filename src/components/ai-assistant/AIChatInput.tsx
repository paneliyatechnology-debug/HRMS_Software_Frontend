'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Square } from 'lucide-react';

export const AIChatInput: React.FC<{
  isStreaming: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}> = ({ isStreaming, disabled, onSend, onStop }) => {
  const [value, setValue] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const finalTranscriptRef = useRef<string>('');
  const latestTranscriptRef = useRef<string>('');
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || isStreaming || disabled) return;
    setValue('');
    onSend(trimmed);
  };

  const toggleVoiceInput = () => {
    setVoiceError(null);
    if (isListening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        setIsListening(false);
      }
      return;
    }

    if (typeof window === 'undefined') return;
    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      // Let browser/OS use its default automatic speech recognition language
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      finalTranscriptRef.current = '';
      latestTranscriptRef.current = '';

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let finalized = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res?.[0]?.transcript || '';
          if (res?.isFinal) {
            finalized += text;
          } else {
            interim += text;
          }
        }
        const combined = (finalized || interim).trim();
        if (combined) {
          setValue(combined);
          latestTranscriptRef.current = combined;
        }
        if (finalized.trim()) {
          finalTranscriptRef.current = finalized.trim();
        }
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          setVoiceError('Microphone permission denied.');
        } else if (event?.error === 'language-not-supported') {
          setVoiceError('Selected voice language is not supported on this device.');
        } else if (event?.error !== 'aborted' && event?.error !== 'no-speech') {
          setVoiceError('Could not capture voice. Please try again.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        const spoken = (finalTranscriptRef.current || latestTranscriptRef.current).trim();
        finalTranscriptRef.current = '';
        latestTranscriptRef.current = '';
        if (spoken && !disabled) {
          setValue('');
          onSendRef.current(spoken);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Could not start voice recognition.');
    }
  };

  return (
    <div className="p-3 bg-white/55 backdrop-blur-md border-t border-white/60 shrink-0 space-y-1.5">
      {voiceError && (
        <p className="text-[10.5px] text-rose-600 font-medium px-1">{voiceError}</p>
      )}
      <div className="flex items-end gap-1.5 rounded-2xl border border-white/75 ring-1 ring-emerald-950/10 bg-white/70 backdrop-blur-sm px-3 py-2 focus-within:border-[#087C35]/60 focus-within:bg-white/90 shadow-xs transition">
        <textarea
          rows={1}
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={isListening ? 'Listening... speak now' : 'Ask anything about HRMS...'}
          className="flex-1 resize-none bg-transparent text-xs text-[#182820] placeholder:text-[#68766F] focus:outline-none max-h-28 py-1"
        />
        {!isStreaming && (
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={disabled}
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-40 ${
              isListening
                ? 'bg-rose-600 text-white animate-pulse shadow-xs'
                : 'bg-white/80 hover:bg-[#e5f5eb] text-[#166534] border border-emerald-900/10'
            }`}
            title={isListening ? 'Stop listening' : 'Speak to send'}
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
        )}
        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            className="w-8 h-8 rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shrink-0 transition cursor-pointer"
            title="Stop generation"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!value.trim() || disabled}
            className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#087C35] to-[#065D35] hover:opacity-95 text-white flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-40"
            title="Send message"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
