import { Plus, Trash2, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { NotesData } from "@/lib/scratchvoice-types";

interface NotesResultProps {
  data: NotesData;
  isEditing: boolean;
  onChange: (next: NotesData) => void;
}

export function NotesResult({ data, isEditing, onChange }: NotesResultProps) {
  const toggleTodo = (id: string) => {
    onChange({
      ...data,
      todos: data.todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    });
  };

  const updateTodo = (id: string, patch: { text?: string; assignee?: string }) => {
    onChange({
      ...data,
      todos: data.todos.map((t) => {
        if (t.id !== id) return t;
        const nextAssignee = patch.assignee !== undefined ? patch.assignee.trim() : t.assignee;
        return {
          id: t.id,
          text: patch.text !== undefined ? patch.text : t.text,
          done: t.done,
          ...(nextAssignee ? { assignee: nextAssignee } : {}),
        };
      }),
    });
  };

  const removeTodo = (id: string) => {
    onChange({ ...data, todos: data.todos.filter((t) => t.id !== id) });
  };

  const addTodo = () => {
    onChange({
      ...data,
      todos: [...data.todos, { id: `todo-${Date.now()}`, text: "", done: false }],
    });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        {isEditing ? (
          <Input
            value={data.title}
            onChange={(e) => onChange({ ...data, title: e.target.value })}
            aria-label="Note title"
            className="font-semibold"
          />
        ) : (
          <CardTitle className="text-lg">{data.title || "Voice Note"}</CardTitle>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {(data.body || isEditing) && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Note</h3>
            {isEditing ? (
              <Textarea
                value={data.body}
                onChange={(e) => onChange({ ...data, body: e.target.value })}
                rows={3}
                className="mt-1.5"
                placeholder="General note text..."
              />
            ) : (
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">{data.body}</p>
            )}
          </div>
        )}

        {(data.todos.length > 0 || isEditing) && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">To-Do List</h3>
            <ul className="mt-2 space-y-2">
              {data.todos.map((item) => (
                <li key={item.id} className="flex items-center gap-3 rounded-xl border bg-muted/30 px-3.5 py-2.5">
                  <Checkbox
                    checked={item.done}
                    onCheckedChange={() => toggleTodo(item.id)}
                    aria-label={`Mark ${item.text} done`}
                  />
                  {isEditing ? (
                    <div className="flex flex-1 flex-wrap gap-2">
                      <Input
                        value={item.text}
                        onChange={(e) => updateTodo(item.id, { text: e.target.value })}
                        placeholder="Task item"
                        className="h-8 flex-1 min-w-36"
                      />
                      <Input
                        value={item.assignee ?? ""}
                        onChange={(e) => updateTodo(item.id, { assignee: e.target.value })}
                        placeholder="Person (optional)"
                        className="h-8 w-32"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeTodo(item.id)}
                        aria-label="Remove task"
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                      <span className={item.done ? "text-sm line-through text-muted-foreground" : "text-sm"}>
                        {item.text}
                      </span>
                      {item.assignee && (
                        <Badge variant="secondary" className="gap-1 font-medium">
                          <User className="size-3" />
                          {item.assignee}
                        </Badge>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {isEditing && (
              <Button type="button" variant="outline" size="sm" onClick={addTodo} className="mt-2 gap-1.5">
                <Plus className="size-4" />
                Add to-do item
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}