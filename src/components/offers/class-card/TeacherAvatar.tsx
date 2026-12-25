import { teacherInitials } from "@/lib/offers/classDisplay";
import { cn } from "@/lib/utils";

export function TeacherAvatar({ name, photoUrl, className = "h-10 w-10" }: { name: string; photoUrl: string | null; className?: string }) {
  const base = cn("flex shrink-0 items-center justify-center rounded-full bg-[#FDF0EA] text-xs font-semibold text-foreground", className);
  // Фото из хранилища или по https: домен заранее неизвестен, поэтому обычный img.
  // eslint-disable-next-line @next/next/no-img-element
  return photoUrl ? <img src={photoUrl} alt={name} className={cn(base, "object-cover")} /> : <span aria-hidden className={base}>{teacherInitials(name) || "+"}</span>;
}

/** Наслаивающиеся кружки: фото, если есть, иначе инициалы. */
export function TeacherStack({ teachers }: { teachers: ReadonlyArray<{ id: string; name: string; photoUrl: string | null }> }) {
  if (teachers.length === 0) return null;
  const shown = teachers.slice(0, 4);
  const names = shown.map((teacher) => teacher.name.split(/\s+/)[0]).join(", ");
  return (
    <span className="mt-2 flex items-center gap-2">
      <span className="flex -space-x-1.5">
        {shown.map((teacher) => (
          <TeacherAvatar key={teacher.id} name={teacher.name} photoUrl={teacher.photoUrl} className="h-8 w-8 border-2 border-background text-[11px]" />
        ))}
      </span>
      <span className="min-w-0 truncate text-[13px] text-muted-foreground">
        {names}{teachers.length > shown.length ? ` и ещё ${teachers.length - shown.length}` : ""}
      </span>
    </span>
  );
}
