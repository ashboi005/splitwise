import { type Group, toRupeeInput } from "@splitwise/core";

import { CATEGORY_INFO } from "@/components/bits";

import { newestFirst } from "./format";

function cell(value: string): string {
  // A leading =, +, - or @ would run as a formula when the file is opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) && Number.isNaN(Number(value)) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One row per entry, one column per person with what it did to their balance. */
export function groupCsv(group: Group): string {
  const rows = [
    ["Date", "Description", "Category", "Amount", ...group.members.map((member) => member.name)],
    ...group.expenses
      .filter((expense) => !expense.deletedAt)
      .sort((a, b) => newestFirst(b, a))
      .map((expense) => [
        expense.date,
        expense.description,
        expense.kind === "payment" ? "Payment" : CATEGORY_INFO[expense.category].label,
        toRupeeInput(expense.amount),
        ...group.members.map((member) => {
          const effect = (expense.paid[member.id] ?? 0) - (expense.owed[member.id] ?? 0);
          return (effect < 0 ? "-" : "") + toRupeeInput(Math.abs(effect));
        }),
      ]),
  ];
  return rows.map((row) => row.map(cell).join(",")).join("\r\n");
}

export function downloadCsv(name: string, csv: string) {
  // The byte order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
