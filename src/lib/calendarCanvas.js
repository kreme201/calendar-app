import { DAY_LABELS, DEFAULT_COLOR, WEEK_ORDER, normalizeHexColor } from './storage.js';
import { getCachedHolidaysForMonth } from './koreanHolidays.js';

export const CANVAS_WIDTH = 3508;
export const CANVAS_HEIGHT = 2480;

const FONT_FAMILY = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

const COLORS = {
  paper: '#ffffff',
  ink: '#1f2933',
  sub: '#52606d',
  accent: '#1d5c58',
  sun: '#b3261e',
  sat: '#1f4fa3',
  gridLine: '#8b9694',
  stickerDash: '#9aa5a3',
  summaryBg: '#f4f7f6',
  writeLine: '#9aa5a3'
};

export function hexToRgb(hex) {
  const clean = normalizeHexColor(hex, DEFAULT_COLOR).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

export function getReadableTextOn(hex) {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.66 ? COLORS.ink : '#ffffff';
}

export function mixWithWhite(hex, whiteRatio = 0.94) {
  const { r, g, b } = hexToRgb(hex);
  const mr = Math.round(r * (1 - whiteRatio) + 255 * whiteRatio);
  const mg = Math.round(g * (1 - whiteRatio) + 255 * whiteRatio);
  const mb = Math.round(b * (1 - whiteRatio) + 255 * whiteRatio);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

/**
 * Render the A4 landscape (300 DPI) printable check calendar onto a canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {{ name: string, color?: string, year: number, month: number, items: Array<{text: string, days: boolean[]}>, sticker: boolean, praise: string }} state
 * @returns {{ isCrowded: boolean, hasActiveItems: boolean }}
 */
export function renderCalendar(canvas, state) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { isCrowded: false, hasActiveItems: false };

  if (canvas.width !== CANVAS_WIDTH || canvas.height !== CANVAS_HEIGHT) {
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
  }

  const { name, color, year, month, items, sticker, praise } = state;
  const accentColor = normalizeHexColor(color, DEFAULT_COLOR);
  const barTextColor = getReadableTextOn(accentColor);
  const summaryBgColor = mixWithWhite(accentColor, 0.94);
  const activeItems = items
    .map((item) => ({
      text: item.text.trim(),
      days: item.days,
      isDaily: item.days.every(Boolean)
    }))
    .filter((item) => item.text.length > 0);

  const hasActiveItems = activeItems.length > 0;

  // Clear white paper
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const marginX = 94;
  const headerBottomY = 230;
  const barTopY = 258;
  const barHeight = 68;
  const gridTopY = barTopY + barHeight;
  const gridBottomY = 2386;
  const gridWidth = CANVAS_WIDTH - marginX * 2;
  const gridHeight = gridBottomY - gridTopY;
  const colWidth = gridWidth / 7;

  // 1. Title & Right Meta
  const trimmedName = (name || '').trim();
  const titleText = trimmedName ? `${trimmedName}의 ${month}월` : `${month}월`;

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = accentColor;
  ctx.font = `800 86px ${FONT_FAMILY}`;
  ctx.fillText(titleText, marginX, headerBottomY - 6);

  const ymText = `${year}년 ${month}월`;
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 42px ${FONT_FAMILY}`;
  ctx.fillText(ymText, marginX + gridWidth, headerBottomY - 12);

  if (sticker) {
    const ymWidth = ctx.measureText(ymText).width;
    ctx.fillStyle = COLORS.sub;
    ctx.font = `500 36px ${FONT_FAMILY}`;
    ctx.fillText('다 한 날은 점선 칸에 스티커를 붙여요!', marginX + gridWidth - ymWidth - 36, headerBottomY - 12);
  }

  // 2. Weekday Header Bar
  ctx.fillStyle = accentColor;
  ctx.fillRect(marginX, barTopY, gridWidth, barHeight);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = barTextColor;
  ctx.font = `700 38px ${FONT_FAMILY}`;
  for (let col = 0; col < 7; col++) {
    const dow = WEEK_ORDER[col];
    ctx.fillText(DAY_LABELS[dow], marginX + col * colWidth + colWidth / 2, barTopY + barHeight / 2 + 2);
  }

  // 3. Calendar Grid Math (Monday-start: Mon=0 .. Sun=6)
  const firstCol = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalSlots = firstCol + daysInMonth;
  const weeks = Math.ceil(totalSlots / 7);
  const trailingEmpty = weeks * 7 - totalSlots;
  const rowHeight = gridHeight / weeks;

  // Determine maximum tasks scheduled on any single weekday
  let maxTasks = 0;
  for (let d = 0; d < 7; d++) {
    let count = 0;
    for (const item of activeItems) {
      if (item.days[d]) count++;
    }
    if (count > maxTasks) maxTasks = count;
  }

  // Dynamic layout metrics per cell so text never overflows
  const cellPadX = 22;
  const cellPadTop = 16;
  const cellPadBottom = 16;

  const baseDateFont = weeks >= 6 ? 38 : 44;
  const dateBlockH = baseDateFont + 16;
  const availableTaskH = Math.max(40, rowHeight - cellPadTop - dateBlockH - cellPadBottom);

  let taskFont = weeks >= 6 ? 32 : 36;
  let lineGapRatio = 1.44;
  if (maxTasks > 0) {
    const neededPerLine = availableTaskH / maxTasks;
    const maxFontForHeight = neededPerLine / lineGapRatio;
    if (maxFontForHeight < taskFont) {
      taskFont = Math.max(17, Math.floor(maxFontForHeight));
    }
    if (taskFont < 26) {
      lineGapRatio = 1.32;
      const adjusted = Math.floor(neededPerLine / lineGapRatio);
      taskFont = Math.max(17, Math.min(26, adjusted));
    }
  }
  const lineH = Math.floor(taskFont * lineGapRatio);
  const isCrowded = maxTasks > 0 && taskFont < 27;

  const stickerSize = sticker
    ? Math.max(76, Math.min(126, Math.floor(rowHeight * 0.31)))
    : 0;
  const stickerInset = 16;

  // 4. Fill trailing summary background before drawing grid lines
  const showSummary = trailingEmpty >= 2;
  const summaryStartCol = 7 - trailingEmpty;
  const lastRowY = gridTopY + (weeks - 1) * rowHeight;

  if (showSummary) {
    const sumX = marginX + summaryStartCol * colWidth;
    const sumW = trailingEmpty * colWidth;
    ctx.fillStyle = summaryBgColor;
    ctx.fillRect(sumX, lastRowY, sumW, rowHeight);
  }

  // 5. Draw Grid Lines
  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([]);

  // Outer border
  ctx.strokeRect(marginX, gridTopY, gridWidth, gridHeight);

  // Horizontal inner lines
  for (let r = 1; r < weeks; r++) {
    const y = gridTopY + r * rowHeight;
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(marginX + gridWidth, y);
    ctx.stroke();
  }

  // Vertical inner lines (skip internal dividers inside merged summary box)
  for (let c = 1; c < 7; c++) {
    const x = marginX + c * colWidth;
    const endY = showSummary && c > summaryStartCol ? lastRowY : gridBottomY;
    ctx.beginPath();
    ctx.moveTo(x, gridTopY);
    ctx.lineTo(x, endY);
    ctx.stroke();
  }

  // 6. Render Date Cells
  const holidays = getCachedHolidaysForMonth(year, month);

  for (let day = 1; day <= daysInMonth; day++) {
    const slot = firstCol + day - 1;
    const row = Math.floor(slot / 7);
    const col = slot % 7;
    const dow = WEEK_ORDER[col];
    const isHoliday = holidays.has(day);
    const cellX = marginX + col * colWidth;
    const cellY = gridTopY + row * rowHeight;

    // Date number
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${baseDateFont}px ${FONT_FAMILY}`;
    ctx.fillStyle = dow === 0 || isHoliday ? COLORS.sun : dow === 6 ? COLORS.sat : COLORS.ink;
    ctx.fillText(String(day), cellX + cellPadX, cellY + cellPadTop);

    // Optional sticker dashed square
    let stickerLeftX = cellX + colWidth - cellPadX;
    let stickerBottomY = cellY;
    if (sticker) {
      const sx = cellX + colWidth - stickerInset - stickerSize;
      const sy = cellY + stickerInset;
      stickerLeftX = sx - 12;
      stickerBottomY = sy + stickerSize + 6;

      ctx.save();
      ctx.strokeStyle = COLORS.stickerDash;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 8]);
      ctx.strokeRect(sx, sy, stickerSize, stickerSize);
      ctx.restore();
    }

    // Scheduled items for this day of week
    const dayTasks = activeItems.filter((item) => item.days[dow]);
    const listStartY = cellY + cellPadTop + dateBlockH;
    const boxSize = Math.max(14, Math.round(taskFont * 0.72));
    const boxGap = Math.max(8, Math.round(taskFont * 0.34));

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < dayTasks.length; i++) {
      const task = dayTasks[i];
      const rowTopY = listStartY + i * lineH;
      const rowCenterY = rowTopY + lineH * 0.46;

      // Stop if somehow out of cell bounds
      if (rowTopY + taskFont * 0.8 > cellY + rowHeight - 6) break;

      const boxX = cellX + cellPadX;
      const boxY = Math.round(rowCenterY - boxSize / 2);

      // Draw crisp checkbox square
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = taskFont >= 26 ? 2.2 : 1.7;
      ctx.setLineDash([]);
      ctx.strokeRect(boxX, boxY, boxSize, boxSize);

      // Compute available text width (avoid overlapping sticker box on upper lines)
      const textX = boxX + boxSize + boxGap;
      const overlapsSticker = sticker && rowTopY < stickerBottomY;
      const rightLimit = overlapsSticker ? stickerLeftX : cellX + colWidth - cellPadX;
      const maxTextWidth = Math.max(60, rightLimit - textX);

      ctx.fillStyle = COLORS.ink;
      ctx.font = `${task.isDaily ? 400 : 700} ${taskFont}px ${FONT_FAMILY}`;
      ctx.fillText(task.text, textX, rowCenterY + 1, maxTextWidth);
    }
  }

  // 7. Merged Trailing Summary / Praise Box
  if (showSummary) {
    const sumX = marginX + summaryStartCol * colWidth;
    const sumW = trailingEmpty * colWidth;
    const padX = Math.min(54, Math.max(32, sumW * 0.05));
    const padTop = Math.min(54, Math.max(28, rowHeight * 0.13));

    const headerFont = weeks >= 6 ? 34 : 40;
    const praiseFont = weeks >= 6 ? 30 : 35;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = COLORS.ink;
    ctx.font = `700 ${headerFont}px ${FONT_FAMILY}`;

    const prefix = `${month}월에 할 일을 모두 해낸 날 : `;
    const suffix = ' 일';
    const contentW = sumW - padX * 2;
    const prefixW = ctx.measureText(prefix).width;
    const suffixW = ctx.measureText(suffix).width;

    // Fit cleanly even if summary spans 2 columns on 6-week layout
    const minBlankW = 90;
    const desiredBlankW = Math.min(230, Math.max(minBlankW, contentW - prefixW - suffixW - 10));
    const totalHeaderW = prefixW + desiredBlankW + suffixW;

    if (totalHeaderW <= contentW) {
      const textY = lastRowY + padTop;
      ctx.fillText(prefix, sumX + padX, textY);

      const lineStartX = sumX + padX + prefixW + 4;
      const lineEndX = lineStartX + desiredBlankW - 8;
      const underlineY = textY + headerFont + 2;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(lineStartX, underlineY);
      ctx.lineTo(lineEndX, underlineY);
      ctx.stroke();

      ctx.fillText(suffix, sumX + padX + prefixW + desiredBlankW, textY);
    } else {
      ctx.fillText(`${prefix}______${suffix}`, sumX + padX, lastRowY + padTop, contentW);
    }

    const trimmedPraise = (praise || '').trim();
    const praiseY = lastRowY + padTop + headerFont + 28;
    if (trimmedPraise) {
      ctx.fillStyle = COLORS.sub;
      ctx.font = `400 ${praiseFont}px ${FONT_FAMILY}`;
      ctx.fillText(trimmedPraise, sumX + padX, praiseY, contentW);
    }

    // Two writing lines below praise text
    const linesTop = praiseY + praiseFont + Math.max(28, rowHeight * 0.14);
    const linesBottom = lastRowY + rowHeight - Math.max(36, rowHeight * 0.13);
    const line1Y = linesTop;
    const line2Y = Math.max(line1Y + 46, linesBottom);

    ctx.strokeStyle = COLORS.writeLine;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sumX + padX, line1Y);
    ctx.lineTo(sumX + sumW - padX, line1Y);
    if (line2Y < lastRowY + rowHeight - 16) {
      ctx.moveTo(sumX + padX, line2Y);
      ctx.lineTo(sumX + sumW - padX, line2Y);
    }
    ctx.stroke();
  }

  return { isCrowded, hasActiveItems };
}
