import { Download, Loader2, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

export function OfflineVoiceControl({ enabled, ready, preparing, busy, status, error, onToggle, onDownload }: {
  enabled: boolean; ready: boolean; preparing: boolean; busy: boolean; status: string; error: string | null;
  onToggle: (enabled: boolean) => void; onDownload: () => void;
}) {
  return (
    <section className="space-y-2 border-y py-3" aria-label="Offline voice">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="offline-voice" className="flex items-center gap-2 text-sm font-medium">
          <WifiOff className="size-4 text-primary" /> Offline voice
        </label>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" disabled={preparing || busy} onClick={onDownload} className="gap-2">
            {preparing ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            {preparing ? 'Downloading…' : ready ? 'Check voice files' : 'Download voice files'}
          </Button>
          <Switch id="offline-voice" checked={enabled} disabled={busy} onCheckedChange={onToggle} />
        </div>
      </div>
      <p role="status" className="break-words text-xs text-muted-foreground">
        {preparing ? status : ready ? 'Voice files ready · audio stays on this device' : 'Downloads the multilingual Whisper model once while online. The first download is larger and transcription may be slower on older phones.'}
      </p>
      {error && <p role="alert" className="break-words text-xs text-destructive">{error}</p>}
    </section>
  );
}