import { getVisibleQuestions } from "@earcanjos/form-core/branching";
import { formatCoordinates, googleMapsUrl } from "@earcanjos/form-geo/geo";
import { sanitizeFilename } from "@earcanjos/form-media/filename";
import { decodeImageDimensions } from "@earcanjos/form-media/images";
import type { Response, SurveyDefinition } from "@earcanjos/form-types";

const PAGE_MARGIN = 14;
const LINE_HEIGHT = 5.6;
const PHOTO_WIDTH = 78;
const PHOTO_GAP = 4;
/** A single portrait photo must not consume the whole page. */
const PHOTO_MAX_HEIGHT = 100;

/**
 * mm height for a photo row given its decoded dimensions.  A corrupt or
 * undecodable image falls back to 4:3 (the decode already does this).
 */
export async function computePhotoHeight(dataUrl: string): Promise<number> {
  const dims = await decodeImageDimensions(dataUrl);
  const aspect = dims.width / dims.height;
  let height = Math.round((PHOTO_WIDTH / aspect) * 10) / 10;
  return Math.min(height, PHOTO_MAX_HEIGHT);
}

export interface PdfLabels {
  title: string;
  started: string;
  status: string;
  location: string;
  unanswered: string;
  photos: string;
  changelog: string;
  /** How a ticked / unticked checkbox reads. Words, not ✓/✗: the PDF's
   *  built-in font encodes WinAnsi only and draws both marks as "'". */
  yes: string;
  no: string;
  /** The response's status in the reader's words ("In progress", not the stored code). */
  statusText: string;
  /** The app's language, for dates — not the browser's, which may differ. */
  locale: string;
}

/** The words an answer can print as, in the reader's language. */
export type AnswerWords = Pick<PdfLabels, "unanswered" | "yes" | "no">;

/** Renders one answer as the text a human reads, not as JSON. */
export function answerText(value: unknown, words: AnswerWords): string {
  if (value === undefined || value === null || value === "") {
    return words.unanswered;
  }
  if (typeof value === "boolean") {
    return value ? words.yes : words.no;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? words.unanswered : value.join(", ");
  }
  return String(value);
}

/**
 * A filename that sorts and survives a filesystem.
 *
 * Every part is sanitised, not just the survey id: response ids are built from
 * an ISO timestamp, so they carry colons — illegal on Windows and awkward
 * everywhere else.
 */
export function pdfFilename(response: Response): string {
  const stamp = response.startedAt.toISOString().slice(0, 10);
  const survey = sanitizeFilename(response.surveyId, "survey");
  const suffix = response.id.replace(/[^\w]+/g, "").slice(-8);
  return `${survey}-${stamp}-${suffix}.pdf`;
}

/**
 * Builds a shareable PDF of one completed survey.
 *
 * jsPDF is imported dynamically: it is ~350 KB and only a minority of sessions
 * ever export, so it must not sit in the main bundle that a surveyor downloads
 * over a phone connection.
 *
 * `changelogLines` are pre-rendered history lines (see formatChangelogEntry) —
 * the dates and field names are localized by the caller, this only lays them
 * out, as an appendix after the answers.
 */
export async function buildResponsePdf(
  survey: SurveyDefinition,
  response: Response,
  labels: PdfLabels,
  changelogLines: string[] = [],
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const cursor = { y: PAGE_MARGIN };

  const room = (needed: number): void => {
    if (cursor.y + needed > pageHeight - PAGE_MARGIN) {
      doc.addPage();
      cursor.y = PAGE_MARGIN;
    }
  };

  const write = (text: string, size: number, style: "normal" | "bold" = "normal"): void => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    for (const line of doc.splitTextToSize(text, contentWidth) as string[]) {
      room(LINE_HEIGHT);
      doc.text(line, PAGE_MARGIN, cursor.y);
      cursor.y += LINE_HEIGHT;
    }
  };

  // A corrupt attachment must not take the whole export with it: the catch
  // leaves it out and keeps laying out the rest.
  async function writePhotoGrid(photos: Response["images"]): Promise<void> {
    let x = PAGE_MARGIN;
    let rowHeight = 0;
    for (const photo of photos) {
      const format = photo.mimeType.includes("png") ? "PNG" : "JPEG";
      const height = await computePhotoHeight(photo.base64);

      if (x + PHOTO_WIDTH > pageWidth - PAGE_MARGIN) {
        x = PAGE_MARGIN;
        cursor.y += rowHeight + PHOTO_GAP;
        rowHeight = 0;
      }

      const before = cursor.y;
      room(height);
      if (cursor.y !== before) {
        // room() started a new page; the row starts over on it.
        x = PAGE_MARGIN;
        rowHeight = 0;
      }

      try {
        doc.addImage(photo.base64, format, x, cursor.y, PHOTO_WIDTH, height);
      } catch {
        continue;
      }

      rowHeight = Math.max(rowHeight, height);
      x += PHOTO_WIDTH + PHOTO_GAP;
    }
    cursor.y += rowHeight + PHOTO_GAP;
  }

  // N6.1 - multi-page reports read better numbered; the footer sits below the
  // content margin so it never collides with a photo row.
  const stampPageNumbers = (): void => {
    const pageCount = doc.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      doc.setPage(page);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(120, 120, 120);
      doc.text(`${page} / ${pageCount}`, pageWidth - PAGE_MARGIN, pageHeight - 6, {
        align: "right",
      });
      doc.setTextColor(0, 0, 0);
    }
  };

  write(survey.title, 16, "bold");
  cursor.y += 1;
  const started = new Intl.DateTimeFormat(labels.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(response.startedAt);
  write(`${labels.started}: ${started}`, 9);
  write(`${labels.status}: ${labels.statusText}`, 9);

  // Every captured point, each as a real PDF link the reader can tap.
  for (const point of response.locations ?? []) {
    write(`${labels.location} — ${point.label}: ${formatCoordinates(point)}`, 9);
    room(LINE_HEIGHT);
    doc.setTextColor(0, 0, 238);
    doc.textWithLink(googleMapsUrl(point), PAGE_MARGIN, cursor.y, { url: googleMapsUrl(point) });
    doc.setTextColor(0, 0, 0);
    cursor.y += LINE_HEIGHT;
  }

  cursor.y += 3;

  // Only the questions the branching actually showed: a PDF listing questions
  // the surveyor never saw would read as unanswered work.
  for (const question of getVisibleQuestions(survey, response.answers)) {
    cursor.y += 2;
    write(question.label, 11, "bold");

    if (question.type !== "image") {
      write(answerText(response.answers[question.id], labels), 10);
    }

    const photos = response.images.filter((image) => image.questionId === question.id);
    if (photos.length === 0) {
      continue;
    }

    write(`${labels.photos}: ${photos.length}`, 9);
    await writePhotoGrid(photos);
  }

  // The edit history rides along as an appendix: a reader of the shared report
  // can see when the survey was worked on, what moved, and by which device.
  if (changelogLines.length > 0) {
    cursor.y += 3;
    write(labels.changelog, 11, "bold");
    for (const line of changelogLines) {
      write(line, 9);
    }
  }

  stampPageNumbers();

  return doc.output("blob");
}
