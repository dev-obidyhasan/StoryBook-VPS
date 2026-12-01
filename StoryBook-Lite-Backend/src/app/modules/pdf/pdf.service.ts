import { PDFDocument, StandardFonts } from 'pdf-lib';
import { enhanceImage } from '../../../services/image/ImageEnhancement';
import { prisma } from '../../shared/prisma';
import { TemplateCompositor } from '../../../services/pdf/TemplateCompositor';
import { registerFontkit } from '../../../services/pdf/FontRegistry';
import { LogoStamper } from '../../../services/pdf/LogoStamper';
import { AppError, NotFoundError, ErrorCode } from '../../../utils/errors';
import { TextZone } from '../../types';
import { createLogger } from '../../../utils/logger';
import httpStatus from 'http-status';
import { DimensionUnit } from '@prisma/client';

const logger = createLogger('pdf-service');

/** 1 inch = 72 PDF points */
const INCH_TO_PT = 72;
/** 1 mm = ~2.835 PDF points */
const MM_TO_PT = 2.83465;

export const generateInstantPDF = async (
  templateId: string,
  imageFiles: Express.Multer.File[],
  variables: Record<string, string | number> = {},
  enhancementSettings?: Record<string, number>,
): Promise<Buffer> => {
  const startTime = Date.now();

  const template = await prisma.bookTemplate.findUnique({
    where: { id: templateId },
    include: {
      pages: { orderBy: { pageNumber: 'asc' } },
    },
  });

  if (!template) {
    throw new NotFoundError(`Template "${templateId}" not found.`, ErrorCode.TEMPLATE_NOT_FOUND);
  }

  if (imageFiles.length !== template.totalPages) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Template requires exactly ${template.totalPages} images, but ${imageFiles.length} were provided.`,
      ErrorCode.VALIDATION_ERROR,
    );
  }

  // Calculate PDF page size in points
  const multiplier = template.unit === DimensionUnit.INCH ? INCH_TO_PT : MM_TO_PT;
  const pageWidth = template.width * multiplier;
  const pageHeight = template.height * multiplier;

  const composedPageBuffers: Buffer[] = [];

  for (let i = 0; i < template.pages.length; i++) {
    const page = template.pages[i];
    const imageBuffer = enhancementSettings
      ? await enhanceImage(imageFiles[i].buffer, enhancementSettings)
      : imageFiles[i].buffer;

    // ── Bottom Story Text Layout (UI spec) ──────────────────────────────
    // The bottom overlay is a fixed 2-inch band anchored to the page bottom.
    // 1 inch = 72 PDF points, so 2 inches = 144 points.
    const OVERLAY_HEIGHT_INCHES = 2.05;
    const overlayHeight = OVERLAY_HEIGHT_INCHES * INCH_TO_PT;

    // The text column spans the full page width; horizontal padding is applied
    // inside the text container (0.75 inch left/right) per the spec.
    const textColWidth = pageWidth;
    const textOffsetX = 0;

    // Typography spec: 16pt font, 20pt line spacing, #FFF6E1 text color.
    const STORY_FONT_SIZE = 16;
    const STORY_LINE_HEIGHT = 20;
    const STORY_TEXT_COLOR = '#FFF6E1';

    // Container padding: 0.75 inch left/right, 0.30 inch bottom.
    const STORY_PADDING_X = 0.75 * INCH_TO_PT;
    const STORY_PADDING_Y_BOTTOM = 0.35 * INCH_TO_PT;

    const textZones: TextZone[] = [];
    if (page.storyText && page.storyText.trim() !== '') {
      textZones.push({
        id: `text-zone-p${page.pageNumber}`,
        // x/y use top-left origin (converted internally by TemplateCompositor)
        x: textOffsetX,
        y: pageHeight - overlayHeight,
        width: textColWidth,
        height: overlayHeight,
        content: page.storyText,
        // Bottom story text uses the Li Ador Noirrit SemiBold family — a
        // Bengali + Latin font shipped in assets/fonts. FontRegistry matches
        // the "ador noirrit" token and embeds the font for either script
        // (falling back gracefully if the font file is missing).
        font: 'Li Ador Noirrit SemiBold',
        align: 'center',
        valign: 'middle',
        color: STORY_TEXT_COLOR,
        backgroundColor: '#000000',
        // 95% black opacity at the dark band per the gradient spec.
        backgroundOpacity: 0.93,
        // The gradient overlay is the same height as the text container
        // (2 inches) and spans the full page width.
        gradientHeight: overlayHeight,
        // CSS-style gradient: 0% transparent → 75% dark → 100% dark (hold).
        gradientStopFraction: 0.75,
        paddingX: STORY_PADDING_X,
        // Bottom padding only: the text is bottom-anchored, so the vertical
        // padding is applied as the bottom inset (paddingY is symmetric in the
        // renderer, so we pass the bottom value and rely on bottom valign).
        paddingY: STORY_PADDING_Y_BOTTOM,
        size: STORY_FONT_SIZE,
        lineHeight: STORY_LINE_HEIGHT,
      });
    }

    const pageBuffer = await TemplateCompositor.composeFullPagePage(
      imageBuffer,
      pageWidth,
      pageHeight,
      textZones,
      variables,
    );

    composedPageBuffers.push(pageBuffer);
  }

  const finalPdf = await PDFDocument.create();
  await registerFontkit(finalPdf);

  for (const pageBuffer of composedPageBuffers) {
    const sourceDoc = await PDFDocument.load(pageBuffer);
    const [copiedPage] = await finalPdf.copyPages(sourceDoc, [0]);
    finalPdf.addPage(copiedPage);

    // CRITICAL: Ensure zero-margin boxes
    const { width, height } = copiedPage.getSize();
    copiedPage.setCropBox(0, 0, width, height);
    copiedPage.setBleedBox(0, 0, width, height);
    copiedPage.setTrimBox(0, 0, width, height);
    copiedPage.setMediaBox(0, 0, width, height);
  }

  // ── Brand logo on the last page ────────────────────────────────────
  // Dynamically detect the final page (works for any story length) and
  // stamp the brand logo at the bottom-right corner with a safe margin.
  // LogoStamper is resilient: a missing logo file is logged and skipped,
  // so PDF generation never fails because of the brand asset.
  const pageCount = finalPdf.getPageCount();
  if (pageCount > 0) {
    const lastPage = finalPdf.getPage(pageCount - 1);
    await LogoStamper.stampLogo(finalPdf, lastPage);
  }

  finalPdf.setTitle(template.name);
  finalPdf.setAuthor('Storybook Lite');
  finalPdf.setCreator('Storybook Lite');
  finalPdf.setCreationDate(new Date());

  await finalPdf.embedFont(StandardFonts.Helvetica);

  const finalPdfBytes = await finalPdf.save({
    useObjectStreams: false,
    addDefaultPage: false,
  });

  logger.info('PDF generated successfully.', {
    service: 'pdf-service',
    templateId,
    durationMs: Date.now() - startTime,
    pageCount: template.totalPages,
  });

  return Buffer.from(finalPdfBytes);
};

export const PDFService = {
  generateInstantPDF,
};
