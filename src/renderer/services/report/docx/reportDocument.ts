import { APP_DISPLAY_NAME } from '../../../../shared/constants/appDisplayName.ts';
import { getSearchField } from '../../../../shared/constants/searchItems.ts';
import { buildReportSearchSummary } from '../../../utils/reportSearchSummary.ts';
import type { ReportDocument } from '../reportData.ts';
import { dataRows, valueText } from './reportRows.ts';
import { heading, PAGE, paragraph, table } from './wordMarkup.ts';

function queryText(query: ReportDocument['seedQuery'] | string) {
  if (typeof query === 'string') return query;
  return (
    Object.entries(query || {})
      .map(([field, value]) => `${getSearchField(field)?.label || field}: ${valueText(value)}`)
      .join('\n') || 'Не указан'
  );
}

function collectionCauses(report: ReportDocument) {
  const causes = new Set<string>();
  for (const value of [
    ...(report.warnings || []),
    ...(report.queries || []).map((query) => query.error),
  ]) {
    if (!value) continue;
    const cause = String(value)
      .trim()
      .replace(/^Запрос \S+(?: завершился с ошибкой:|:)\s*/u, '')
      .replace('; API не поддерживает получение следующей страницы.', '.');
    if (
      report.cancelled &&
      cause === 'Сбор отчёта остановлен пользователем. Уже полученные данные сохранены.'
    )
      continue;
    if (cause) causes.add(cause);
  }
  return [...causes];
}

function formattedDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Дата не указана';
  return (
    new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'Europe/Moscow',
    }).format(date) + ' МСК'
  );
}

export function documentBody(report: ReportDocument) {
  const body = [
    paragraph('Отчёт по результатам поиска', { style: 'Title', keepNext: true }),
    paragraph(`Исходный запрос: ${queryText(report.seedQuery)}`),
    paragraph(`Сформирован ${formattedDate(report.createdAt)}`, { style: 'Subtitle' }),
  ];
  const causes = collectionCauses(report);
  if (report.cancelled) body.push(paragraph('Сбор остановлен пользователем.', { bold: true }));
  else if (!report.complete || causes.length)
    body.push(paragraph('Сбор завершён частично.', { bold: true }));
  causes.forEach((cause) => body.push(paragraph(cause, { style: 'Note' })));

  const summary = buildReportSearchSummary(report);
  const rows = dataRows(report);
  if (summary.length || rows.length) {
    body.push(heading('Найденные поисковые значения'));
    body.push(
      summary.length
        ? table(
            ['Поле', 'Все найденные значения'],
            summary.map(({ field, values }) => [
              getSearchField(field)?.label || field,
              values.join('; '),
            ]),
            [2200, 7438],
          )
        : paragraph('Поисковые значения не найдены.'),
    );
    body.push(heading('Данные по базам'));
    if (rows.length) {
      body.push(table(['База данных', 'Связанные данные'], rows, [2300, 7338]));
    } else body.push(paragraph('Связанные данные по базам не получены.'));
  } else body.push(paragraph('Данные не найдены.'));
  body.push(
    `<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/><w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`,
  );
  return body.join('');
}

export function getReportFileName(
  report: Partial<Pick<ReportDocument, 'seedQuery' | 'createdAt'>>,
) {
  const date = new Date(report?.createdAt ?? NaN);
  const datePart = Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Moscow',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date)
    : 'без-даты';
  const queryPart =
    Array.from(
      queryText(report?.seedQuery)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, ' ')
        .replace(/[. ]+$/g, '')
        .trim(),
    )
      .slice(0, 80)
      .join('')
      .replace(/[. ]+$/g, '') || 'поиск';
  return `Отчёт ${APP_DISPLAY_NAME} ${datePart} ${queryPart}.docx`;
}
