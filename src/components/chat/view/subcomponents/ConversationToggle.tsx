/**
 * EG-fork: Natural-voice conversation toggle button.
 *
 * Bound to useVoiceConversation.toggle — turns the hands-free continuous-voice
 * loop on/off. Pulses while active. Returns null when the combined STT+TTS
 * pipeline is unsupported (non-secure-context or non-Chromium/WebKit), so users
 * never see a dead button. Mirrors MicToggle styling so the voice cluster reads
 * as one group in the composer toolbar.
 */
import { AudioLines } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type Props = {
  supported?: boolean;
  active?: boolean;
  onToggle?: () => void;
  className?: string;
};

export default function ConversationToggle({
  supported = false,
  active = false,
  onToggle,
  className = '',
}: Props) {
  const { t } = useTranslation('chat');

  if (!supported) return null;

  const label = active
    ? t('voice.conversationOff', { defaultValue: 'Stop voice conversation' })
    : t('voice.conversationOn', { defaultValue: 'Start voice conversation' });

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
      aria-pressed={active}
      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
        active
          ? 'bg-primary/15 text-primary animate-pulse'
          : 'text-muted-foreground hover:bg-accent/60'
      } ${className}`}
    >
      <AudioLines className="h-4 w-4" />
    </button>
  );
}
