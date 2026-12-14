import { CLINIC_TIME_ZONE } from "./config";

/**
 * Utilitários de data no fuso da clínica (America/Sao_Paulo), sem biblioteca.
 *
 * Convenções:
 * - Um "dia" é representado pela chave local `YYYY-MM-DD` (ex.: "2026-12-14"),
 *   sempre no fuso da clínica — nunca no fuso do aparelho.
 * - A semana começa na SEGUNDA-feira.
 * - Intervalos de consulta são instantes UTC que cobrem o dia local inteiro:
 *   [meia-noite local, meia-noite local do dia seguinte). O offset do fuso é
 *   derivado via `Intl` para cada data (não é um "-3" fixo no código), então
 *   uma eventual volta do horário de verão não quebra as consultas.
 */

export type DayKey = string; // "YYYY-MM-DD" no fuso da clínica

const WEEKDAY_SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"] as const;
const WEEKDAY_LONG = [
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
  "domingo",
] as const;
const MONTH_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CLINIC_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

interface LocalParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function localParts(instant: Date): LocalParts {
  const parts: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    // hourCycle h23 pode devolver 24 à meia-noite em alguns motores.
    hour: parts.hour % 24,
    minute: parts.minute,
    second: parts.second,
  };
}

/**
 * Offset do fuso da clínica (em ms) no instante dado, derivado via Intl:
 * lê o relógio de parede local e compara com o mesmo instante em UTC.
 * Ex.: São Paulo em UTC-3 → -3h em ms.
 */
function timeZoneOffsetMs(instant: Date): number {
  const p = localParts(instant);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  // Trunca os ms do instante para comparar na mesma precisão (segundos).
  const instantTrunc = Math.floor(instant.getTime() / 1000) * 1000;
  return wallAsUtc - instantTrunc;
}

/** Instante UTC correspondente a uma data/hora de parede no fuso da clínica. */
export function instantForLocal(
  day: DayKey,
  hour = 0,
  minute = 0,
): Date {
  const { year, month, day: dayOfMonth } = parseDayKey(day);
  const wallAsUtc = Date.UTC(year, month - 1, dayOfMonth, hour, minute);
  // Primeira aproximação com o offset daquele horário; a segunda passada
  // corrige viradas de horário de verão (offset muda entre as estimativas).
  let instant = wallAsUtc - timeZoneOffsetMs(new Date(wallAsUtc));
  instant = wallAsUtc - timeZoneOffsetMs(new Date(instant));
  return new Date(instant);
}

export function parseDayKey(day: DayKey): {
  year: number;
  month: number;
  day: number;
} {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  return { year, month, day: dayOfMonth };
}

function toDayKey(year: number, month: number, day: number): DayKey {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

/** Chave do dia local (fuso da clínica) que contém o instante. */
export function dayKeyOf(instant: Date): DayKey {
  const p = localParts(instant);
  return toDayKey(p.year, p.month, p.day);
}

/** "Hoje" no fuso da clínica. */
export function todayKey(now: Date = new Date()): DayKey {
  return dayKeyOf(now);
}

export function addDays(day: DayKey, amount: number): DayKey {
  const { year, month, day: dayOfMonth } = parseDayKey(day);
  // Aritmética em UTC sobre a data de calendário: sem fuso envolvido.
  const shifted = new Date(Date.UTC(year, month - 1, dayOfMonth + amount));
  return toDayKey(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

/** 0 = segunda … 6 = domingo. */
export function weekdayIndex(day: DayKey): number {
  const { year, month, day: dayOfMonth } = parseDayKey(day);
  const utcWeekday = new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay();
  return (utcWeekday + 6) % 7; // domingo(0) vira 6; segunda(1) vira 0
}

/** Segunda-feira da semana que contém o dia. */
export function startOfWeek(day: DayKey): DayKey {
  return addDays(day, -weekdayIndex(day));
}

/** Os 7 dias da semana (segunda a domingo) que contém o dia. */
export function weekDays(day: DayKey): DayKey[] {
  const monday = startOfWeek(day);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * Intervalo UTC [início, fim) que cobre de `startDay` (inclusive) até
 * `endDayExclusive` (exclusive), em dias locais da clínica.
 */
export function dayRangeUtc(
  startDay: DayKey,
  endDayExclusive: DayKey,
): { start: Date; end: Date } {
  return {
    start: instantForLocal(startDay),
    end: instantForLocal(endDayExclusive),
  };
}

/** Minutos desde a meia-noite local (0–1439) do instante, no fuso da clínica. */
export function minutesOfDay(instant: Date): number {
  const p = localParts(instant);
  return p.hour * 60 + p.minute;
}

export function formatDayMonth(day: DayKey): string {
  const { month, day: dayOfMonth } = parseDayKey(day);
  return `${String(dayOfMonth).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
}

export function formatWeekdayShort(day: DayKey): string {
  return WEEKDAY_SHORT[weekdayIndex(day)];
}

export function formatWeekdayLong(day: DayKey): string {
  return WEEKDAY_LONG[weekdayIndex(day)];
}

/** Ex.: "segunda-feira, 14 de dezembro". */
export function formatDayLong(day: DayKey): string {
  const { month, day: dayOfMonth } = parseDayKey(day);
  return `${formatWeekdayLong(day)}, ${dayOfMonth} de ${MONTH_LONG[month - 1]}`;
}

/** Ex.: "14/12/2026". */
export function formatDayFull(day: DayKey): string {
  const { year } = parseDayKey(day);
  return `${formatDayMonth(day)}/${year}`;
}

/** HH:MM no fuso da clínica, a partir de um instante ISO/Date. */
export function formatTime(instant: string | Date): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  const p = localParts(date);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** "08:00–08:50" no fuso da clínica. */
export function formatTimeRange(startsAt: string, endsAt: string): string {
  return `${formatTime(startsAt)}–${formatTime(endsAt)}`;
}

/** Duração legível: "50 min", "1h", "1h30". */
export function formatDuration(startsAt: string, endsAt: string): string {
  const minutes = Math.round(
    (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000,
  );
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`;
}
