/* Las filas de la cuadrícula. Sin grupos son `columns` archivos por fila;
 * con grupos, cada uno lleva su rótulo y empieza fila. */

export interface Section { title: string; start: number; count: number }

export type Row =
  | { kind: "title"; section: Section }
  | { kind: "cells"; start: number; end: number };

/** Los tramos seguidos con el mismo rótulo. */
export function sectionsOf<T>(items: T[], titleOf: (item: T) => string): Section[] {
  const sections: Section[] = [];
  items.forEach((item, index) => {
    const title = titleOf(item);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.count += 1;
    else sections.push({ title, start: index, count: 1 });
  });
  return sections;
}

export function rowsOf(count: number, columns: number, sections: Section[] | null): Row[] {
  const rows: Row[] = [];
  const cells = (from: number, to: number) => {
    for (let start = from; start < to; start += columns) rows.push({ kind: "cells", start, end: Math.min(start + columns, to) });
  };
  if (sections === null) cells(0, count);
  else for (const section of sections) {
    rows.push({ kind: "title", section });
    cells(section.start, section.start + section.count);
  }
  return rows;
}

/** En qué fila está un archivo. */
export const rowAt = (rows: Row[], index: number): number =>
  rows.findIndex((row) => row.kind === "cells" && index >= row.start && index < row.end);

/** El de encima o el de debajo, aunque la fila de al lado sea más corta. */
export function verticalFrom(rows: Row[], index: number, delta: 1 | -1): number {
  const at = rowAt(rows, index);
  const here = rows[at];
  if (here?.kind !== "cells") return index;
  for (let next = at + delta; next >= 0 && next < rows.length; next += delta) {
    const row = rows[next];
    if (row.kind === "cells") return Math.min(row.start + index - here.start, row.end - 1);
  }
  return index;
}
