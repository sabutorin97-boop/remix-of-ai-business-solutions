import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import pdfMake from "pdfmake/build/pdfmake";
import fonts from "pdfmake/build/vfs_fonts";

function workbookParagraphs(book, notes) {
  return [
    { text: book.title, level: "title" },
    ...book.sections.flatMap(section => [
      { text: section.title, level: "section" },
      ...section.prompts.flatMap((prompt, index) => {
        const value = notes[section.id + ":" + index];
        return [
          { text: prompt, level: "prompt" },
          { text: typeof value === "string" && value.trim() ? value : "____________________", level: "answer" },
        ];
      }),
      ...(section.track ? [{
        text: notes[section.id + ":done"] === true ? "День отмечен" : "День ещё не отмечен",
        level: "answer",
      }] : []),
    ]),
  ];
}

export function exportWorkbook(book, notes, format) {
  const paragraphs = workbookParagraphs(book, notes);
  if (format === "docx") {
    const children = paragraphs.flatMap(({ text, level }) =>
      text.split(/\r?\n/).map(line => new Paragraph({
        text: line,
        heading: level === "title" ? HeadingLevel.TITLE
          : level === "section" ? HeadingLevel.HEADING_1
          : level === "prompt" ? HeadingLevel.HEADING_2 : undefined,
        spacing: { after: 120 },
      })),
    );
    return Packer.toBlob(new Document({ sections: [{ children }] }));
  }

  pdfMake.addVirtualFileSystem(fonts);
  const pdf = pdfMake.createPdf({
    pageSize: "A4",
    pageMargins: [44, 44, 44, 44],
    content: paragraphs.map(({ text, level }) => ({ text, style: level, headlineLevel: level === "section" ? 1 : undefined })),
    defaultStyle: { fontSize: 11 },
    styles: {
      title: { bold: true, fontSize: 26, margin: [0, 0, 0, 16] },
      section: { bold: true, fontSize: 17, margin: [0, 12, 0, 6] },
      prompt: { bold: true, margin: [0, 5, 0, 3] },
      answer: { margin: [0, 0, 0, 8] },
    },
  });
  return new Promise(resolve => pdf.getBlob(resolve));
}
