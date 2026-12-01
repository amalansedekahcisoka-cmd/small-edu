'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { BabLearningReport } from '@/types';
import { RetroWindow } from '../ui/RetroWindow';
import { RetroButton } from '../ui/RetroButton';
import { exportBabReportToExcel } from '@/lib/export/excelExporter';
import {
  BarChart3,
  Users,
  Trophy,
  Activity,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  BookOpen,
  ClipboardCheck,
  Printer,
  X,
} from 'lucide-react';

interface BabStatisticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  reports: BabLearningReport[];
  courseTitle: string;
  babTitle: string;
  babNumber: number;
  teacherName: string;
}

interface ItemStat {
  chapterId: string;
  title: string;
  isAssignment: boolean;
  completedCount: number;
  totalStudents: number;
  percentage: number;
}

interface ClassStatSummary {
  className: string;
  totalStudents: number;
  activeStudentsCount: number;
  participationPct: number;
  xpOver100Count: number;
  xpOver100Pct: number;
  avgXp: number;
  itemStats: ItemStat[];
  reports: BabLearningReport[];
}

export const BabStatisticsModal: React.FC<BabStatisticsModalProps> = ({
  isOpen,
  onClose,
  reports,
  courseTitle,
  babTitle,
  babNumber,
  teacherName,
}) => {
  const [mounted, setMounted] = useState(false);
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [expandedStudentLists, setExpandedStudentLists] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setMounted(true);
  }, []);

  const classSummaries = useMemo<ClassStatSummary[]>(() => {
    if (!reports || reports.length === 0) return [];

    const byClass = new Map<string, BabLearningReport[]>();
    reports.forEach((r) => {
      const cls = (r.studentClass || 'Umum').trim();
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls)!.push(r);
    });

    const sortedClasses = Array.from(byClass.keys()).sort();

    return sortedClasses.map((className) => {
      const clsReports = byClass.get(className)!;
      const totalStudents = clsReports.length;

      // Active in LMS for this BAB: completed >= 1 item OR earned > 0 XP
      const activeStudentsCount = clsReports.filter(
        (r) => r.totalXpEarned > 0 || r.assessments.some((a) => a.isCompleted)
      ).length;
      const participationPct =
        totalStudents > 0 ? Math.round((activeStudentsCount / totalStudents) * 1000) / 10 : 0;

      // XP BAB > 100
      const xpOver100Count = clsReports.filter((r) => r.totalXpEarned > 100).length;
      const xpOver100Pct =
        totalStudents > 0 ? Math.round((xpOver100Count / totalStudents) * 1000) / 10 : 0;

      const avgXp =
        totalStudents > 0
          ? Math.round(clsReports.reduce((sum, r) => sum + r.totalXpEarned, 0) / totalStudents)
          : 0;

      // Per-item completion stats
      const itemMap = new Map<
        string,
        {
          chapterId: string;
          title: string;
          order_index: number;
          isAssignment: boolean;
          completedCount: number;
        }
      >();

      clsReports.forEach((r) => {
        r.assessments.forEach((a) => {
          if (!itemMap.has(a.chapterId)) {
            const isAsg =
              a.isAssignment !== undefined
                ? a.isAssignment
                : a.type === 'assignment' || a.type === 'quiz';
            itemMap.set(a.chapterId, {
              chapterId: a.chapterId,
              title: a.title,
              order_index: a.order_index ?? 0,
              isAssignment: isAsg,
              completedCount: 0,
            });
          }
          const entry = itemMap.get(a.chapterId)!;
          if (a.isCompleted) {
            entry.completedCount += 1;
          }
        });
      });

      const itemStats: ItemStat[] = Array.from(itemMap.values())
        .sort((a, b) => a.order_index - b.order_index)
        .map((item) => ({
          chapterId: item.chapterId,
          title: item.title,
          isAssignment: item.isAssignment,
          completedCount: item.completedCount,
          totalStudents,
          percentage:
            totalStudents > 0 ? Math.round((item.completedCount / totalStudents) * 1000) / 10 : 0,
        }));

      const sortedReports = [...clsReports].sort((a, b) =>
        (a.studentName || '').localeCompare(b.studentName || '', 'id', { sensitivity: 'base' })
      );

      return {
        className,
        totalStudents,
        activeStudentsCount,
        participationPct,
        xpOver100Count,
        xpOver100Pct,
        avgXp,
        itemStats,
        reports: sortedReports,
      };
    });
  }, [reports]);

  if (!isOpen || !mounted) return null;

  const visibleSummaries =
    selectedClassFilter === 'ALL'
      ? classSummaries
      : classSummaries.filter((c) => c.className === selectedClassFilter);

  const toggleStudentList = (cls: string) => {
    setExpandedStudentLists((prev) => ({ ...prev, [cls]: !prev[cls] }));
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const modalContent = (
    <div
      id="bab-stats-portal-root"
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4 overflow-y-auto print:static print:block print:bg-white print:p-0"
    >
      {/* Print Stylesheet: A4 Portrait (1 Halaman Padat) */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              @page {
                size: A4 portrait;
                margin: 6mm 8mm 6mm 8mm;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                height: auto !important;
                overflow: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              body > *:not(#bab-stats-portal-root) {
                display: none !important;
              }
              #bab-stats-portal-root {
                display: block !important;
                position: static !important;
                width: 100% !important;
                background: #ffffff !important;
                padding: 0 !important;
              }
              .no-print {
                display: none !important;
              }
              .print-grid-2 {
                display: grid !important;
                grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                gap: 10px !important;
              }
            }
          `,
        }}
      />

      <div className="w-full max-w-6xl my-auto print:max-w-none print:my-0">
        <RetroWindow
          title={`STATISTIK LAPORAN HASIL BELAJAR • BAB ${babNumber}`}
          headerColor="navy"
          icon={<BarChart3 className="w-4 h-4 text-yellow-300" />}
          onClose={onClose}
          className="print:border-0 print:shadow-none"
        >
          <div className="space-y-4 print:space-y-2">
            {/* Print-Only Formal Header */}
            <div className="hidden print:block border-b-2 border-black pb-1.5 mb-2 text-center font-sans">
              <h1 className="text-sm font-black uppercase tracking-wide text-black">
                LAPORAN STATISTIK HASIL BELAJAR LMS
              </h1>
              <p className="text-[11px] font-bold text-zinc-700">
                {courseTitle} • {babTitle}
              </p>
              <p className="text-[10px] text-zinc-600">
                Guru Pengampu: {teacherName} | Tanggal Cetak: {todayFormatted}
              </p>
            </div>

            {/* Top Summary & Actions (Screen) */}
            <div className="no-print bg-[#f0fdfa] neo-border-sm p-3 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 font-mono text-xs">
              <div>
                <div className="text-[11px] font-bold text-teal-800 uppercase">{courseTitle}</div>
                <h2 className="text-sm sm:text-base font-black text-black">{babTitle}</h2>
                <p className="text-[11px] text-zinc-600 mt-0.5">
                  Data tersinkronisasi langsung dengan Cloud Firestore &amp; Log Keaktifan Siswa.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
                {classSummaries.length > 1 && (
                  <select
                    value={selectedClassFilter}
                    onChange={(e) => setSelectedClassFilter(e.target.value)}
                    className="p-2 neo-border-sm bg-white font-bold text-xs focus:outline-none"
                  >
                    <option value="ALL">Bandingkan Semua Kelas ({classSummaries.length})</option>
                    {classSummaries.map((c) => (
                      <option key={c.className} value={c.className}>
                        Khusus Kelas {c.className} ({c.totalStudents} Siswa)
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="px-3 py-2 bg-[#ffde59] hover:bg-yellow-400 neo-border-sm font-bold text-xs flex items-center gap-1.5 text-black shadow-xs"
                  title="Unduh / Cetak Statistik dalam format PDF ukuran A4"
                >
                  <Printer className="w-4 h-4" />
                  <span>Unduh PDF (A4)</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportBabReportToExcel(
                      reports,
                      courseTitle,
                      babTitle,
                      teacherName,
                      selectedClassFilter === 'ALL' ? 'Semua Kelas' : selectedClassFilter
                    )
                  }
                  className="px-3 py-2 bg-emerald-400 hover:bg-emerald-300 neo-border-sm font-bold text-xs flex items-center gap-1.5 text-black shadow-xs"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Unduh Excel</span>
                </button>
              </div>
            </div>

            {visibleSummaries.length === 0 ? (
              <div className="p-8 bg-white neo-border text-center font-mono text-xs text-zinc-500">
                Belum ada data peserta didik yang terdaftar pada mata pelajaran ini.
              </div>
            ) : (
              <div
                className={`grid gap-4 ${
                  visibleSummaries.length === 1
                    ? 'grid-cols-1'
                    : 'grid-cols-1 lg:grid-cols-2 print-grid-2'
                }`}
              >
                {visibleSummaries.map((cls) => {
                  const isExpanded = !!expandedStudentLists[cls.className];
                  return (
                    <div
                      key={cls.className}
                      className="bg-[#fcfbf9] neo-border p-4 space-y-4 flex flex-col justify-between print:p-2.5 print:space-y-2"
                    >
                      <div className="space-y-4 print:space-y-2">
                        {/* Class Header Banner */}
                        <div className="flex items-center justify-between gap-2 pb-2.5 border-b-2 border-black print:pb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="px-3 py-1 bg-[#2a4365] text-white neo-border-sm font-mono font-black text-sm print:px-2 print:py-0.5 print:text-xs">
                              {cls.className}
                            </span>
                            <span className="text-xs font-mono font-bold text-zinc-600 flex items-center gap-1 print:text-[10px]">
                              <Users className="w-3.5 h-3.5 text-[#008080]" />
                              {cls.totalStudents} Siswa
                            </span>
                          </div>
                          <span className="text-[11px] font-mono font-bold bg-amber-100 text-amber-950 px-2 py-0.5 neo-border-sm print:text-[10px]">
                            Rata-rata XP: {cls.avgXp}
                          </span>
                        </div>

                        {/* Key Metric Cards: Partisipasi LMS & Skor XP > 100 */}
                        <div className="grid grid-cols-2 gap-3 font-mono print:gap-2">
                          <div className="bg-white neo-border-sm p-3 space-y-1.5 print:p-1.5 print:space-y-0.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-600 print:text-[9px]">
                              <Activity className="w-3.5 h-3.5 text-blue-600 print:w-3 print:h-3" />
                              <span>PARTISIPASI DI LMS</span>
                            </div>
                            <div className="text-xl font-black text-blue-800 print:text-base">
                              {cls.participationPct.toFixed(1)}%
                            </div>
                            <div className="w-full h-2 bg-zinc-200 border border-black overflow-hidden print:h-1.5">
                              <div
                                className="h-full bg-blue-600 transition-all"
                                style={{ width: `${Math.min(100, cls.participationPct)}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-zinc-700 print:text-[9px]">
                              <strong>{cls.activeStudentsCount}</strong> dari {cls.totalStudents} siswa aktif
                            </p>
                          </div>

                          <div className="bg-[#fffbe6] neo-border-sm p-3 space-y-1.5 print:p-1.5 print:space-y-0.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 print:text-[9px]">
                              <Trophy className="w-3.5 h-3.5 text-amber-600 print:w-3 print:h-3" />
                              <span>SKOR XP BAB &gt; 100</span>
                            </div>
                            <div className="text-xl font-black text-amber-950 print:text-base">
                              {cls.xpOver100Count} Siswa
                            </div>
                            <div className="w-full h-2 bg-amber-200 border border-black overflow-hidden print:h-1.5">
                              <div
                                className="h-full bg-amber-500 transition-all"
                                style={{ width: `${Math.min(100, cls.xpOver100Pct)}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-amber-900 print:text-[9px]">
                              <strong>{cls.xpOver100Pct.toFixed(1)}%</strong> mencapai &gt; 100 XP
                            </p>
                          </div>
                        </div>

                        {/* Materi & Tugas Progress Bars (Tanpa angka rerata multitafsir) */}
                        <div className="bg-white neo-border-sm p-3 space-y-2.5 print:p-2 print:space-y-1.5">
                          <div className="flex items-center justify-between border-b border-zinc-200 pb-1.5 font-mono text-xs print:pb-1 print:text-[10px]">
                            <span className="font-black text-black flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5 text-[#008080] print:w-3 print:h-3" />
                              CAPAIAN MATERI &amp; TUGAS
                            </span>
                          </div>

                          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1 print:max-h-none print:overflow-visible print:pr-0 print:space-y-1.5">
                            {cls.itemStats.map((item) => (
                              <div key={item.chapterId} className="space-y-1 font-mono text-xs print:space-y-0.5 print:text-[10px]">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {item.isAssignment ? (
                                      <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0 print:w-3 print:h-3" />
                                    ) : (
                                      <BookOpen className="w-3.5 h-3.5 text-blue-700 shrink-0 print:w-3 print:h-3" />
                                    )}
                                    <span className="truncate font-bold text-zinc-900 print:whitespace-normal print:leading-tight" title={item.title}>
                                      {item.title}
                                    </span>
                                  </div>
                                  <span className="font-black text-black shrink-0">
                                    {item.percentage.toFixed(1)}%
                                  </span>
                                </div>
                                <div className="w-full h-2.5 bg-zinc-100 border border-black overflow-hidden print:h-1.5">
                                  <div
                                    className={`h-full transition-all ${
                                      item.isAssignment ? 'bg-emerald-500' : 'bg-[#008080]'
                                    }`}
                                    style={{ width: `${Math.min(100, item.percentage)}%` }}
                                  />
                                </div>
                                <div className="text-[10px] text-zinc-500 flex justify-between print:text-[8.5px] print:leading-none">
                                  <span>{item.isAssignment ? 'Tugas / Evaluasi' : 'Materi Ajar'}</span>
                                  <span>
                                    {item.completedCount} / {item.totalStudents} siswa selesai
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Expandable Student Detail Table (Screen only unless expanded) */}
                      <div className="pt-1 no-print">
                        <button
                          type="button"
                          onClick={() => toggleStudentList(cls.className)}
                          className="w-full py-2 px-3 bg-[#dfdbd2] hover:bg-[#d5d0c5] neo-border-sm font-mono font-bold text-xs flex items-center justify-between text-black transition-colors"
                        >
                          <span>Lihat Rincian Siswa ({cls.totalStudents})</span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {isExpanded && (
                          <div className="mt-2 max-h-60 overflow-y-auto neo-border-sm bg-white">
                            <table className="w-full text-left font-mono text-[11px]">
                              <thead className="bg-zinc-100 border-b border-black sticky top-0">
                                <tr>
                                  <th className="p-2">No</th>
                                  <th className="p-2">Nama Siswa</th>
                                  <th className="p-2 text-center">XP BAB</th>
                                  <th className="p-2 text-center">Nilai</th>
                                  <th className="p-2 text-center">P5</th>
                                </tr>
                              </thead>
                              <tbody>
                                {cls.reports.map((r, idx) => (
                                  <tr
                                    key={r.studentId}
                                    className={`border-b border-zinc-200 ${
                                      idx % 2 === 0 ? 'bg-white' : 'bg-zinc-50'
                                    }`}
                                  >
                                    <td className="p-2 text-zinc-500">{idx + 1}</td>
                                    <td className="p-2 font-bold text-black">{r.studentName}</td>
                                    <td className="p-2 text-center font-bold text-teal-800">
                                      {r.totalXpEarned}
                                    </td>
                                    <td className="p-2 text-center font-bold text-blue-800">
                                      {r.averageScore > 0 ? r.averageScore : '-'}
                                    </td>
                                    <td className="p-2 text-center font-bold">
                                      {r.overallProgress.code}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Halaman 2 (Print-Only): Lampiran Daftar Nama & Skor Akhir Siswa per Kelas */}
            {visibleSummaries.length > 0 && (
              <div
                className="hidden print:block pt-2"
                style={{ breakBefore: 'page', pageBreakBefore: 'always' }}
              >
                <div className="border-b-2 border-black pb-1.5 mb-2 text-center font-sans">
                  <h2 className="text-xs font-black uppercase tracking-wide text-black">
                    LAMPIRAN DAFTAR CAPAIAN &amp; SKOR AKHIR SISWA
                  </h2>
                  <p className="text-[10px] font-bold text-zinc-700">
                    {courseTitle} • {babTitle}
                  </p>
                </div>

                <div
                  className={
                    visibleSummaries.length === 1
                      ? 'grid grid-cols-1 gap-2'
                      : 'print-grid-2'
                  }
                >
                  {visibleSummaries.map((cls) => (
                    <div key={`print-roster-${cls.className}`} className="border border-black bg-white">
                      <div className="bg-[#2a4365] text-white px-2 py-1 font-mono font-black text-[10px] flex items-center justify-between border-b border-black">
                        <span>KELAS {cls.className}</span>
                        <span>{cls.totalStudents} Siswa</span>
                      </div>
                      <table className="w-full text-left font-mono text-[8.5px] leading-tight">
                        <thead className="bg-zinc-100 border-b border-black">
                          <tr>
                            <th className="py-1 px-1.5 w-6">No</th>
                            <th className="py-1 px-1.5">Nama Siswa</th>
                            <th className="py-1 px-1 text-center w-10">XP</th>
                            <th className="py-1 px-1 text-center w-10">Nilai</th>
                            <th className="py-1 px-1 text-center w-9">P5</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cls.reports.map((r, idx) => (
                            <tr
                              key={`print-row-${r.studentId}`}
                              className={`border-b border-zinc-200 ${
                                idx % 2 === 0 ? 'bg-white' : 'bg-zinc-50'
                              }`}
                            >
                              <td className="py-0.5 px-1.5 text-zinc-500">{idx + 1}</td>
                              <td className="py-0.5 px-1.5 font-bold text-black truncate max-w-[135px]">
                                {r.studentName}
                              </td>
                              <td className="py-0.5 px-1 text-center font-bold text-teal-800">
                                {r.totalXpEarned}
                              </td>
                              <td className="py-0.5 px-1 text-center font-bold text-blue-800">
                                {r.averageScore > 0 ? r.averageScore : '-'}
                              </td>
                              <td className="py-0.5 px-1 text-center font-bold">
                                {r.overallProgress.code}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="no-print flex justify-end pt-2 border-t-2 border-black">
              <RetroButton type="button" variant="white" size="sm" onClick={onClose} icon={<X className="w-4 h-4" />}>
                Tutup
              </RetroButton>
            </div>
          </div>
        </RetroWindow>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
