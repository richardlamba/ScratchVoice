import { Download, Loader2, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function OfflineVoiceControl({ enabled, ready, preparing, busy, status, error, onToggle, onDownload }: {
  enabled: boolean; ready: boolean; preparing: boolean; busy: boolean; status: string; error: string | null;
  onToggle: (enabled: boolean) => void; onDownload: () => void;
}) {
  return (
    <section className="space-y-2 border-y py-3" aria-label="Speech recognition settings">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          {enabled ? <WifiOff className="size-4 text-primary" /> : <Wifi className="size-4 text-primary" />}
          {enabled ? 'Offline speech recognition' : 'Online-first speech recognition'}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy || preparing} onClick={() => onToggle(!enabled)}>
            {enabled ? 'Use online mode' : 'Use offline mode'}
          </Button>
          <Button variant="outline" size="sm" disabled={preparing || busy} onClick={onDownload} className="gap-2">
            {preparing ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            {preparing ? 'Downloading…' : ready ? 'Check offline files' : 'Download offline files'}
          </Button>
        </div>
      </div>
      <p role="status" className="break-words text-xs text-muted-foreground">
        {preparing ? status : enabled
          ? ready ? 'Whisper Base is ready. Microphone audio is transcribed on this device.' : 'Offline mode needs a one-time model download while connected.'
          : 'Uses your browser’s online speech-recognition service. If it fails or is unavailable, ScratchVoice shows an error instead of silently switching. Choose offline mode to use Whisper on this device.'}
      </p>
      {error && <p role="alert" className="break-words text-xs text-destructive">{error}</p>}
    </section>
  );
}
