import { Router } from 'express';
import { z } from 'zod';
import { handler, ok, parseQuery } from '../lib/http';
import { vnDateString } from '../lib/time';
import { requireRoles } from '../middleware/auth';
import { optInt, optIsoDate } from '../schemas/common';
import * as reports from '../services/report-service';

// /api/admin/reports (ReportController) – manager only.
export const reportsRouter = Router();
reportsRouter.use(requireRoles('MANAGER'));

const rangeQuery = z.object({
  timeframe: z.enum(reports.REPORT_TIMEFRAMES).default('TODAY'),
  startDate: optIsoDate,
  endDate: optIsoDate,
  limit: optInt,
});

reportsRouter.get(
  '/summary',
  handler(async (req, res) => {
    const q = parseQuery(rangeQuery, req.query);
    ok(res, await reports.getReportSummary(q.timeframe, q.startDate, q.endDate), 'Lấy dữ liệu báo cáo vận hành thành công!');
  }),
);
reportsRouter.get(
  '/bestsellers',
  handler(async (req, res) => {
    const q = parseQuery(rangeQuery, req.query);
    ok(res, await reports.getTopBestsellers(q.timeframe, q.limit ?? 10, q.startDate, q.endDate), 'Lấy danh sách món bán chạy thành công!');
  }),
);
reportsRouter.get(
  ['/export/excel', '/export/csv'],
  handler(async (req, res) => {
    const q = parseQuery(rangeQuery, req.query);
    const data = await reports.exportReportExcel(q.timeframe, q.startDate, q.endDate);
    res.setHeader('Content-Disposition', `attachment; filename="ROMS_BaoCaoDoanhThu_${q.timeframe}_${vnDateString()}.xls"`);
    res.type('application/vnd.ms-excel; charset=UTF-8').send(data);
  }),
);
