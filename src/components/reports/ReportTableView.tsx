import { alignRight, formatCell, type Column, type ReportTable } from "@/lib/domain/reports";
import { cn } from "@/lib/utils";

const ROW_TONE: Record<string, string> = {
  danger: "bg-red-50 print:bg-transparent",
  warning: "bg-amber-50 print:bg-transparent",
  success: "bg-green-50/60 print:bg-transparent",
};

/** Plain table that reads on a phone, prints on A4 and matches the CSV column for column. */
export function ReportTableView({ table }: { table: ReportTable }) {
  const cls = (c: Column) =>
    cn(
      "px-2 py-1.5 align-top",
      alignRight(c) ? "text-right tabular-nums" : "text-left",
      c.wide ? "hidden md:table-cell print:table-cell" : "",
      c.kind === "date" ? "whitespace-nowrap" : "",
    );
  let lastGroup: string | null | undefined;
  return (
    <div className="overflow-x-auto rounded-lg border bg-background print:overflow-visible print:rounded-none print:border-0">
      <table className="w-full border-collapse text-xs md:text-sm print:text-[10px]">
        <thead className="print:table-header-group">
          <tr className="border-b bg-muted/50 print:bg-transparent">
            {table.columns.map((c) => (
              <th key={c.key} className={cn(cls(c), "font-medium")}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.length === 0 ? (
            <tr>
              <td
                colSpan={table.columns.length}
                className="px-2 py-10 text-center text-muted-foreground"
              >
                Nothing in this period.
              </td>
            </tr>
          ) : (
            table.rows.map((r, i) => {
              const newGroup = r._group !== undefined && r._group !== lastGroup && i > 0;
              lastGroup = r._group;
              return (
                <tr
                  key={i}
                  className={cn(
                    "border-b print:break-inside-avoid",
                    newGroup ? "border-t-2 border-t-muted-foreground/20" : "",
                    r._tone ? ROW_TONE[r._tone] : "",
                  )}
                >
                  {table.columns.map((c) => (
                    <td key={c.key} className={cls(c)}>
                      {formatCell(r[c.key], c.kind)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
        {table.totals && table.rows.length > 0 ? (
          <tfoot>
            <tr className="border-t-2 font-semibold">
              {table.columns.map((c) => (
                <td key={c.key} className={cls(c)}>
                  {formatCell(table.totals?.[c.key] ?? null, c.kind)}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

export function ReportSummary({ table }: { table: ReportTable }) {
  if (!table.summary?.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 print:grid-cols-4 print:gap-2">
      {table.summary.map((s) => (
        <div key={s.label} className="rounded-lg border bg-card p-3 print:rounded-none print:p-2">
          <div className="text-xs text-muted-foreground">{s.label}</div>
          <div className="text-lg font-semibold tabular-nums print:text-sm">
            {s.kind === "money" ? "₹" : ""}
            {formatCell(s.value, s.kind) || "0"}
          </div>
        </div>
      ))}
    </div>
  );
}
