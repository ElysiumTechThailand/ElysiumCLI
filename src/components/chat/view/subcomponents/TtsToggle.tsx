/**
 * EG-fork P7: TTS toggle button.
 *
 * Sits in the chat composer alongside MicButton. Click to enable/disable
 * auto-speak of assistant replies. When TTS is actively speaking, clicking
 * stops the in-flight utterance immediately.
 *
 * Hidden in browsers without window.speechSynthesis (e.g. some embedded WebViews).
 */
import { Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type TtsToggleProps = {
  enabled: boolean;
  speaking: boolean;
  supported: boolean;
  onToggle: () => void;
  onStop: () => void;
  className?: string;
};

export default function TtsToggle({
  enabled,
  speaking,
  supported,
  onToggle,
  onStop,
  className = '',
}: TtsToggleProps) {
  const { t } = useTranslation('chat');

  if (!supported) return null;

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    if (speaking) {
      onStop();
      return;
    }
    onToggle();
  };

  const label = speaking
    ? t('voice.stopSpeaking', { defaultValue: 'Stop speaking' })
    : enabled
      ? t('voice.disableTts', { defaultValue: 'Disable auto-speak' })
      : t('voice.enableTts', { defaultValue: 'Enable auto-speak' });

  return (
    <button
      type="button"
      onClick={handleClick}
      title={label}
      aria-label={label}
      aria-pressed={enabled}
      className={`flex items-center justify-center rounded-xl transition-colors ${
        enabled
          ? 'bg-primary/10 text-primary hover:bg-primary/15'
          : 'text-muted-foreground hover:bg-accent/60'
      } ${speaking ? 'animate-pulse' : ''} ${className}`}
    >
      {enabled ? (
        <Volume2 className="h-5 w-5" />
      ) : (
        <VolumeX className="h-5 w-5" />
      )}
    </button>
  );
}
