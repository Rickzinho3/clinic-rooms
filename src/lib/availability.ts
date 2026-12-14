import type { BlockDetailed, BookingDetailed } from "./agenda-data";
import {
  dayKeyOf,
  formatTime,
  instantForLocal,
  type DayKey,
} from "./dates";

/**
 * Disponibilidade calculada a partir de reservas + bloqueios já carregados.
 *
 * Janela de EXIBIÇÃO 06:00–22:00: serve só para desenhar as janelas livres
 * do dia sem mostrar a madrugada inteira. O horário é livre (sem expediente):
 * reservas fora da janela existem e aparecem normalmente nas listas.
 */
export const DISPLAY_START_HOUR = 6;
export const DISPLAY_END_HOUR = 22;

export interface FreeWindow {
  startsAt: Date;
  endsAt: Date;
}

interface BusyInterval {
  startsAt: number;
  endsAt: number;
}

function busyIntervals(
  roomId: string,
  bookings: BookingDetailed[],
  blocks: BlockDetailed[],
): BusyInterval[] {
  const intervals: BusyInterval[] = [
    ...bookings
      .filter((b) => b.room_id === roomId)
      .map((b) => ({
        startsAt: new Date(b.starts_at).getTime(),
        endsAt: new Date(b.ends_at).getTime(),
      })),
    ...blocks
      .filter((b) => b.room_id === roomId)
      .map((b) => ({
        startsAt: new Date(b.starts_at).getTime(),
        endsAt: new Date(b.ends_at).getTime(),
      })),
  ];
  intervals.sort((a, b) => a.startsAt - b.startsAt);
  // Funde intervalos sobrepostos/encostados.
  const merged: BusyInterval[] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.startsAt <= last.endsAt) {
      last.endsAt = Math.max(last.endsAt, interval.endsAt);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/**
 * Janelas livres da sala no dia, dentro da janela de exibição
 * (06:00–22:00), descontando reservas confirmadas e bloqueios.
 * Considera TODAS as reservas da sala, mesmo com filtros ativos na tela.
 */
export function freeWindowsForDay(
  roomId: string,
  day: DayKey,
  bookings: BookingDetailed[],
  blocks: BlockDetailed[],
): FreeWindow[] {
  const windowStart = instantForLocal(day, DISPLAY_START_HOUR).getTime();
  const windowEnd = instantForLocal(day, DISPLAY_END_HOUR).getTime();
  const windows: FreeWindow[] = [];
  let cursor = windowStart;
  for (const busy of busyIntervals(roomId, bookings, blocks)) {
    if (busy.endsAt <= windowStart || busy.startsAt >= windowEnd) continue;
    const busyStart = Math.max(busy.startsAt, windowStart);
    if (busyStart > cursor) {
      windows.push({ startsAt: new Date(cursor), endsAt: new Date(busyStart) });
    }
    cursor = Math.max(cursor, Math.min(busy.endsAt, windowEnd));
  }
  if (cursor < windowEnd) {
    windows.push({ startsAt: new Date(cursor), endsAt: new Date(windowEnd) });
  }
  return windows;
}

/** Reservas que tocam o dia local (começam, terminam ou cruzam o dia). */
export function bookingsOnDay(
  bookings: BookingDetailed[],
  day: DayKey,
): BookingDetailed[] {
  const start = instantForLocal(day).getTime();
  const end = instantForLocal(day, 24).getTime();
  return bookings.filter(
    (b) =>
      new Date(b.starts_at).getTime() < end &&
      new Date(b.ends_at).getTime() > start,
  );
}

export function blocksOnDay(
  blocks: BlockDetailed[],
  day: DayKey,
): BlockDetailed[] {
  const start = instantForLocal(day).getTime();
  const end = instantForLocal(day, 24).getTime();
  return blocks.filter(
    (b) =>
      new Date(b.starts_at).getTime() < end &&
      new Date(b.ends_at).getTime() > start,
  );
}

export type RoomNowStatus =
  | { kind: "livre"; label: string }
  | { kind: "ocupada"; label: string; booking: BookingDetailed }
  | { kind: "bloqueada"; label: string; block: BlockDetailed };

/** Situação da sala neste instante, a partir dos dados carregados. */
export function roomStatusNow(
  roomId: string,
  bookings: BookingDetailed[],
  blocks: BlockDetailed[],
  now: Date = new Date(),
): RoomNowStatus {
  const nowMs = now.getTime();
  const currentBlock = blocks.find(
    (b) =>
      b.room_id === roomId &&
      new Date(b.starts_at).getTime() <= nowMs &&
      new Date(b.ends_at).getTime() > nowMs,
  );
  if (currentBlock) {
    return {
      kind: "bloqueada",
      label: `Bloqueada até ${formatTime(currentBlock.ends_at)}`,
      block: currentBlock,
    };
  }
  const currentBooking = bookings.find(
    (b) =>
      b.room_id === roomId &&
      new Date(b.starts_at).getTime() <= nowMs &&
      new Date(b.ends_at).getTime() > nowMs,
  );
  if (currentBooking) {
    return {
      kind: "ocupada",
      label: `Ocupada até ${formatTime(currentBooking.ends_at)}`,
      booking: currentBooking,
    };
  }
  const today = dayKeyOf(now);
  const nextToday = bookings
    .filter(
      (b) =>
        b.room_id === roomId &&
        new Date(b.starts_at).getTime() > nowMs &&
        dayKeyOf(new Date(b.starts_at)) === today,
    )
    .sort(
      (a, b) =>
        new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
    )[0];
  return {
    kind: "livre",
    label: nextToday
      ? `Livre agora · próxima reserva às ${formatTime(nextToday.starts_at)}`
      : "Livre agora · sem reservas restantes hoje",
  };
}

export interface LocalConflict {
  kind: "reserva" | "bloqueio";
  startsAt: string;
  endsAt: string;
  /** Nome da profissional (reserva) ou motivo (bloqueio), se houver. */
  label: string;
}

/**
 * Conflito local (antes de confirmar): reservas confirmadas e bloqueios da
 * sala que sobrepõem [startsAt, endsAt). Intervalo semiaberto, igual ao
 * banco: encostar (terminar 10:00, começar 10:00) não é conflito.
 * `ignoreBookingId` exclui a própria reserva ao editar. A palavra final é
 * sempre do servidor — isto é só o aviso imediato na tela.
 */
export function findLocalConflicts(
  roomId: string,
  startsAt: Date,
  endsAt: Date,
  bookings: BookingDetailed[],
  blocks: BlockDetailed[],
  ignoreBookingId?: string,
): LocalConflict[] {
  const start = startsAt.getTime();
  const end = endsAt.getTime();
  const overlaps = (s: string, e: string) =>
    new Date(s).getTime() < end && new Date(e).getTime() > start;
  return [
    ...bookings
      .filter(
        (b) =>
          b.room_id === roomId &&
          b.id !== ignoreBookingId &&
          overlaps(b.starts_at, b.ends_at),
      )
      .map(
        (b): LocalConflict => ({
          kind: "reserva",
          startsAt: b.starts_at,
          endsAt: b.ends_at,
          label: b.professionalName,
        }),
      ),
    ...blocks
      .filter((b) => b.room_id === roomId && overlaps(b.starts_at, b.ends_at))
      .map(
        (b): LocalConflict => ({
          kind: "bloqueio",
          startsAt: b.starts_at,
          endsAt: b.ends_at,
          label: b.reason ?? "Bloqueio da sala",
        }),
      ),
  ].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
