import { amountImage } from "./tammi-amount-image";
import { kpiImage } from "./tammi-kpi-image";
import { prisma } from "@/lib/prisma";
import { computeCuocMissingAmount } from "@/lib/cuoc";
import { getCuocTargetRatePercent, getLatestCuocCompletionForCtv } from "@/lib/prepaid-query";
import { buildPersonalKpiQuery } from "@/lib/kpi-report-queries";
import { calculateKpiReportPayload } from "@/lib/kpi-report-calculation";

export type ReportKind = "kpi" | "cuoc" | "cdt";
export async function reportImage(kind: ReportKind, account: string, from: string, to: string) {
  if (kind === "cuoc") {
    const row = await prisma.cuocDailyResult.findUnique({where:{reportDate_ctvUser:{reportDate:from,ctvUser:account}}});
    if (!row) return null;
    const amount = computeCuocMissingAmount(Number(row.targetAmount), Number(row.collectedAmount), await getCuocTargetRatePercent());
    return amountImage(kind, account, from, from, amount, Number(row.collectedAmount));
  } else if (kind === "cdt") {
    const groups = await prisma.cdtTransaction.groupBy({
      by:["account","subscriberType"], where:{ctvUser:account,transactionDate:{gte:from,lte:to}},
      _sum:{amount:true}, _count:{_all:true}, orderBy:{account:"asc"},
    });
    if (!groups.length) return null;
    const accounts = {FTTH:new Set<string>(), THS:new Set<string>(), CAMERA:new Set<string>()};
    let total = 0, transactions = 0;
    for (const g of groups) {
      total += g._sum.amount ?? 0;
      transactions += g._count._all;
      const type = g.subscriberType?.trim().toUpperCase();
      const code = g.account.trim().toLowerCase();
      if (code && (type === "FTTH" || type === "THS" || type === "CAMERA")) accounts[type].add(code);
    }
    return amountImage(kind, account, from, to, total, transactions,
      {FTTH:accounts.FTTH.size, THS:accounts.THS.size, CAMERA:accounts.CAMERA.size});
  } else {
    if (!await prisma.kpiDailyResult.findFirst({where:{reportDate:from,ctvUser:account},select:{id:true}})) return null;
    const query = buildPersonalKpiQuery(account,from);
    const rows = await prisma.$queryRawUnsafe<Parameters<typeof calculateKpiReportPayload>[0]>(query.sql,...query.args);
    const report = calculateKpiReportPayload(rows,{cuocTargetRatePercent:await getCuocTargetRatePercent(),cuocCompletionPercent:await getLatestCuocCompletionForCtv(account)});
    return kpiImage(account, from, report.totalAchievedScore, report.totalBaseScore, report.rows);
  }
}
