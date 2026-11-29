import { Receipt, Stethoscope, StickyNote, Trash2, Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { speakText } from "@/hooks/use-speech";
import { buildWhoOwesWhatSpeech, calculateSplit, formatRupees } from "@/lib/split-math";
import type { AppMode, SavedEntry } from "@/lib/scratchvoice-types";

interface SavedItemsViewProps {
  entries: SavedEntry[];
  onOpen: (entry: SavedEntry) => void;
  onDelete: (id: string) => void;
}

const MODE_META: Array<{ mode: AppMode; label: string; icon: typeof StickyNote }> = [
  { mode: "split", label: "Split", icon: Receipt },
  { mode: "doctor", label: "Doctor", icon: Stethoscope },
  { mode: "notes", label: "Notes", icon: StickyNote },
];

export function SavedItemsView({ entries, onOpen, onDelete }: SavedItemsViewProps) {
  if (entries.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-base font-medium text-foreground">No saved items yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Record or type a voice scratch, review it, and tap Confirm and Save.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {MODE_META.map(({ mode, label, icon: Icon }) => {
        const group = entries.filter((e) => e.mode === mode);
        if (group.length === 0) return null;
        return (
          <section key={mode} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Icon className="size-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {label} ({group.length})
              </h2>
            </div>
            <div className="space-y-2.5">
              {group.map((entry) => {
                const dateLabel = new Date(entry.createdAt).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                });
                const splitCalc = entry.splitData ? calculateSplit(entry.splitData) : null;
                return (
                  <Card key={entry.id} className="overflow-hidden">
                    <CardContent className="flex items-start justify-between gap-3 p-4">
                      <button
                        type="button"
                        onClick={() => onOpen(entry)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
                            {entry.mode === "split"
                              ? entry.splitData?.title || "Group Split"
                              : entry.mode === "doctor"
                                ? entry.doctorData?.symptoms[0] || "Clinical Note"
                                : entry.notesData?.title || "Voice Note"}
                          </span>
                          <Badge variant="outline" className="text-xs font-normal">
                            {dateLabel}
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {entry.mode === "split" && splitCalc
                            ? `Total ${formatRupees(splitCalc.groupTotal)} · ${splitCalc.people.join(", ")}`
                            : entry.mode === "doctor" && entry.doctorData
                              ? `${entry.doctorData.medicines.length} medicine(s)${entry.doctorData.followUp ? ` · ${entry.doctorData.followUp}` : ""}`
                              : entry.notesData
                                ? `${entry.notesData.todos.length} to-do(s)${entry.notesData.body ? ` · ${entry.notesData.body}` : ""}`
                                : entry.transcript}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {entry.mode === "split" && splitCalc && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Read who owes what"
                            onClick={() => speakText(buildWhoOwesWhatSpeech(splitCalc), "en-IN")}
                          >
                            <Volume2 className="size-4" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Delete saved item"
                          onClick={() => onDelete(entry.id)}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}