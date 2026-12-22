// SPDX-License-Identifier: MIT
export type TableCell = string | number | boolean | null;
interface Appearance {
  align?: 'left' | 'right' | 'center';
}
type Key<Row> = Extract<keyof Row, string>;
type RecordColumn<Row> =
  | Key<Row>
  | (Appearance & { key: Key<Row>; header?: string; value?: never })
  | (Appearance & { header: string; value: (row: Row, index: number) => TableCell; key?: never });

/** Use headings for a matrix, or explicitly select keys and computed values for records. */
export type TableColumn<Row> = [Row] extends [readonly unknown[]]
  ? string | (Appearance & { header: string })
  : RecordColumn<Row>;

export interface TableOptions<Row> {
  /** Ordered print columns. Include only fields intended for the recipient. */
  columns: readonly TableColumn<NoInfer<Row>>[];
  title?: string;
  subtitle?: string;
  paper?: 'A4' | 'Letter';
  orientation?: 'portrait' | 'landscape';
  theme?: 'field' | 'studio' | 'ink';
  compact?: boolean;
  /** Two to eight. Defaults to five for portrait or seven for landscape. */
  columnsPerPage?: number;
  /** How many leading columns to carry into each new section. Defaults to one. */
  repeatColumns?: number;
  /** Trusted print rules appended to the selected theme. */
  css?: string;
}

export interface PreparedTable {
  html: string;
  css: string;
  defaultStyles: false;
}

/** Synchronously format printable rows. Pass the result to any Fullbleed renderPdf method. */
export function prepareTable<Row extends object>(rows: readonly Row[], options: TableOptions<Row>): PreparedTable;

export interface CsvOptions extends Omit<TableOptions<readonly string[]>, 'columns'> {
  /** Exact, unique header names in print order. Omit to print all columns. */
  columns?: readonly string[];
  /** Detect using the unquoted header by default. */
  delimiter?: 'auto' | 'comma' | 'semicolon' | 'tab';
}

/** Format UTF-8 CSV or TSV text as a printable table for renderPdf. */
export function prepareCsv(source: string, options?: CsvOptions): PreparedTable;
