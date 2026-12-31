"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChoiceSelect } from "@/components/ui/card-select";
import {
  newArticleSubject,
  type ArticleSubject,
} from "@/lib/publications/articleMvp";

export function ArticleStructuredBlockSubjectEditor({
  value,
  availableSubjects,
  onChange,
}: {
  value: ArticleSubject;
  availableSubjects: ArticleSubject[];
  onChange: (subject: ArticleSubject) => void;
}) {
  const options = [
    value,
    ...availableSubjects.filter((subject) => subject.id !== value.id),
  ];

  return (
    <div className="space-y-3">
      {options.length > 1 ? (
        <div className="space-y-1">
          <Label>Объект статьи</Label>
          <ChoiceSelect
            title="Объект статьи"
            value={value.id}
            onChange={(id) => {
              const selected = options.find((subject) => subject.id === id);
              onChange(selected ?? newArticleSubject());
            }}
            options={[
              ...options.map((subject) => ({ value: subject.id, label: subject.title.trim() || "Без названия" })),
              { value: "new", label: "Новый объект" },
            ]}
          />
        </div>
      ) : null}

      <div className="space-y-1">
        <Label>О ком этот блок</Label>
        <Input
          value={value.title}
          onChange={(event) => onChange({ ...value, title: event.target.value })}
          placeholder="Например, Studio Kids"
          maxLength={200}
        />
        <p className="text-xs text-muted-foreground">Название нужно только для аналитики, читатель его не видит.</p>
      </div>
    </div>
  );
}
