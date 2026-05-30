/**
 * EG-fork: Mic toggle button (browser-native Web Speech STT).
 *
 * Replaces the OLD server-Whisper MicButton tree. Pulses while listening and
 * returns null when STT is unsupported, so unsupported browsers see no change.
 * Mirrors TtsToggle styling so the two sit together in the composer toolbar.
 */
import { Mic, MicOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type Props = {
  supported?: boolean;
  listening?: boolean;
  onToggle?: () => void;
  className?: string;
};

export default function MicToggle({
  supported = false,
  listening = false,
  onToggle,
  className = '',
}: Props) {
  const { t } = useTranslation('chat');

  if (!supported) return null;

  const label = listening
    ? t('voice.stopListening', { defaultValue: 'Stop listening' })
    : t('voice.startListening', { defaultValue: 'Start voice input' });

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle?.();
      }}
      title={label}
      aria-label={label}
      aria-pressed={listening}
      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
        listening
          ? 'bg-red-500/15 text-red-500 animate-pulse'
          : 'text-muted-foreground hover:bg-accent/60'
      } ${className}`}
    >
      {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
    </button>
  );
}
