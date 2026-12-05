import React from "react";

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  wrapperClassName?: string;
}

export function Table({ wrapperClassName = "", className = "", children, ...rest }: TableProps) {
  return (
    <div className={["w-full overflow-x-auto", wrapperClassName].filter(Boolean).join(" ")}>
      <table
        className={["w-full border-collapse text-left text-[13px] tabular-nums", className]
          .filter(Boolean)
          .join(" ")}
        {...rest}
      >
        {children}
      </table>
    </div>
  );
}

export interface TableHeadProps extends React.HTMLAttributes<HTMLTableSectionElement> {
  sticky?: boolean;
}

export function TableHead({ sticky = false, className = "", children, ...rest }: TableHeadProps) {
  return (
    <thead
      className={[
        "border-b border-[var(--border-hairline)] text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]",
        sticky ? "sticky top-0 z-10 bg-[var(--bg-surface)]" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </thead>
  );
}

export function TableBody({
  className = "",
  children,
  ...rest
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={["divide-y divide-[var(--border-hairline)]", className].filter(Boolean).join(" ")}
      {...rest}
    >
      {children}
    </tbody>
  );
}

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  interactive?: boolean;
}

export function TableRow({
  interactive = false,
  className = "",
  children,
  ...rest
}: TableRowProps) {
  return (
    <tr
      className={[
        interactive
          ? "transition-colors duration-150 hover:bg-[var(--bg-elevated)]/70"
          : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </tr>
  );
}

export function TableHeaderCell({
  className = "",
  children,
  ...rest
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={["py-2.5 px-3 font-medium whitespace-nowrap", className].filter(Boolean).join(" ")} {...rest}>
      {children}
    </th>
  );
}

export function TableCell({
  className = "",
  children,
  ...rest
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={["py-3 px-3 align-middle", className].filter(Boolean).join(" ")} {...rest}>
      {children}
    </td>
  );
}

export interface TableEmptyProps {
  colSpan: number;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function TableEmpty({ colSpan, title, description, action }: TableEmptyProps) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-10 px-4 text-center">
        <div className="mx-auto max-w-sm space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">{title}</p>
          {description && <p className="text-xs text-[var(--text-muted)]">{description}</p>}
          {action && <div className="pt-2">{action}</div>}
        </div>
      </td>
    </tr>
  );
}
