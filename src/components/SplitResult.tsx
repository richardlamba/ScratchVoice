import { useState } from "react";
import { ChevronDown, ChevronUp, Mic, Plus, Trash2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { speakText } from "@/hooks/use-speech";
import { buildWhoOwesWhatSpeech, calculateSplit, formatRupees } from "@/lib/split-math";
import type { SplitData } from "@/lib/scratchvoice-types";

interface SplitResultProps {
  data: SplitData;
  ttsLang: string;
  isEditing: boolean;
  onChange: (next: SplitData) => void;
  onFollowUp: (command: string) => Promise<void>;
  followUpBusy: boolean;
  onStartFollowUpMic?: () => void;
  isListeningFollowUp?: boolean;
}

export function SplitResult({
  data,
  ttsLang,
  isEditing,
  onChange,
  onFollowUp,
  followUpBusy,
  onStartFollowUpMic,
  isListeningFollowUp,
}: SplitResultProps) {
  const [expandedPerson, setExpandedPerson] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState("");
  const calc = calculateSplit(data);

  const handleSpeakSummary = () => {
    const speech = buildWhoOwesWhatSpeech(calc);
    speakText(speech, ttsLang);
  };

  const handleResolveAmbiguous = (chosenName: string) => {
    const prompt = data.ambiguousPrompt;
    if (!prompt) return;
    const added = prompt.pendingExpenses.map((p, i) => ({
      id: `exp-${Date.now()}-${i}`,
      person: chosenName,
      item: p.item,
      amount: p.amount,
      ...(p.sharedBy ? { sharedBy: p.sharedBy } : {}),
    }));
    const next: SplitData = {
      title: data.title,
      expenses: [...data.expenses, ...added],
      ...(data.itemOnlyPeople ? { itemOnlyPeople: data.itemOnlyPeople } : {}),
    };
    onChange(next);
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = followUpText.trim();
    if (!cmd) return;
    if (/who\s+owes\s+(?:what|whom)|kisne\s+kitna|kaun\s+kisko/i.test(cmd)) {
      handleSpeakSummary();
      setFollowUpText("");
      return;
    }
    setFollowUpText("");
    await onFollowUp(cmd);
  };

  const updateExpense = (id: string, patch: { person?: string; item?: string; amount?: number }) => {
    onChange({
      ...data,
      expenses: data.expenses.map((exp) => (exp.id === id ? { ...exp, ...patch } : exp)),
    });
  };

  const removeExpense = (id: string) => {
    onChange({ ...data, expenses: data.expenses.filter((exp) => exp.id !== id) });
  };

  const addBlankExpense = () => {
    onChange({
      ...data,
      expenses: [...data.expenses, { id: `exp-${Date.now()}`, person: "", item: "", amount: 0 }],
    });
  };

  return (
    <div className="space-y-4">
      {data.ambiguousPrompt && (
        <Card className="border-warning-border bg-warning text-warning-foreground">
          <CardContent className="pt-5">
            <p className="font-semibold">Which {data.ambiguousPrompt.spokenName}?</p>
            <p className="mt-1 text-sm opacity-90">
              More than one person matches that name. Pick who paid:
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.ambiguousPrompt.candidates.map((cand) => (
                <Button key={cand} size="sm" variant="secondary" onClick={() => handleResolveAmbiguous(cand)}>
                  {cand}
                </Button>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleResolveAmbiguous(`${data.ambiguousPrompt?.spokenName} (New)`)}
              >
                New person
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            {isEditing ? (
              <Input
                value={data.title}
                onChange={(e) => onChange({ ...data, title: e.target.value })}
                aria-label="Split title"
                className="font-semibold"
              />
            ) : (
              <CardTitle className="text-lg">{data.title || "Group Split"}</CardTitle>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={handleSpeakSummary} className="shrink-0 gap-1.5">
              <Volume2 className="size-4" />
              Who owes what?
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Expenses Table */}
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  {isEditing && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.expenses.map((exp) => (
                  <TableRow key={exp.id}>
                    <TableCell className="font-medium">
                      {isEditing ? (
                        <Input
                          value={exp.person}
                          onChange={(e) => updateExpense(exp.id, { person: e.target.value })}
                          className="h-8 min-w-24"
                        />
                      ) : (
                        exp.person
                      )}
                    </TableCell>
                    <TableCell>
                      {isEditing ? (
                        <Input
                          value={exp.item}
                          onChange={(e) => updateExpense(exp.id, { item: e.target.value })}
                          className="h-8 min-w-28"
                        />
                      ) : (
                        <div>
                          <span>{exp.item}</span>
                          {exp.sharedBy && exp.sharedBy.length > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Shared by: {exp.sharedBy.join(", ")}
                            </p>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {isEditing ? (
                        <Input
                          type="number"
                          min={0}
                          value={exp.amount || ""}
                          onChange={(e) => updateExpense(exp.id, { amount: Math.max(0, Number(e.target.value) || 0) })}
                          className="ml-auto h-8 w-24 text-right"
                        />
                      ) : (
                        formatRupees(exp.amount)
                      )}
                    </TableCell>
                    {isEditing && (
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeExpense(exp.id)}
                          aria-label="Remove row"
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {isEditing && (
            <Button type="button" variant="outline" size="sm" onClick={addBlankExpense} className="gap-1.5">
              <Plus className="size-4" />
              Add expense row
            </Button>
          )}

          {/* Totals Summary */}
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/60 p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Group Total</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{formatRupees(calc.groupTotal)}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {calc.hasCustomItemShares ? "Avg. per person" : "Equal Share"}
              </p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{formatRupees(calc.equalShare)}</p>
            </div>
          </div>

          {/* Settle-up */}
          <div>
            <h3 className="text-sm font-semibold text-foreground">Settle Up (Minimum Payments)</h3>
            {calc.settlements.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Everyone is even — no payments needed.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {calc.settlements.map((s) => (
                  <li
                    key={`${s.from}-${s.to}`}
                    className="flex items-center justify-between rounded-xl border bg-accent/50 px-4 py-3 text-sm font-medium"
                  >
                    <span>
                      <strong>{s.from}</strong> owes <strong>{s.to}</strong>
                    </span>
                    <span className="text-base font-bold text-primary tabular-nums">{formatRupees(s.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Per-person itemized summary */}
          <div>
            <h3 className="text-sm font-semibold text-foreground">Itemized Summary by Person</h3>
            <div className="mt-2 space-y-2">
              {calc.summaries.map((p) => {
                const open = expandedPerson === p.name;
                return (
                  <div key={p.name} className="rounded-xl border bg-card">
                    <button
                      type="button"
                      onClick={() => setExpandedPerson(open ? null : p.name)}
                      className="flex w-full items-center justify-between px-4 py-3 text-left text-sm"
                    >
                      <div>
                        <span className="font-semibold">{p.name}</span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          Paid {formatRupees(p.totalPaid)} · Share {formatRupees(p.totalShare)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold tabular-nums text-primary">
                          {p.netBalance > 0.01
                            ? `+${formatRupees(p.netBalance)}`
                            : p.netBalance < -0.01
                              ? `-${formatRupees(-p.netBalance)}`
                              : "Settled"}
                        </span>
                        {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </div>
                    </button>
                    {open && (
                      <div className="border-t px-4 py-3 text-xs text-muted-foreground space-y-2">
                        <div>
                          <p className="font-medium text-foreground">Paid:</p>
                          {p.paidItems.length === 0 ? (
                            <p>Nothing paid directly</p>
                          ) : (
                            p.paidItems.map((it, idx) => (
                              <p key={idx}>
                                {it.item} — {formatRupees(it.amount)}
                              </p>
                            ))
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-foreground">Shares included in:</p>
                          {p.sharedItems.map((sh, idx) => (
                            <p key={idx}>
                              {sh.item} ({formatRupees(sh.itemTotal)} ÷ {sh.sharedCount}) = {formatRupees(sh.yourShare)}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Follow-up command bar */}
          <form onSubmit={handleFollowUpSubmit} className="space-y-2 border-t pt-4">
            <label htmlFor="split-followup" className="text-xs font-medium text-muted-foreground">
              Follow-up (e.g. &ldquo;Rahul paid 200 for snacks&rdquo; or &ldquo;Add Meera, she joins for the cab only&rdquo;)
            </label>
            <div className="flex gap-2">
              <Input
                id="split-followup"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                placeholder="Add expense, adjust who shares an item, or ask who owes what..."
                disabled={followUpBusy}
              />
              {onStartFollowUpMic && (
                <Button
                  type="button"
                  variant={isListeningFollowUp ? "destructive" : "outline"}
                  size="icon"
                  onClick={onStartFollowUpMic}
                  aria-label="Speak follow-up"
                >
                  <Mic className="size-4" />
                </Button>
              )}
              <Button type="submit" disabled={followUpBusy || !followUpText.trim()}>
                {followUpBusy ? "..." : "Apply"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}