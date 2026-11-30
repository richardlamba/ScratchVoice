import { describe, expect, it } from "vitest";
import { fallbackParseDoctor, fallbackParseNotes, fallbackParseSplit } from "@/lib/fallback-parser";
import { calculateMedicinesPrice, matchMedicineName } from "@/lib/medicine-matcher";
import { addPersonToSpecificItems, calculateSplit } from "@/lib/split-math";
import type { SplitData } from "@/lib/scratchvoice-types";
import { DEFAULT_SHORTCUT, formatShortcut, matchesShortcut } from "@/hooks/use-quick-capture";

describe("ScratchVoice Acceptance Tests", () => {
  it("1. Rahul/Priya/Rohit split produces three balances, ₹1500 total, ₹500 equal share, and minimum settle-up", () => {
    const split = fallbackParseSplit(
      "Rahul paid eight hundred for the cab, Priya got the snacks for four hundred, Rohit paid three hundred for tickets.",
    );
    const calc = calculateSplit(split);

    expect(calc.people).toEqual(["Rahul", "Priya", "Rohit"]);
    expect(calc.groupTotal).toBe(1500);
    expect(calc.equalShare).toBe(500);
    expect(calc.settlements).toEqual([
      { from: "Rohit", to: "Rahul", amount: 200 },
      { from: "Priya", to: "Rahul", amount: 100 },
    ]);
  });

  it("2. Saying 'Rahul paid two hundred for snacks' afterward adds to the same Rahul", () => {
    const initial = fallbackParseSplit(
      "Rahul paid eight hundred for the cab, Priya got the snacks for four hundred, Rohit paid three hundred for tickets.",
    );
    const updated = fallbackParseSplit("Rahul paid two hundred for snacks", initial);
    const calc = calculateSplit(updated);

    expect(calc.people).toEqual(["Rahul", "Priya", "Rohit"]);
    const rahul = calc.summaries.find((s) => s.name === "Rahul");
    expect(rahul?.totalPaid).toBe(1000);
    expect(calc.groupTotal).toBe(1700);
  });

  it("2b. Ambiguous name prompts 'Which Rahul?' when two Rahuls exist", () => {
    const existing: SplitData = {
      title: "Trip",
      expenses: [
        { id: "1", person: "Rahul S", item: "Cab", amount: 500 },
        { id: "2", person: "Rahul K", item: "Snacks", amount: 300 },
      ],
    };
    const updated = fallbackParseSplit("Rahul paid two hundred for water", existing);
    expect(updated.ambiguousPrompt?.spokenName).toBe("Rahul");
    expect(updated.ambiguousPrompt?.candidates).toEqual(["Rahul S", "Rahul K"]);
  });

  it("2c. Adding Meera for the cab only adjusts only cab shares", () => {
    const initial = fallbackParseSplit(
      "Rahul paid eight hundred for the cab, Priya got the snacks for four hundred, Rohit paid three hundred for tickets.",
    );
    const { updated, matchedCount } = addPersonToSpecificItems(initial, "Meera", ["cab"]);
    expect(matchedCount).toBe(1);
    const calc = calculateSplit(updated);
    const meera = calc.summaries.find((s) => s.name === "Meera");
    expect(meera?.totalShare).toBe(200);
    expect(meera?.netBalance).toBe(-200);
  });

  it("3 & 5. Doctor paracetamol example produces structured note and never invents unspoken medicines or doses", () => {
    const note = fallbackParseDoctor(
      "Fever for three days, mild cough. Paracetamol 500, twice a day after food, for five days. Come back if fever continues.",
    );
    expect(note.symptoms.length).toBeGreaterThan(0);
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]?.matchedName).toBe("Paracetamol");
    expect(note.medicines[0]?.dose).toBe("500");
    expect(note.medicines[0]?.frequency.toLowerCase()).toContain("twice");
    expect(note.medicines[0]?.timing.toLowerCase()).toContain("after food");
    expect(note.medicines[0]?.duration).toBe("5 days");
    expect(note.followUp.toLowerCase()).toContain("come back");

    const pricing = calculateMedicinesPrice(note.medicines, { Paracetamol: 35 });
    expect(pricing.total).toBe(35);
  });

  it("Doctor attaches a combined after-meal and twice-daily fragment to the next medicine", () => {
    const note = fallbackParseDoctor("Fever. After meal twice a day. Paracetamol 400 for 5 days.");
    expect(note.symptoms).toEqual(["Fever"]);
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      dose: "400",
      frequency: "twice a day",
      timing: "After meal",
      duration: "5 days",
    });
  });

  it("Doctor organizes two daily medicine schedules from one natural spoken instruction", () => {
    const note = fallbackParseDoctor(
      "Okay, you have a fever, and you should take Paracetamol 400 every day in the morning after breakfast, around 8:00, and then again in the evening after dinner, around 9 pm, for 5 days.",
    );
    expect(note.symptoms.map((item) => item.toLowerCase())).toContain("fever");
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      dose: "400",
      frequency: "Twice a day",
      timing: expect.stringContaining("morning"),
      duration: "5 days",
    });
    expect(note.medicines[0]?.timing.toLowerCase()).toContain("after breakfast");
    expect(note.medicines[0]?.timing.toLowerCase()).toContain("evening");
    expect(note.medicines[0]?.timing.toLowerCase()).toContain("after dinner");
    expect(note.medicines[0]?.timing).toContain("8:00");
    expect(note.medicines[0]?.timing.toLowerCase()).toContain("9 pm");
    expect(note.symptoms.some((item) => /take paracetamol/i.test(item))).toBe(false);
  });

  it("Doctor does not classify a leading 'so take' instruction as a symptom", () => {
    const note = fallbackParseDoctor("Fever. So take Paracetamol at 8:00 PM for 4 days.");
    expect(note.symptoms).toEqual(["Fever"]);
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      timing: "8:00 PM",
      duration: "4 days",
    });
  });

  it("Doctor assigns standalone clock time and frequency to the next medicine instead of symptoms", () => {
    const note = fallbackParseDoctor(
      "Fever. 5:00 PM. Twice a day. Take a rest. Paracetamol 400 for 4 days.",
    );
    expect(note.symptoms).toEqual(["Fever"]);
    expect(note.advice).toContain("Take a rest");
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      dose: "400",
      frequency: "Twice a day",
      timing: "5:00 PM",
      duration: "4 days",
    });
  });

  it("Doctor keeps symptoms and attaches fragmented dose, frequency, timing, and duration to the named medicine", () => {
    const note = fallbackParseDoctor(
      "Fever for three days. Mild cough. Paracetamol 500. Twice a day. After food. For five days. Come back if fever continues.",
    );
    expect(note.symptoms.map((item) => item.toLowerCase())).toEqual(
      expect.arrayContaining(["fever for 3 days", "mild cough"]),
    );
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      dose: "500",
      frequency: "Twice a day",
      timing: "After food",
      duration: "5 days",
    });
    expect(note.followUp.toLowerCase()).toContain("come back");
  });

  it("Doctor separates two explicitly named medicines and keeps each nearby detail with the right name", () => {
    const note = fallbackParseDoctor(
      "Paracetamol 500 twice daily and Cetirizine 10 at night.",
    );
    expect(note.medicines).toHaveLength(2);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      dose: "500",
      frequency: "twice daily",
    });
    expect(note.medicines[1]).toMatchObject({
      spokenName: "Cetirizine",
      dose: "10",
      timing: "at night",
    });
  });

  it("Doctor attaches a dose spoken before the medicine name", () => {
    const note = fallbackParseDoctor("Take 500 mg Paracetamol twice a day.");
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]).toMatchObject({
      spokenName: "Paracetamol",
      dose: "500 mg",
      frequency: "twice a day",
    });
    expect(note.symptoms).toHaveLength(0);
  });

  it("Doctor flags an unclear spoken medicine name instead of silently choosing one", () => {
    const note = fallbackParseDoctor("Metro 400, three times a day after food.");
    expect(note.medicines).toHaveLength(1);
    expect(note.medicines[0]?.spokenName).toBe("Metro");
    expect(note.medicines[0]?.needsConfirmation).toBe(true);
    expect(note.medicines[0]?.candidates).toEqual(
      expect.arrayContaining(["Metformin", "Metronidazole"]),
    );
    expect(note.medicines[0]).toMatchObject({
      dose: "400",
      frequency: "3 times a day",
      timing: "after food",
    });
  });

  it("Doctor does not mistake an advice phrase for an unlisted medicine", () => {
    const note = fallbackParseDoctor("Drink water two times a day. Rest well.");
    expect(note.medicines).toHaveLength(0);
    expect(note.advice).toEqual(
      expect.arrayContaining(["Drink water 2 times a day", "Rest well"]),
    );
  });

  it("Doctor keeps allergy and avoid statements separate from current medicine entries", () => {
    const note = fallbackParseDoctor("Allergic to Ibuprofen. Avoid Paracetamol.");
    expect(note.medicines).toHaveLength(0);
    expect(note.symptoms).toEqual(expect.arrayContaining(["Allergic to Ibuprofen"]));
    expect(note.advice).toEqual(expect.arrayContaining(["Avoid Paracetamol"]));
  });

  it("Doctor does not create a medicine entry when no medicine was mentioned", () => {
    const note = fallbackParseDoctor("Fever for three days. Mild cough. Feeling tired.");
    expect(note.medicines).toHaveLength(0);
    expect(note.symptoms).toHaveLength(3);
  });

  it("Doctor removes spoken instruction fragments from symptoms and recognizes advice", () => {
    const note = fallbackParseDoctor(
      "Cold so take Paracetamol for five days. Then for hydration take ORS for five days. Drink plenty of water and rest well.",
    );
    expect(note.symptoms.map((item) => item.toLowerCase())).toEqual(["cold"]);
    expect(note.symptoms.join(" ").toLowerCase()).not.toContain("so take");
    expect(note.symptoms.join(" ").toLowerCase()).not.toContain("for hydration");
    expect(note.advice.map((item) => item.toLowerCase())).toEqual(
      expect.arrayContaining(["drink plenty of water and rest well"]),
    );
    expect(note.medicines.map((medicine) => medicine.spokenName)).toEqual(
      expect.arrayContaining(["Paracetamol", "ORS"]),
    );
  });

  it("3b. Similar/unclear medicine name flags confirmation between Metformin and Metronidazole", () => {
    const match = matchMedicineName("Metro");
    expect(match.needsConfirmation).toBe(true);
    expect(match.candidates).toContain("Metronidazole");
    expect(match.candidates).toContain("Metformin");
  });

  it("4. Hinglish sentence works the same as English", () => {
    const split = fallbackParseSplit(
      "Rahul ne cab ke 800 diye, Priya ne snacks ke 400 diye, Rohit ne tickets ke 300 diye.",
    );
    const calc = calculateSplit(split);
    expect(calc.people).toEqual(["Rahul", "Priya", "Rohit"]);
    expect(calc.groupTotal).toBe(1500);
    expect(calc.equalShare).toBe(500);
  });

  it("Notes mode turns listed items into checkable to-dos and keeps person names attached to tasks", () => {
    const notes = fallbackParseNotes(
      "I need milk, eggs, bread. Rahul's bringing chips.",
    );
    expect(notes.todos.map((t) => t.text.toLowerCase())).toEqual(
      expect.arrayContaining(["milk", "eggs", "bread"]),
    );
    const rahulTask = notes.todos.find((t) => t.assignee === "Rahul");
    expect(rahulTask?.text.toLowerCase()).toContain("chips");
  });

  it("Split understands filler words before the payer and ignores 'only' as a task word", () => {
    const split = fallbackParseSplit("Even though Amira only paid 700 for the cab");
    expect(split.expenses).toHaveLength(1);
    expect(split.expenses[0]).toMatchObject({
      person: "Amira",
      item: "cab",
      amount: 700,
    });
  });

  it("Split separates transactions after 'even though' and preserves thousands amounts", () => {
    const split = fallbackParseSplit(
      "Rahul paid 700 even though Amira only paid 7,000 for the cab",
    );
    expect(split.expenses).toHaveLength(2);
    expect(split.expenses[0]).toMatchObject({ person: "Rahul", item: "Expense", amount: 700 });
    expect(split.expenses[1]).toMatchObject({ person: "Amira", item: "cab", amount: 7000 });
  });

  it("Split separates payer changes introduced by 'then' without requiring a pause", () => {
    const split = fallbackParseSplit(
      "Rahul paid 700 for the cab then Amira spent 300 on snacks",
    );
    expect(split.expenses).toHaveLength(2);
    expect(split.expenses[0]).toMatchObject({ person: "Rahul", item: "cab", amount: 700 });
    expect(split.expenses[1]).toMatchObject({ person: "Amira", item: "snacks", amount: 300 });
  });

  it("Split understands spent-on and bought-for phrasing without splitting item names", () => {
    const split = fallbackParseSplit("Mira spent 450 on tickets, Dev bought the snacks for ₹250");
    expect(split.expenses).toHaveLength(2);
    expect(split.expenses[0]).toMatchObject({ person: "Mira", item: "tickets", amount: 450 });
    expect(split.expenses[1]).toMatchObject({ person: "Dev", item: "snacks", amount: 250 });
  });

  it("Split understands amount-first payer phrasing, including a pause after 'for'", () => {
    for (const phrase of ["300 Rohit paid for cab", "300 Rohit paid for, cab"]) {
      const split = fallbackParseSplit(phrase);
      expect(split.expenses).toHaveLength(1);
      expect(split.expenses[0]).toMatchObject({ person: "Rohit", item: "cab", amount: 300 });
    }
  });

  it("Split recovers payment details when speech recognition inserts mid-sentence full stops", () => {
    const split = fallbackParseSplit(
      "Rahul bought for 300 whereas. DIA gives 800 and AD. Paid for. 7000 for the cab.",
    );
    expect(split.expenses).toHaveLength(3);
    expect(split.expenses[0]).toMatchObject({ person: "Rahul", item: "Expense", amount: 300 });
    expect(split.expenses[1]).toMatchObject({ person: "DIA", item: "Expense", amount: 800 });
    expect(split.expenses[2]).toMatchObject({ person: "AD", item: "cab", amount: 7000 });
  });

  it("Split ignores leading filler words when identifying the payer", () => {
    const split = fallbackParseSplit("Um, Rahul paid 500 for lunch");
    expect(split.expenses).toHaveLength(1);
    expect(split.expenses[0]).toMatchObject({ person: "Rahul", item: "lunch", amount: 500 });
  });

  it("Notes turns conversational intent into a concise task and keeps timing", () => {
    const notes = fallbackParseNotes("Um, I have to go to the park tomorrow.");
    expect(notes.todos).toHaveLength(1);
    expect(notes.todos[0]?.text).toBe("Go to the park — Tomorrow");
    expect(notes.body).toBe("");
  });

  it("Notes separates multiple scheduled activities spoken in one sentence", () => {
    const notes = fallbackParseNotes(
      "Go to today at 3:00 PM for swimming and then tomorrow maybe 5:00 o'clock movie",
    );
    expect(notes.todos).toHaveLength(2);
    expect(notes.todos[0]?.text).toBe("Swimming — Today, 3:00 PM");
    expect(notes.todos[1]?.text).toBe("Movie — Tomorrow, 5:00, tentative");
  });

  it("Notes organizes several activities from one natural spoken thought", () => {
    const notes = fallbackParseNotes(
      "I have a session at 7:00 o'clock then go swimming and at 9:00 dinner",
    );
    expect(notes.todos.map((todo) => todo.text)).toEqual([
      "Session — 7:00",
      "Go swimming",
      "Dinner — 9:00",
    ]);
    expect(notes.body).toBe("");
  });

  it("Notes inherits a date for the next activity when the date is stated once", () => {
    const notes = fallbackParseNotes("Tomorrow at five I have a movie and at seven dinner");
    expect(notes.todos.map((todo) => todo.text)).toEqual([
      "Movie — Tomorrow, 5:00",
      "Dinner — Tomorrow, 7:00",
    ]);
  });

  it("Notes applies a spoken correction to the previous activity instead of creating a new task", () => {
    const notes = fallbackParseNotes("Swimming at seven. Actually, make that eight.");
    expect(notes.todos).toHaveLength(1);
    expect(notes.todos[0]?.text).toBe("Swimming — 8:00");
  });

  it("Notes recognizes reminder phrasing without inventing a time", () => {
    const notes = fallbackParseNotes("Remind me to call Priya.");
    expect(notes.todos).toHaveLength(1);
    expect(notes.todos[0]?.text).toBe("Call Priya");
  });

  it("Background voice shortcut formats and matches custom key combinations", () => {
    expect(formatShortcut(DEFAULT_SHORTCUT)).toBe("Alt + V");
    const custom = { ctrl: true, alt: false, shift: true, meta: false, key: "r" };
    expect(formatShortcut(custom)).toBe("Ctrl + Shift + R");
    const matchingEvent = new KeyboardEvent("keydown", { key: "R", ctrlKey: true, shiftKey: true });
    const wrongEvent = new KeyboardEvent("keydown", { key: "r", altKey: true });
    expect(matchesShortcut(matchingEvent, custom)).toBe(true);
    expect(matchesShortcut(wrongEvent, custom)).toBe(false);
  });
});