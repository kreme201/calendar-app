import { DAY_LABELS, DEFAULT_COLOR, PRESETS, WEEK_ORDER, daysEqual, normalizeHexColor } from './storage.js';
import { getCachedHolidaysForMonth } from './koreanHolidays.js';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  getReadableTextOn,
  mixWithWhite
} from './calendarCanvas.js';

const FONT_FAMILY = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

const COLORS = {
  paper: '#ffffff',
  ink: '#1f2933',
  sub: '#52606d',
  sun: '#b3261e',
  sunHeaderBg: '#fdf0ef',
  sunCellBg: '#fff8f7',
  sat: '#1f4fa3',
  satHeaderBg: '#eef4fd',
  satCellBg: '#f7faff',
  gridLine: '#8b9694',
  subtleLine: '#cfd6d5',
  inactiveCellBg: '#f1f4f3',
  inactiveDash: '#b0bab8',
  stickerDash: '#8b9694',
  writeLine: '#9aa5a3'
};

function formatDaysCaption(days) {
  for (const preset of PRESETS) {
    if (daysEqual(days, preset.days)) {
      return preset.label;
    }
  }
  const active = WEEK_ORDER.filter((dow) => days[dow]).map((dow) => DAY_LABELS[dow]);
  return active.length > 0 ? active.join('·') : '요일 미선택';
}

/**
 * Render an A4 landscape (300 DPI) printable monthly To-Do List / Habit Checklist sheet.
 * Rows = active tasks (+ optional daily sticker row), Columns = days 1..N + monthly completion count.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{ name: string, color?: string, year: number, month: number, items: Array<{text: string, days: boolean[]}>, sticker: boolean, praise: string }} state
 * @returns {{ isCrowded: boolean, hasActiveItems: boolean }}
 */
export function renderTodoList(canvas, state) {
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
  const headerTintBg = mixWithWhite(accentColor, 0.91);
  const badgeBgColor = mixWithWhite(accentColor, 0.87);

  const activeItems = items
    .map((item) => ({
      text: item.text.trim(),
      days: item.days,
      isDaily: item.days.every(Boolean),
      caption: formatDaysCaption(item.days)
    }))
    .filter((item) => item.text.length > 0);

  const hasActiveItems = activeItems.length > 0;

  // Clear white paper
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const marginX = 94;
  const headerBottomY = 230;
  const tableTopY = 258;
  const bottomY = 2386;
  const tableWidth = CANVAS_WIDTH - marginX * 2;

  // 1. Title & Right Meta
  const trimmedName = (name || '').trim();
  const titleText = trimmedName ? `${trimmedName}의 ${month}월 투두 리스트` : `${month}월 투두 리스트`;

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = accentColor;
  ctx.font = `800 84px ${FONT_FAMILY}`;
  ctx.fillText(titleText, marginX, headerBottomY - 6);

  const ymText = `${year}년 ${month}월`;
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 42px ${FONT_FAMILY}`;
  ctx.fillText(ymText, marginX + tableWidth, headerBottomY - 12);

  const subtitle = sticker
    ? '할 일을 마친 칸에 체크(✓)하고, 다 한 날은 아래 점선 칸에 스티커를 붙여요!'
    : '할 일을 마친 칸에 체크(✓) 표시를 해요!';
  const ymWidth = ctx.measureText(ymText).width;
  ctx.fillStyle = COLORS.sub;
  ctx.font = `500 34px ${FONT_FAMILY}`;
  ctx.fillText(subtitle, marginX + tableWidth - ymWidth - 36, headerBottomY - 12);

  // 2. Column & Row Geometry
  const daysInMonth = new Date(year, month, 0).getDate();
  const holidays = getCachedHolidaysForMonth(year, month);

  const dayMeta = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dow = new Date(year, month - 1, day).getDay();
    const isHoliday = holidays.has(day);
    dayMeta.push({
      day,
      dow,
      label: DAY_LABELS[dow],
      isRed: dow === 0 || isHoliday,
      isSat: dow === 6 && !isHoliday
    });
  }

  const taskColW = 580;
  const scoreColW = 180;
  const daysAreaW = tableWidth - taskColW - scoreColW;
  const dayColW = daysAreaW / daysInMonth;

  const headerH = 114;
  const summaryGap = 28;
  const minSummaryH = 264;
  const maxTableBodyH = bottomY - tableTopY - headerH - summaryGap - minSummaryH;

  const taskCount = activeItems.length;
  const stickerRowH = sticker ? 128 : 0;
  const availForTasks = Math.max(220, maxTableBodyH - stickerRowH);

  let taskRowH = 160;
  if (taskCount > 0) {
    taskRowH = Math.min(214, Math.floor(availForTasks / taskCount));
  } else {
    taskRowH = 320;
  }

  const tasksBodyH = taskCount > 0 ? taskCount * taskRowH : taskRowH;
  const tableBodyH = tasksBodyH + stickerRowH;
  const tableBottomY = tableTopY + headerH + tableBodyH;

  // 3. Draw Table Header
  // Left "할 일" header & right "달성" header in accentColor
  ctx.fillStyle = accentColor;
  ctx.fillRect(marginX, tableTopY, taskColW, headerH);
  ctx.fillRect(marginX + taskColW + daysAreaW, tableTopY, scoreColW, headerH);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = barTextColor;
  ctx.font = `700 38px ${FONT_FAMILY}`;
  ctx.fillText('할 일', marginX + taskColW / 2, tableTopY + headerH / 2 + 2);
  ctx.fillText('달성', marginX + taskColW + daysAreaW + scoreColW / 2, tableTopY + headerH / 2 + 2);

  // Day column headers (date number + weekday label)
  for (let i = 0; i < daysInMonth; i++) {
    const info = dayMeta[i];
    const x = marginX + taskColW + i * dayColW;

    ctx.fillStyle = info.isRed
      ? COLORS.sunHeaderBg
      : info.isSat
        ? COLORS.satHeaderBg
        : headerTintBg;
    ctx.fillRect(x, tableTopY, dayColW, headerH);

    // Top accent bar over day headers for crisp cohesion
    ctx.fillStyle = accentColor;
    ctx.fillRect(x, tableTopY, dayColW + 0.5, 8);

    const textColor = info.isRed ? COLORS.sun : info.isSat ? COLORS.sat : COLORS.ink;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 32px ${FONT_FAMILY}`;
    ctx.fillText(String(info.day), x + dayColW / 2, tableTopY + 46);

    ctx.font = `500 24px ${FONT_FAMILY}`;
    ctx.fillStyle = info.isRed ? COLORS.sun : info.isSat ? COLORS.sat : COLORS.sub;
    ctx.fillText(info.label, x + dayColW / 2, tableTopY + 86);
  }

  // 4. Draw Task Rows
  const bodyTopY = tableTopY + headerH;

  if (taskCount === 0) {
    ctx.fillStyle = COLORS.sub;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `500 38px ${FONT_FAMILY}`;
    ctx.fillText('할 일을 추가하면 투두 리스트가 만들어져요.', marginX + tableWidth / 2, bodyTopY + taskRowH / 2);
  } else {
    const taskFont = taskRowH >= 150 ? 38 : taskRowH >= 130 ? 34 : 30;
    const captionFont = taskRowH >= 150 ? 24 : 22;
    const checkBoxSize = Math.min(46, Math.max(34, Math.floor(Math.min(dayColW * 0.54, taskRowH * 0.38))));

    for (let r = 0; r < taskCount; r++) {
      const task = activeItems[r];
      const rowY = bodyTopY + r * taskRowH;
      const rowCenterY = rowY + taskRowH / 2;

      // Subtle alternating left/right cell background
      if (r % 2 === 1) {
        ctx.fillStyle = '#fafcfc';
        ctx.fillRect(marginX, rowY, taskColW, taskRowH);
        ctx.fillRect(marginX + taskColW + daysAreaW, rowY, scoreColW, taskRowH);
      }

      // Day cells background + checkbox or inactive mark
      let scheduledDays = 0;
      for (let i = 0; i < daysInMonth; i++) {
        const info = dayMeta[i];
        const x = marginX + taskColW + i * dayColW;
        const isScheduled = Boolean(task.days[info.dow]);

        if (!isScheduled) {
          ctx.fillStyle = COLORS.inactiveCellBg;
          ctx.fillRect(x, rowY, dayColW, taskRowH);

          // Subtle horizontal dash indicating day off for this task
          ctx.strokeStyle = COLORS.inactiveDash;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(x + dayColW / 2 - 10, rowCenterY);
          ctx.lineTo(x + dayColW / 2 + 10, rowCenterY);
          ctx.stroke();
        } else {
          scheduledDays += 1;
          if (info.isRed) {
            ctx.fillStyle = COLORS.sunCellBg;
            ctx.fillRect(x, rowY, dayColW, taskRowH);
          } else if (info.isSat) {
            ctx.fillStyle = COLORS.satCellBg;
            ctx.fillRect(x, rowY, dayColW, taskRowH);
          } else if (r % 2 === 1) {
            ctx.fillStyle = '#fafcfc';
            ctx.fillRect(x, rowY, dayColW, taskRowH);
          }

          // Crisp centered checkbox square
          const bx = Math.round(x + (dayColW - checkBoxSize) / 2);
          const by = Math.round(rowCenterY - checkBoxSize / 2);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(bx, by, checkBoxSize, checkBoxSize);
          ctx.strokeStyle = COLORS.ink;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([]);
          ctx.strokeRect(bx, by, checkBoxSize, checkBoxSize);
        }
      }

      // Left column: numbered circle + task text + weekday schedule caption
      const badgeRadius = taskRowH >= 145 ? 24 : 20;
      const badgeCX = marginX + 46;
      ctx.fillStyle = badgeBgColor;
      ctx.beginPath();
      ctx.arc(badgeCX, rowCenterY, badgeRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${taskRowH >= 145 ? 26 : 22}px ${FONT_FAMILY}`;
      ctx.fillText(String(r + 1), badgeCX, rowCenterY + 1);

      const textX = badgeCX + badgeRadius + 18;
      const maxTextW = marginX + taskColW - textX - 20;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.ink;
      ctx.font = `${task.isDaily ? 500 : 700} ${taskFont}px ${FONT_FAMILY}`;
      ctx.fillText(task.text, textX, rowCenterY - Math.round(captionFont * 0.62), maxTextW);

      ctx.fillStyle = task.isDaily ? COLORS.sub : accentColor;
      ctx.font = `${task.isDaily ? 400 : 600} ${captionFont}px ${FONT_FAMILY}`;
      ctx.fillText(task.caption, textX, rowCenterY + Math.round(taskFont * 0.62), maxTextW);

      // Rightmost "달성" column: "___ / N"
      const scoreCenterX = marginX + taskColW + daysAreaW + scoreColW / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.sub;
      ctx.font = `600 30px ${FONT_FAMILY}`;
      const denomText = `/ ${scheduledDays}`;
      const denomW = ctx.measureText(denomText).width;
      const blankW = 52;
      const totalW = blankW + 8 + denomW;
      const startX = scoreCenterX - totalW / 2;

      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(startX, rowCenterY + 14);
      ctx.lineTo(startX + blankW, rowCenterY + 14);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillText(denomText, startX + blankW + 8, rowCenterY + 2);
    }
  }

  // 5. Optional Daily Sticker Row at bottom of table
  if (sticker) {
    const stickerRowY = bodyTopY + tasksBodyH;
    const stickerCenterY = stickerRowY + stickerRowH / 2;

    ctx.fillStyle = summaryBgColor;
    ctx.fillRect(marginX, stickerRowY, tableWidth, stickerRowH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accentColor;
    ctx.font = `700 34px ${FONT_FAMILY}`;
    ctx.fillText('오늘 완료 스티커', marginX + 34, stickerCenterY + 1);

    const stickerBox = Math.min(62, Math.floor(dayColW - 18));
    for (let i = 0; i < daysInMonth; i++) {
      const x = marginX + taskColW + i * dayColW;
      const sx = Math.round(x + (dayColW - stickerBox) / 2);
      const sy = Math.round(stickerCenterY - stickerBox / 2);

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy, stickerBox, stickerBox);
      ctx.strokeStyle = COLORS.stickerDash;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 6]);
      ctx.strokeRect(sx, sy, stickerBox, stickerBox);
      ctx.restore();
    }

    // Score column total blank for sticker row (matching task rows' drawn underline)
    const scoreCenterX = marginX + taskColW + daysAreaW + scoreColW / 2;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.sub;
    ctx.font = `600 30px ${FONT_FAMILY}`;
    const denomText = `/ ${daysInMonth}`;
    const denomW = ctx.measureText(denomText).width;
    const blankW = 52;
    const totalW = blankW + 8 + denomW;
    const startX = scoreCenterX - totalW / 2;

    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(startX, stickerCenterY + 14);
    ctx.lineTo(startX + blankW, stickerCenterY + 14);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillText(denomText, startX + blankW + 8, stickerCenterY + 2);
  }

  // 6. Table Grid Lines & Outer Frame
  ctx.setLineDash([]);

  // Inner vertical day grid lines
  if (taskCount > 0 || sticker) {
    for (let i = 1; i < daysInMonth; i++) {
      const x = marginX + taskColW + i * dayColW;
      ctx.strokeStyle = COLORS.subtleLine;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, tableTopY + 8);
      ctx.lineTo(x, tableBottomY);
      ctx.stroke();
    }
  }

  // Vertical dividers separating Task col / Days area / Score col
  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(marginX + taskColW, tableTopY);
  ctx.lineTo(marginX + taskColW, tableBottomY);
  ctx.moveTo(marginX + taskColW + daysAreaW, tableTopY);
  ctx.lineTo(marginX + taskColW + daysAreaW, tableBottomY);
  ctx.stroke();

  // Horizontal line under header
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(marginX, bodyTopY);
  ctx.lineTo(marginX + tableWidth, bodyTopY);
  ctx.stroke();

  // Horizontal lines between task rows
  ctx.strokeStyle = COLORS.subtleLine;
  ctx.lineWidth = 1.8;
  for (let r = 1; r < taskCount; r++) {
    const y = bodyTopY + r * taskRowH;
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(marginX + tableWidth, y);
    ctx.stroke();
  }

  // Horizontal divider above sticker row
  if (sticker) {
    const stickerRowY = bodyTopY + tasksBodyH;
    ctx.strokeStyle = COLORS.gridLine;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(marginX, stickerRowY);
    ctx.lineTo(marginX + tableWidth, stickerRowY);
    ctx.stroke();
  }

  // Outer border
  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 2.6;
  ctx.strokeRect(marginX, tableTopY, tableWidth, tableBottomY - tableTopY);

  // 7. Bottom Summary & Praise Box
  const summaryTopY = tableBottomY + summaryGap;
  const summaryH = bottomY - summaryTopY;
  if (summaryH >= 140) {
    ctx.fillStyle = summaryBgColor;
    ctx.fillRect(marginX, summaryTopY, tableWidth, summaryH);

    ctx.strokeStyle = COLORS.gridLine;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(marginX, summaryTopY, tableWidth, summaryH);

    const padX = 48;
    const padTop = Math.min(44, Math.max(24, summaryH * 0.14));

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = COLORS.ink;
    ctx.font = `700 38px ${FONT_FAMILY}`;

    const prefix = `${month}월에 할 일을 모두 해낸 날 : `;
    const suffix = ' 일';
    const prefixW = ctx.measureText(prefix).width;
    const blankW = 180;
    const textY = summaryTopY + padTop;

    ctx.fillText(prefix, marginX + padX, textY);

    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(marginX + padX + prefixW + 4, textY + 42);
    ctx.lineTo(marginX + padX + prefixW + blankW - 8, textY + 42);
    ctx.stroke();

    ctx.fillText(suffix, marginX + padX + prefixW + blankW, textY);

    // Praise label + writing lines
    const trimmedPraise = (praise || '').trim();
    const praiseY = textY + 64;
    if (trimmedPraise) {
      ctx.fillStyle = COLORS.sub;
      ctx.font = `500 33px ${FONT_FAMILY}`;
      ctx.fillText(trimmedPraise, marginX + padX, praiseY);
    }

    // Evenly ruled notebook writing lines filling the remaining memo height cleanly
    const linesAreaTop = praiseY + (trimmedPraise ? 52 : 24);
    const linesAreaBottom = bottomY - 38;
    const linesAreaH = linesAreaBottom - linesAreaTop;
    const lineCount = Math.max(1, Math.min(4, Math.floor(linesAreaH / 96)));
    const lineStep = linesAreaH / lineCount;

    ctx.strokeStyle = COLORS.writeLine;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 1; i <= lineCount; i++) {
      const ly = Math.round(linesAreaTop + lineStep * i);
      ctx.moveTo(marginX + padX, ly);
      ctx.lineTo(marginX + tableWidth - padX, ly);
    }
    ctx.stroke();
  }

  return { isCrowded: false, hasActiveItems };
}
