import * as XLSX from 'xlsx';
import { BabLearningReport } from '@/types';

interface ExportColumn {
  chapterId: string;
  title: string;
  order_index: number;
  isAssignment: boolean;
}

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
 * Discovers and separates columns into Materi Ajar (XP) and Tugas/Evaluasi (Nilai).
 */
function discoverColumns(reports: BabLearningReport[]): {
  materialCols: ExportColumn[];
  assignmentCols: ExportColumn[];
} {
  const colMap = new Map<string, ExportColumn>();
  reports.forEach((r) => {
    r.assessments.forEach((a) => {
      if (!colMap.has(a.chapterId)) {
        const isAsg =
          a.isAssignment !== undefined
            ? a.isAssignment
            : a.type === 'assignment' || a.type === 'quiz';
        colMap.set(a.chapterId, {
          chapterId: a.chapterId,
          title: a.title,
          order_index: a.order_index ?? 0,
          isAssignment: isAsg,
        });
      }
    });
  });

  const allCols = Array.from(colMap.values()).sort((a, b) => a.order_index - b.order_index);
  return {
    materialCols: allCols.filter((c) => !c.isAssignment),
    assignmentCols: allCols.filter((c) => c.isAssignment),
  };
}

/**
 * Builds an Excel worksheet (aoa) for a given set of student reports and class name
 * with Merge & Center grouped headers separating Materi Ajar (XP) and Tugas (Nilai).
 */
function buildClassWorksheet(
  reports: BabLearningReport[],
  courseTitle: string,
  babTitle: string,
  className: string,
  teacherName: string,
  materialCols: ExportColumn[],
  assignmentCols: ExportColumn[]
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

  const groupHeaderRowIdx = aoaData.length; // Row index for top grouped header
  const subHeaderRowIdx = groupHeaderRowIdx + 1;

  // Build 2-row headers
  const leftFixedHeaders = ['No', 'NISN / ID', 'Nama Lengkap Siswa', 'Kelas', 'XP BAB', 'Bintang BAB'];
  const rightFixedHeaders = [
    'Rata-rata Nilai BAB (Skor Rapor)',
    'Status Progres (P5 Kurikulum Merdeka)',
    'Deskripsi / Catatan Apresiasi Guru',
  ];

  const groupHeaderRow: string[] = [...leftFixedHeaders];
  const subHeaderRow: string[] = leftFixedHeaders.map(() => '');

  const matStartCol = groupHeaderRow.length;
  if (materialCols.length > 0) {
    materialCols.forEach((col, i) => {
      groupHeaderRow.push(i === 0 ? 'MATERI AJAR (SKOR XP)' : '');
      subHeaderRow.push(col.title);
    });
  }
  const matEndCol = groupHeaderRow.length - 1;

  const asgStartCol = groupHeaderRow.length;
  if (assignmentCols.length > 0) {
    assignmentCols.forEach((col, i) => {
      groupHeaderRow.push(i === 0 ? 'NILAI TUGAS & EVALUASI' : '');
      subHeaderRow.push(col.title);
    });
  }
  const asgEndCol = groupHeaderRow.length - 1;

  const rightStartCol = groupHeaderRow.length;
  rightFixedHeaders.forEach((h) => {
    groupHeaderRow.push(h);
    subHeaderRow.push('');
  });

  aoaData.push(groupHeaderRow);
  aoaData.push(subHeaderRow);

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

    // Materi Ajar columns -> tampilkan skor XP (bukan 100)
    materialCols.forEach((col) => {
      const match = report.assessments.find((a) => a.chapterId === col.chapterId);
      const xpVal = match ? (match.xpEarned !== undefined ? match.xpEarned : match.isCompleted ? match.score : 0) : 0;
      row.push(xpVal);
    });

    // Tugas & Evaluasi columns -> tampilkan Nilai (0-100 atau '-')
    assignmentCols.forEach((col) => {
      const match = report.assessments.find((a) => a.chapterId === col.chapterId);
      if (match && (match.isCompleted || match.score > 0)) {
        row.push(match.score);
      } else {
        row.push('-');
      }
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

  // Configure Merge & Center ranges
  const merges: XLSX.Range[] = [];

  // Vertical merges for left fixed headers
  for (let c = 0; c < leftFixedHeaders.length; c++) {
    merges.push({ s: { r: groupHeaderRowIdx, c }, e: { r: subHeaderRowIdx, c } });
  }

  // Horizontal Merge & Center for Materi Ajar group
  if (materialCols.length > 1) {
    merges.push({
      s: { r: groupHeaderRowIdx, c: matStartCol },
      e: { r: groupHeaderRowIdx, c: matEndCol },
    });
  }

  // Horizontal Merge & Center for Nilai Tugas & Evaluasi group
  if (assignmentCols.length > 1) {
    merges.push({
      s: { r: groupHeaderRowIdx, c: asgStartCol },
      e: { r: groupHeaderRowIdx, c: asgEndCol },
    });
  }

  // Vertical merges for right fixed headers
  for (let i = 0; i < rightFixedHeaders.length; i++) {
    const c = rightStartCol + i;
    merges.push({ s: { r: groupHeaderRowIdx, c }, e: { r: subHeaderRowIdx, c } });
  }

  ws['!merges'] = merges;

  // Apply center alignment metadata on header cells
  for (let r = groupHeaderRowIdx; r <= subHeaderRowIdx; r++) {
    for (let c = 0; c < groupHeaderRow.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (ws[cellRef]) {
        ws[cellRef].s = {
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          font: { bold: true },
        };
      }
    }
  }

  // Set column widths
  ws['!cols'] = [
    { wch: 5 },  // No
    { wch: 16 }, // ID
    { wch: 30 }, // Nama
    { wch: 14 }, // Kelas
    { wch: 10 }, // XP
    { wch: 12 }, // Bintang
    ...materialCols.map(() => ({ wch: 22 })),
    ...assignmentCols.map(() => ({ wch: 22 })),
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

  // 1. Discover and group columns into Materi Ajar (XP) and Tugas/Evaluasi (Nilai)
  const { materialCols, assignmentCols } = discoverColumns(reports);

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
      materialCols,
      assignmentCols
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
          materialCols,
          assignmentCols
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
      materialCols,
      assignmentCols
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
