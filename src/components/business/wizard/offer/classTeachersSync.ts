/** Общая база педагогов: новых создаём, изменённых обновляем. Предложение хранит свою копию. */
import { teacherFields, type ClassTeacherForm } from "./classOfferForm";

const JSON_HEADERS = { "Content-Type": "application/json" };

/**
 * Возвращает педагогов с ID из общей базы. Сбой базы не мешает сохранить предложение:
 * педагог останется в нём, а в базу попадёт при следующем сохранении.
 */
export async function syncClassTeachers(teachers: ClassTeacherForm[], saved: ClassTeacherForm[]): Promise<ClassTeacherForm[]> {
  return Promise.all(teachers.map(async (teacher) => {
    const fields = teacherFields(teacher);
    if (!fields.name) return teacher;
    const before = saved.find((item) => item.id === teacher.id && item.teacherId === teacher.teacherId);
    const body = JSON.stringify(fields);
    if (teacher.teacherId && before && JSON.stringify(teacherFields(before)) === body) return teacher;
    try {
      if (teacher.teacherId) {
        await fetch(`/api/business/teachers/${teacher.teacherId}`, { method: "PUT", headers: JSON_HEADERS, body });
        return teacher;
      }
      const response = await fetch("/api/business/teachers", { method: "POST", headers: JSON_HEADERS, body });
      if (!response.ok) return teacher;
      const payload = (await response.json()) as { teacher?: { id?: string } };
      return payload.teacher?.id ? { ...teacher, teacherId: payload.teacher.id } : teacher;
    } catch {
      return teacher;
    }
  }));
}
