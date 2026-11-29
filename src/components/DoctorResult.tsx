import { useState } from "react";
import { AlertTriangle, Check, IndianRupee, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { calculateMedicinesPrice, matchMedicineName } from "@/lib/medicine-matcher";
import { formatRupees } from "@/lib/split-math";
import {
  SAMPLE_MEDICINES,
  type ClinicPriceList,
  type DoctorMedicine,
  type DoctorNoteData,
} from "@/lib/scratchvoice-types";

interface DoctorResultProps {
  data: DoctorNoteData;
  clinicPrices: ClinicPriceList;
  isEditing: boolean;
  onChange: (next: DoctorNoteData) => void;
  onSaveClinicPrices: (prices: ClinicPriceList) => void;
}

export function DoctorResult({
  data,
  clinicPrices,
  isEditing,
  onChange,
  onSaveClinicPrices,
}: DoctorResultProps) {
  const [showPrices, setShowPrices] = useState(false);
  const [draftPrices, setDraftPrices] = useState<ClinicPriceList>(clinicPrices);
  const [newMedicineName, setNewMedicineName] = useState("");
  const catalogMedicines = [...new Set([...SAMPLE_MEDICINES, ...Object.keys(clinicPrices)])].sort((a, b) => a.localeCompare(b));

  const pricing = calculateMedicinesPrice(data.medicines, clinicPrices);
  const unconfirmedCount = data.medicines.filter((m) => {
    const localMatch = matchMedicineName(m.spokenName, catalogMedicines);
    const hasSuggestions = localMatch.candidates.some((name) => name.toLowerCase() !== m.spokenName.toLowerCase());
    return (m.needsConfirmation && !m.confirmed) || hasSuggestions;
  }).length;

  const confirmMedicine = (id: string, chosenName: string) => {
    onChange({
      ...data,
      medicines: data.medicines.map((m) =>
        m.id === id ? { ...m, matchedName: chosenName, needsConfirmation: false, confirmed: true } : m,
      ),
    });
  };

  const updateMedicine = (id: string, patch: Partial<DoctorMedicine>) => {
    onChange({
      ...data,
      medicines: data.medicines.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  };

  const removeMedicine = (id: string) => {
    onChange({ ...data, medicines: data.medicines.filter((m) => m.id !== id) });
  };

  const addMedicine = () => {
    const firstMed = catalogMedicines[0] ?? "Paracetamol";
    onChange({
      ...data,
      medicines: [
        ...data.medicines,
        {
          id: `med-${Date.now()}`,
          spokenName: firstMed,
          matchedName: firstMed,
          dose: "",
          frequency: "",
          timing: "",
          duration: "",
          needsConfirmation: false,
          candidates: [firstMed],
          confirmed: true,
        },
      ],
    });
  };

  const handleSavePrices = () => {
    onSaveClinicPrices(draftPrices);
    setShowPrices(false);
  };

  return (
    <div className="space-y-4">
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-warning-border bg-warning px-4 py-2.5 text-sm font-medium text-warning-foreground"
      >
        <AlertTriangle className="size-4 shrink-0" />
        <span>Prototype only. Not for real patient data.</span>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-lg">Clinical Note</CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDraftPrices(clinicPrices);
                setShowPrices((v) => !v);
              }}
              className="gap-1.5"
            >
              <IndianRupee className="size-3.5" />
              Clinic Price List
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Optional Clinic Price List Editor */}
          {showPrices && (
            <div className="rounded-xl border bg-muted/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Set Clinic Medicine Prices (₹)</p>
                <Button type="button" size="sm" onClick={handleSavePrices}>
                  Save prices
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
                {catalogMedicines.map((med) => (
                  <label key={med} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{med}</span>
                    <Input
                      type="number"
                      min={0}
                      placeholder="₹0"
                      value={draftPrices[med] ?? ""}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraftPrices((prev) => ({
                          ...prev,
                          [med]: Number.isFinite(val) && val > 0 ? val : 0,
                        }));
                      }}
                      className="h-8 w-20 text-right"
                    />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Input value={newMedicineName} onChange={(e) => setNewMedicineName(e.target.value)} placeholder="Add medicine name from local records" aria-label="New local medicine name" className="min-w-0 flex-1" />
                <Button type="button" variant="secondary" size="sm" disabled={!newMedicineName.trim() || catalogMedicines.some((name) => name.toLowerCase() === newMedicineName.trim().toLowerCase())} onClick={() => {
                  const name = newMedicineName.trim();
                  if (!name) return;
                  setDraftPrices((prev) => ({ ...prev, [name]: 0 }));
                  setNewMedicineName("");
                }}>Add name</Button>
              </div>
              <p className="text-xs text-muted-foreground">Names are stored locally with this clinic's price list. A price is optional.</p>
            </div>
          )}

          {/* Symptoms */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Symptoms</h3>
            {isEditing ? (
              <Textarea
                value={data.symptoms.join("\n")}
                onChange={(e) =>
                  onChange({
                    ...data,
                    symptoms: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                  })
                }
                rows={2}
                className="mt-1.5"
              />
            ) : data.symptoms.length > 0 ? (
              <ul className="mt-1.5 list-disc pl-5 text-sm space-y-1">
                {data.symptoms.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">None mentioned</p>
            )}
          </section>

          {/* Advice */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Advice</h3>
            {isEditing ? (
              <Textarea
                value={data.advice.join("\n")}
                onChange={(e) =>
                  onChange({
                    ...data,
                    advice: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                  })
                }
                rows={2}
                className="mt-1.5"
              />
            ) : data.advice.length > 0 ? (
              <ul className="mt-1.5 list-disc pl-5 text-sm space-y-1">
                {data.advice.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">None mentioned</p>
            )}
          </section>

          {/* Medicines */}
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Medicines</h3>
              {unconfirmedCount > 0 && (
                <span className="text-xs font-medium text-warning-foreground">
                  {unconfirmedCount} highlighted — tap to confirm
                </span>
              )}
            </div>
            {data.medicines.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted-foreground">No medicines spoken</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-lg border">
                <Table className="text-xs sm:text-sm">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-2">Name</TableHead>
                      <TableHead className="px-2">Dose</TableHead>
                      <TableHead className="px-2">Freq.</TableHead>
                      <TableHead className="px-2">Timing</TableHead>
                      <TableHead className="px-2">Duration</TableHead>
                      {isEditing && <TableHead className="w-10" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.medicines.map((med) => {
                      const localMatch = matchMedicineName(med.spokenName, catalogMedicines);
                      const suggestions = localMatch.candidates.filter((name) => name.toLowerCase() !== med.spokenName.toLowerCase());
                      const flagged = (med.needsConfirmation && !med.confirmed) || suggestions.length > 0;
                      return (
                        <TableRow
                          key={med.id}
                          className={flagged ? "bg-warning/75 text-warning-foreground" : undefined}
                        >
                          <TableCell className="font-medium align-top">
                            {isEditing ? (
                              <Select
                                value={catalogMedicines.includes(med.matchedName) ? med.matchedName : ""}
                                onValueChange={(v) =>
                                  updateMedicine(med.id, { matchedName: v, needsConfirmation: false, confirmed: true })
                                }
                              >
                                <SelectTrigger className="h-8 min-w-36">
                                  <SelectValue placeholder={med.matchedName || "Pick medicine"} />
                                </SelectTrigger>
                                <SelectContent>
                                  {catalogMedicines.map((name) => (
                                    <SelectItem key={name} value={name}>
                                      {name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <div className="space-y-1.5">
                                <div>{flagged ? med.spokenName : med.matchedName}</div>
                                {flagged && (
                                  <div className="space-y-1">
                                    <p className="text-xs font-normal">
                                      Heard &ldquo;{med.spokenName}&rdquo; — confirm:
                                    </p>
                                    <div className="flex flex-wrap gap-1">
                                      {[...new Set([...suggestions, ...med.candidates])].map((cand) => (
                                        <Button
                                          key={cand}
                                          type="button"
                                          size="sm"
                                          variant="secondary"
                                          className="h-7 gap-1 px-2 text-xs"
                                          onClick={() => confirmMedicine(med.id, cand)}
                                        >
                                          <Check className="size-3" />
                                          {cand}
                                        </Button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            {isEditing ? (
                              <Input
                                value={med.dose}
                                onChange={(e) => updateMedicine(med.id, { dose: e.target.value })}
                                className="h-8 w-20"
                              />
                            ) : (
                              med.dose || "—"
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            {isEditing ? (
                              <Input
                                value={med.frequency}
                                onChange={(e) => updateMedicine(med.id, { frequency: e.target.value })}
                                className="h-8 w-28"
                              />
                            ) : (
                              med.frequency || "—"
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            {isEditing ? (
                              <Input
                                value={med.timing}
                                onChange={(e) => updateMedicine(med.id, { timing: e.target.value })}
                                className="h-8 w-28"
                              />
                            ) : (
                              med.timing || "—"
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            {isEditing ? (
                              <Input
                                value={med.duration}
                                onChange={(e) => updateMedicine(med.id, { duration: e.target.value })}
                                className="h-8 w-24"
                              />
                            ) : (
                              med.duration || "—"
                            )}
                          </TableCell>
                          {isEditing && (
                            <TableCell className="align-top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeMedicine(med.id)}
                                aria-label="Remove medicine"
                              >
                                <Trash2 className="size-4 text-destructive" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            {isEditing && (
              <Button type="button" variant="outline" size="sm" onClick={addMedicine} className="mt-2 gap-1.5">
                <Plus className="size-4" />
                Add medicine from list
              </Button>
            )}
          </section>

          {/* Follow-up */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Follow-up</h3>
            {isEditing ? (
              <Input
                value={data.followUp}
                onChange={(e) => onChange({ ...data, followUp: e.target.value })}
                className="mt-1.5"
              />
            ) : (
              <p className="mt-1 text-sm">{data.followUp || "None mentioned"}</p>
            )}
          </section>

          {/* Optional Priced Medicine Total */}
          {pricing.pricedCount > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
              <span className="font-medium">
                Estimated Medicine Total ({pricing.pricedCount} priced)
              </span>
              <span className="text-base font-bold text-primary tabular-nums">{formatRupees(pricing.total)}</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}