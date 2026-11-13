import * as XLSX from 'xlsx';
import { BabLearningReport } from '@/types';

/**
 * Helper to sanitize sheet names for Excel:
 * - Cannot exceed 31 characters
 * - Cannot contain invalid chars: \ / ? * [ ] :
 */
function sanitizeSheetName(name: string, fallback: string = 'Sheet'): string {
  const clean = name.replace(/[\\/?*\[\]:]/g, '_').trim();
  const truncated = clean.substring(0, 31).trim();
  return truncated.length > 0 ? truncated : fallback;
}

/**
 * Builds an Excel worksheet (aoa) for a given set of student reports and class name.
 */
function buildClassWorksheet(
  reports: BabLearningReport[],
  courseTitle: string,
  babTitle: string,
  className: string,
  teacherName: string,
  assessmentTitles: string[]
): XLSX.WorkSheet {
  const aoaData: (string | number)[][] = [
    ['REKAPITULASI CAPAIAN BELAJAR SISWA PER LINGKUP MATERI (BAB)'],
    ['DINAS PENDIDIKAN DAN KEBUDAYAAN'],
    [''],
    ['Mata Pelajaran', `: ${courseTitle}`],
    ['Lingkup Materi / BAB', `: ${babTitle}`],
    ['Kelas / Rombel', `: ${className}`],
    ['Guru Pengampu', `: ${teacherName}`],
    ['Tanggal Unduh', `: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`],
    [''],
  ];

  // Table header row
  const tableHeaders: string[] = [
    'No',
    'NISN / ID',
    'Nama Lengkap Siswa',
    'Kelas',
    'XP BAB',
    'Bintang BAB',
    ...assessmentTitles,
    'Rata-rata Nilai BAB (Skor Rapor)',
    'Status Progres (P5 Kurikulum Merdeka)',
    'Deskripsi / Catatan Apresiasi Guru'
  ];

  aoaData.push(tableHeaders);

  // Sort alphabetically by student name for clean school record keeping
  const sortedReports = [...reports].sort((a, b) =>
    (a.studentName || '').localeCompare(b.studentName || '', 'id', { sensitivity: 'base' })
  );

  // Student rows
  sortedReports.forEach((report, index) => {
    const row: (string | number)[] = [
      index + 1,
      report.studentId,
      report.studentName,
      report.studentClass || className,
      report.totalXpEarned,
      report.totalStarsEarned,
    ];

    // Fill each assessment score
    assessmentTitles.forEach((title) => {
      const match = report.assessments.find((a) => a.title === title);
      row.push(match && match.score !== undefined ? match.score : '-');
    });

    row.push(
      report.averageScore,
      `${report.overallProgress.code} (${report.overallProgress.label})`,
      report.teacherNotes || report.overallProgress.encouragement
    );

    aoaData.push(row);
  });

  // Summary / Statistics Rows
  if (sortedReports.length > 0) {
    aoaData.push(['']);
    const scores = sortedReports.map((r) => r.averageScore);
    const avgClass = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const highest = Math.max(...scores);
    const lowest = Math.min(...scores);

    aoaData.push([`Ringkasan Capaian (${className}):`]);
    aoaData.push(['Rata-rata Kelas', avgClass]);
    aoaData.push(['Nilai Rata-rata Tertinggi', highest]);
    aoaData.push(['Nilai Rata-rata Terendah', lowest]);
    aoaData.push(['Jumlah Peserta Didik', sortedReports.length]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoaData);

  // Set column widths
  ws['!cols'] = [
    { wch: 5 },  // No
    { wch: 16 }, // ID
    { wch: 30 }, // Nama
    { wch: 14 }, // Kelas
    { wch: 10 }, // XP
    { wch: 12 }, // Bintang
    ...assessmentTitles.map(() => ({ wch: 16 })),
    { wch: 24 }, // Rata-rata BAB
    { wch: 28 }, // P5 Status
    { wch: 55 }, // Catatan Apresiasi
  ];

  return ws;
}

/**
 * Generates and triggers download of an Excel (.xlsx) file containing
 * the class learning recap for a specific Chapter (BAB).
 *
 * When targetClass is 'Semua Kelas' and multiple classes exist,
 * separate worksheets are automatically generated for each class,
 * plus a consolidated sheet for all students.
 */
export function exportBabReportToExcel(
  reports: BabLearningReport[],
  courseTitle: string,
  babTitle: string,
  teacherName: string,
  targetClass: string = 'Semua Kelas'
) {
  if (!reports || reports.length === 0) {
    alert('Belum ada data nilai peserta didik untuk diekspor.');
    return;
  }

  const wb = XLSX.utils.book_new();

  // 1. Discover all unique assessment titles across all reports
  const assessmentTitleSet = new Set<string>();
  reports.forEach((r) => {
    r.assessments.forEach((a) => assessmentTitleSet.add(a.title));
  });
  const assessmentTitles = Array.from(assessmentTitleSet);

  // 2. Discover all unique classes in reports
  const classSet = new Set<string>();
  reports.forEach((r) => {
    const cls = (r.studentClass || '').trim();
    if (cls) classSet.add(cls);
  });
  const distinctClasses = Array.from(classSet).sort();

  const isAllClasses = targetClass === 'Semua Kelas' || targetClass === 'ALL' || !targetClass;

  if (isAllClasses && distinctClasses.length > 1) {
    // A. Consolidated sheet first
    const summarySheet = buildClassWorksheet(
      reports,
      courseTitle,
      babTitle,
      'Semua Kelas',
      teacherName,
      assessmentTitles
    );
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Rekap Semua Siswa');

    // B. Dedicated sheet for EACH class!
    const usedSheetNames = new Set<string>(['Rekap Semua Siswa']);
    distinctClasses.forEach((cls) => {
      const classReports = reports.filter((r) => (r.studentClass || '').trim() === cls);
      if (classReports.length > 0) {
        let sheetName = sanitizeSheetName(cls, 'Kelas');
        if (usedSheetNames.has(sheetName)) {
          sheetName = sanitizeSheetName(`${sheetName}_${classReports.length}`, 'Kelas');
        }
        usedSheetNames.add(sheetName);

        const classWs = buildClassWorksheet(
          classReports,
          courseTitle,
          babTitle,
          cls,
          teacherName,
          assessmentTitles
        );
        XLSX.utils.book_append_sheet(wb, classWs, sheetName);
      }
    });
  } else {
    // Single class requested or only 1 class exists in reports
    const effectiveClass = !isAllClasses
      ? targetClass
      : distinctClasses[0] || 'Semua Kelas';

    const filteredReports = !isAllClasses
      ? reports.filter((r) => (r.studentClass || '').trim() === targetClass.trim())
      : reports;

    const sheetName = sanitizeSheetName(effectiveClass, 'Rekap BAB');
    const ws = buildClassWorksheet(
      filteredReports.length > 0 ? filteredReports : reports,
      courseTitle,
      babTitle,
      effectiveClass,
      teacherName,
      assessmentTitles
    );
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  // 3. Generate filename and trigger download
  const cleanTitle = babTitle.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 25);
  const cleanClass = targetClass.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = isAllClasses && distinctClasses.length > 1
    ? `Rekap_BAB_${cleanTitle}_Per_Kelas.xlsx`
    : `Rekap_BAB_${cleanTitle}_${cleanClass}.xlsx`;

  XLSX.writeFile(wb, filename);
}
