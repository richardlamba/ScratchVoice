import { Download, Loader2, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function OfflineVoiceControl({ ready, preparing, busy, status, error, onDownload }: {
  enabled: boolean; ready: boolean; preparing: boolean; busy: boolean; status: string; error: string | null;
  onToggle: (enabled: boolean) => void; onDownload: () => void;
}) {
  return (
    <section className="space-y-2 border-y py-3" aria-label="Offline-only voice">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <WifiOff className="size-4 text-primary" /> Offline-only voice
        </div>
        <Button variant="outline" size="sm" disabled={preparing || busy} onClick={onDownload} className="gap-2">
          {preparing ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          {preparing ? 'Downloading…' : ready ? 'Check voice files' : 'Download voice files'}
        </Button>
      </div>
      <p role="status" className="break-words text-xs text-muted-foreground">
        {preparing ? status : ready ? 'Whisper Base is ready · microphone audio is transcribed on this device' : 'First download requires internet. After setup, speech recognition runs locally; older phones may take longer.'}
      </p>
      {error && <p role="alert" className="break-words text-xs text-destructive">{error}</p>}
    </section>
  );
}
