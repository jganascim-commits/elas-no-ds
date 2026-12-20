"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateTimePtBr } from "./formatters";

export interface PdfReportOptions {
  schoolName: string;
  title: string;
  subtitle?: string;
  generatedBy: string;
  summaryItems?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: string[][];
  filename: string;
  footnote?: string;
}

export function exportInstitutionalPdf(options: PdfReportOptions): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedAt = formatDateTimePtBr(new Date());

  // Faixa superior institucional
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, pageWidth, 18, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(options.schoolName.toUpperCase(), 14, 11.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("Registro de Classe Online (RCO)", pageWidth - 14, 11.5, { align: "right" });

  // Título do relatório
  let cursorY = 28;
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(options.title, 14, cursorY);
  cursorY += 6;

  if (options.subtitle) {
    doc.setTextColor(71, 85, 105);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(options.subtitle, 14, cursorY);
    cursorY += 6;
  }

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8.5);
  doc.text(`Emitido em: ${generatedAt}  |  Responsável pela emissão: ${options.generatedBy}`, 14, cursorY);
  cursorY += 5;

  doc.setDrawColor(226, 232, 240);
  doc.line(14, cursorY, pageWidth - 14, cursorY);
  cursorY += 6;

  if (options.summaryItems && options.summaryItems.length > 0) {
    const colWidth = (pageWidth - 28) / Math.min(options.summaryItems.length, 4);
    options.summaryItems.slice(0, 4).forEach((item, index) => {
      const x = 14 + index * colWidth;
      doc.setFillColor(247, 248, 250);
      doc.roundedRect(x, cursorY, colWidth - 3, 14, 1.5, 1.5, "F");
      doc.setTextColor(100, 116, 139);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text(item.label, x + 3, cursorY + 5);
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(item.value, x + 3, cursorY + 11);
    });
    cursorY += 20;
  }

  autoTable(doc, {
    startY: cursorY,
    head: [options.columns],
    body: options.rows.length > 0 ? options.rows : [["Nenhum registro encontrado para os filtros selecionados.", ...Array(Math.max(0, options.columns.length - 1)).fill("")]],
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
    },
    alternateRowStyles: {
      fillColor: [250, 251, 252],
    },
    margin: { left: 14, right: 14, bottom: 20 },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      if (options.footnote) {
        doc.text(options.footnote, 14, pageHeight - 9);
      }
      doc.text(
        `Página ${doc.getCurrentPageInfo().pageNumber} de ${pageCount}`,
        pageWidth - 14,
        pageHeight - 9,
        { align: "right" }
      );
    },
  });

  doc.save(options.filename);
}
