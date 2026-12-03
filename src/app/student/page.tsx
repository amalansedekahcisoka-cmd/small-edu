'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DataProvider } from '@/lib/data/dataProvider';
import { checkSequentialAccess, getChapterScheduleStatus } from '@/lib/engine/sequential';
import { User, Course, Chapter, UserCourseProgress, BabLearningReport } from '@/types';
import { BabReportPdfModal } from '@/components/report/BabReportPdfModal';
import { RetroWindow } from '@/components/ui/RetroWindow';
import { RetroButton } from '@/components/ui/RetroButton';
import { RetroBadge } from '@/components/ui/RetroBadge';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import {
  BookOpen,
  CheckCircle2,
  Lock,
  Play,
  FileText,
  HelpCircle,
  UploadCloud,
  Star,
  ArrowRight,
  Sparkles,
  AlertTriangle,
  File,
  Link as LinkIcon,
  Calendar,
  Clock,
  AlertCircle,
  Printer,
  Plus,
  UserPlus,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Check,
} from 'lucide-react';

export default function StudentDashboard() {
  const router = useRouter();
  const { user: authUser, isAuthorized, isLoading: isAuthLoading } = useAuthGuard({
    allowedRoles: ['student', 'admin', 'teacher'],
  });
  const [user, setUser] = useState<User | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [progress, setProgress] = useState<UserCourseProgress | null>(null);

  const [availableCourses, setAvailableCourses] = useState<Course[]>([]);
  const [selectedBabReport, setSelectedBabReport] = useState<BabLearningReport | null>(null);
  const selectedCourseIdRef = React.useRef<string | null>(null);

  // State Modal Gabung Kelas Lain dengan Kode
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [joinInputCode, setJoinInputCode] = useState('');
  const [inspectingJoin, setInspectingJoin] = useState(false);
  const [joinCoursePreview, setJoinCoursePreview] = useState<Course | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinSuccessMsg, setJoinSuccessMsg] = useState<string | null>(null);
  const [isSubmittingJoin, setIsSubmittingJoin] = useState(false);

  // State Accordion / Collapsible untuk Guru Pengampu & BAB
  const [collapsedTeachers, setCollapsedTeachers] = useState<Record<string, boolean>>({});
  const [collapsedBabs, setCollapsedBabs] = useState<Record<string, boolean>>({});

  const toggleTeacherCollapse = (teacherName: string) => {
    setCollapsedTeachers((prev) => ({
      ...prev,
      [teacherName]: prev[teacherName] !== undefined ? !prev[teacherName] : false,
    }));
  };

  const toggleBabCollapse = (courseId: string, babNumber: number) => {
    const key = `${courseId}-${babNumber}`;
    setCollapsedBabs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Pengelompokan Guru & Pemindaian Tugas Belum Selesai Lintas Mata Pelajaran
  const teacherCourseGroups = useMemo(() => {
    if (!user || availableCourses.length === 0) return [];

    const teacherMap = new Map<
      string,
      {
        course: Course;
        tasks: {
          id: string;
          chapterTitle: string;
          babNumber: number;
          babTitle: string;
          type: string;
          isAssignment: boolean;
          isOverdue: boolean;
          deadlineFormatted?: string;
          isRemedial: boolean;
          remedialScore?: number;
          passingGrade?: number;
          isPendingGrading: boolean;
        }[];
        isCompletedAll: boolean;
      }[]
    >();

    availableCourses.forEach((c) => {
      const cChapters = DataProvider.getChapters(c.id);
      const cProgress = DataProvider.getUserProgress(user.id, c.id);
      const teacher = (c.teacherName || 'Guru Pengampu').trim();

      const courseTasks: any[] = [];
      let allDone = true;

      cChapters.forEach((ch) => {
        if (ch.isFrozen) return;
        const chProg = cProgress?.chapters?.[ch.id];
        const isDone = !!chProg?.is_completed;
        const isWaitingGrading = chProg?.status === 'waiting_grading';
        const isRemedial = !!chProg?.remedialAllowed;

        if (!isDone || isWaitingGrading || isRemedial) {
          allDone = false;
          // Cek apakah bab ini bisa diakses saat ini
          const seq = checkSequentialAccess(ch, cChapters, cProgress);
          if (seq.canAccess || isRemedial || isWaitingGrading) {
            const sched = getChapterScheduleStatus(ch);
            const isAssignment =
              ch.type === 'assignment' || ch.type === 'quiz' || ch.itemCategory === 'assignment';

            courseTasks.push({
              id: ch.id,
              chapterTitle: ch.title,
              babNumber: ch.babNumber || 1,
              babTitle: ch.babTitle || `BAB ${ch.babNumber || 1}`,
              type: ch.type,
              isAssignment,
              isOverdue: sched.isOverdue,
              deadlineFormatted: sched.hasSchedule ? sched.endDateFormatted : undefined,
              isRemedial,
              remedialScore: chProg?.score,
              passingGrade: ch.passing_grade || 75,
              isPendingGrading: isWaitingGrading,
            });
          }
        }
      });

      if (!teacherMap.has(teacher)) {
        teacherMap.set(teacher, []);
      }
      teacherMap.get(teacher)!.push({
        course: c,
        tasks: courseTasks,
        isCompletedAll: allDone && cChapters.length > 0,
      });
    });

    return Array.from(teacherMap.entries()).map(([teacherName, courses]) => {
      const totalTasks = courses.reduce((sum, item) => sum + item.tasks.length, 0);
      return {
        teacherName,
        courses,
        totalTasks,
      };
    });
  }, [user, availableCourses]);

  const totalAllPendingTasks = useMemo(() => {
    return teacherCourseGroups.reduce((sum, tg) => sum + tg.totalTasks, 0);
  }, [teacherCourseGroups]);

  const loadDashboard = async () => {
    let currentUser = DataProvider.getCurrentUser();
    if (!currentUser) return;

    // Guru diarahkan kembali ke panel guru jika mengakses halaman siswa
    if (currentUser.role === 'teacher') {
      router.replace('/teacher');
      return;
    }

    // Redirect jika wajib ganti password
    if (currentUser.mustChangePassword) {
      router.push('/auth/change-password');
      return;
    }

    // Ambil daftar kursus & bab terbaru dari Cloud Firestore & cache lokal
    const allCourses = await DataProvider.getCoursesAsync();
    await DataProvider.getChaptersAsync();

    // Selaraskan poin keaktifan dengan skor penilaian terbaru dari guru
    DataProvider.syncUserActivityPoints(currentUser.id);
    currentUser = DataProvider.getCurrentUser();
    if (!currentUser) return;
    setUser(currentUser);

    // Filter course berdasarkan kelas siswa ATAU yang terdaftar di enrolledCourses siswa
    const studentClass = currentUser.gradeClass || '';
    const enrolledMap = new Map((currentUser.enrolledCourses || []).map((e) => [e.courseId, e.status]));

    const normalizeClass = (s: string) =>
      s
        .toLowerCase()
        .replace(/^kelas\s*/i, '')
        .replace(/[\s\-_]+/g, '')
        .replace(/^10/, 'x')
        .replace(/^11/, 'xi')
        .replace(/^12/, 'xii');

    const myCourses = allCourses.filter((c) => {
      // Jika siswa secara eksplisit mendaftar via join code
      if (enrolledMap.has(c.id)) return true;

      // Jalur didaftarkan admin berdasarkan kelas
      if (!c.targetClasses || c.targetClasses.length === 0 || c.targetClasses.includes('ALL')) return true;
      if (!studentClass) return true;
      const normStudent = normalizeClass(studentClass);
      return c.targetClasses.some(
        (tc) =>
          tc === 'ALL' ||
          normalizeClass(tc) === normStudent ||
          tc.toLowerCase().trim() === studentClass.toLowerCase().trim()
      );
    });

    setAvailableCourses(myCourses);

    // Gunakan course yang sedang aktif dari ref, atau pilih yang pertama
    const currentCourseId = selectedCourseIdRef.current || course?.id;
    let primaryCourse = myCourses.find((c) => c.id === currentCourseId) || null;
    if (!primaryCourse && myCourses.length > 0) {
      primaryCourse = myCourses[0];
    }
    if (primaryCourse) {
      selectedCourseIdRef.current = primaryCourse.id;
    }
    setCourse(primaryCourse);

    if (primaryCourse) {
      const chs = await DataProvider.getChaptersAsync(primaryCourse.id);
      setChapters(chs);
      const prog = DataProvider.getUserProgress(currentUser.id, primaryCourse.id);
      setProgress(prog);

      DataProvider.getUserProgressAsync(currentUser.id, primaryCourse.id).then((asyncP) => {
        if (asyncP) setProgress(asyncP);
      }).catch(() => {});

      // Audit otomatis kedaluwarsa & catat ke catatan guru jika ada materi terlewat
      DataProvider.checkAndLogOverdueDeadlines(currentUser.id, currentUser.name, currentUser.gradeClass);
    } else {
      setChapters([]);
      setProgress(null);
    }
  };

  const handleSelectCourse = async (selectedCourse: Course) => {
    if (!user) return;
    selectedCourseIdRef.current = selectedCourse.id;
    setCourse(selectedCourse);
    const chs = await DataProvider.getChaptersAsync(selectedCourse.id);
    setChapters(chs);
    const prog = DataProvider.getUserProgress(user.id, selectedCourse.id);
    setProgress(prog);
  };

  useEffect(() => {
    loadDashboard();
    DataProvider.syncWithServer().then(() => {
      loadDashboard();
    }).catch(console.error);

    // Auto refresh hemat daya (60 detik)
    const interval = setInterval(loadDashboard, 60000);

    // Refresh otomatis begitu siswa kembali membuka tab browser
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadDashboard();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  if (isAuthLoading || !isAuthorized || !user) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center font-mono text-sm font-bold text-zinc-600 gap-2">
        <div className="w-8 h-8 border-4 border-[#008080] border-t-transparent animate-spin"></div>
        <span>Memverifikasi sesi siswa...</span>
      </div>
    );
  }

  // Jika tidak ada course untuk kelas ini
  if (availableCourses.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-6">
        <div className="w-16 h-16 bg-[#ffde59] neo-border neo-shadow flex items-center justify-center text-3xl mx-auto">
          📚
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-black font-mono">Belum Ada Materi untuk Kelas Anda</h2>
          <p className="text-sm font-mono text-zinc-600 max-w-md mx-auto leading-relaxed">
            Halo, <strong>{user.name}</strong>! Anda terdaftar di kelas <strong>{user.gradeClass || '-'}</strong>.
            Jika Guru mata pelajaran Anda sudah memberikan <strong>Kode Pembelajaran</strong>, silakan masukkan kodenya di bawah ini untuk bergabung ke kelas.
          </p>
        </div>

        {/* Tombol Utama Gabung Kelas */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <RetroButton
            variant="yellow"
            size="lg"
            icon={<Plus className="w-5 h-5" />}
            onClick={() => {
              setJoinInputCode('');
              setJoinCoursePreview(null);
              setJoinError(null);
              setJoinSuccessMsg(null);
              setIsJoinModalOpen(true);
            }}
          >
            + Gabung Kelas dengan Kode Guru
          </RetroButton>
        </div>

        <div className="p-4 bg-white neo-border font-mono text-xs text-zinc-500 max-w-lg mx-auto">
          💡 <strong>Tips:</strong> Minta 6 digit kode pembelajaran (contoh: <code>BAH-296</code>) kepada Guru Anda agar mata pelajaran langsung muncul di akun Anda.
        </div>

        {/* MODAL GABUNG KELAS TETAP BISA DIBUKA DISINI */}
        {isJoinModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs text-left">
            <div className="w-full max-w-md animate-in fade-in zoom-in-95 duration-150">
              <RetroWindow
                title="GABUNG KELAS DENGAN KODE GURU"
                headerColor="teal"
                icon={<Plus className="w-4 h-4 text-white" />}
                onClose={() => setIsJoinModalOpen(false)}
              >
                <div className="p-4 space-y-4 font-mono">
                  <div className="bg-[#f0fdfa] p-3 neo-border-sm text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-[#008080]">
                      <Sparkles className="w-4 h-4" />
                      <span>Masukkan Kode Guru Pengampu</span>
                    </div>
                    <p className="text-zinc-600">
                      Ketik kode yang diberikan oleh Guru Anda (misal: <strong>BAH-296</strong>).
                    </p>
                  </div>

                  {joinSuccessMsg ? (
                    <div className="p-4 bg-emerald-50 neo-border-sm border-emerald-600 text-xs text-emerald-950 space-y-3">
                      <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>Permintaan Terkirim!</span>
                      </div>
                      <p>{joinSuccessMsg}</p>
                      <RetroButton
                        type="button"
                        variant="teal"
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setIsJoinModalOpen(false);
                          loadDashboard();
                        }}
                      >
                        Oke, Mengerti
                      </RetroButton>
                    </div>
                  ) : (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!joinCoursePreview || !user) return;
                        setIsSubmittingJoin(true);
                        setJoinError(null);
                        try {
                          const res = await DataProvider.requestJoinOtherCourse(user.id, joinCoursePreview);
                          if (res.success) {
                            setJoinSuccessMsg(
                              `Permintaan bergabung ke kelas "${joinCoursePreview.title}" berhasil dikirim. Beritahukan ${joinCoursePreview.teacherName} untuk menyetujui akun Anda.`
                            );
                            await loadDashboard();
                          } else {
                            setJoinError(res.message);
                          }
                        } catch (err: any) {
                          console.error('Error joining course:', err);
                          setJoinError('Terjadi kesalahan sistem saat mengirim permintaan.');
                        } finally {
                          setIsSubmittingJoin(false);
                        }
                      }}
                      className="space-y-4"
                    >
                      {joinError && (
                        <div className="p-2.5 bg-red-50 neo-border-sm border-red-500 text-xs text-red-700">
                          {joinError}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-zinc-700 mb-1">
                          KODE PEMBELAJARAN GURU:
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={10}
                          placeholder="Contoh: BAH-296"
                          value={joinInputCode}
                          onChange={async (e) => {
                            const val = e.target.value.toUpperCase();
                            setJoinInputCode(val);
                            setJoinError(null);
                            if (val.trim().length >= 3) {
                              setInspectingJoin(true);
                              try {
                                const found = await DataProvider.getCourseByJoinCode(val.trim());
                                setJoinCoursePreview(found);
                                if (!found) {
                                  setJoinError(`Kode "${val.trim()}" tidak ditemukan.`);
                                }
                              } catch {
                                setJoinError('Gagal memeriksa kode.');
                              } finally {
                                setInspectingJoin(false);
                              }
                            } else {
                              setJoinCoursePreview(null);
                            }
                          }}
                          className="w-full p-2.5 neo-border-sm font-mono font-bold text-sm tracking-widest text-center uppercase bg-white focus:bg-[#f0fdfa] focus:border-[#008080] focus:outline-none"
                        />
                      </div>

                      {/* Preview Course */}
                      {joinCoursePreview && (
                        <div className="p-3 bg-white neo-border-sm border-emerald-600 text-xs space-y-1 animate-in fade-in duration-150">
                          <div className="flex items-center gap-1.5 font-bold text-emerald-800 text-sm">
                            <BookOpen className="w-4 h-4 shrink-0 text-emerald-600" />
                            <span>{joinCoursePreview.title}</span>
                          </div>
                          <div className="text-zinc-600 text-[11px] pl-5">
                            Mata Pelajaran: <strong>{joinCoursePreview.subject}</strong> ({joinCoursePreview.gradeLevel || 'Kelas X'})
                          </div>
                          <div className="text-zinc-600 text-[11px] pl-5">
                            Guru Pengampu: <strong>{joinCoursePreview.teacherName}</strong>
                          </div>
                        </div>
                      )}

                      <div className="pt-2 flex items-center justify-end gap-2 border-t-2 border-black">
                        <RetroButton
                          type="button"
                          variant="white"
                          size="sm"
                          onClick={() => setIsJoinModalOpen(false)}
                        >
                          Batal
                        </RetroButton>
                        <RetroButton
                          type="submit"
                          variant="teal"
                          size="sm"
                          disabled={isSubmittingJoin || !joinCoursePreview}
                        >
                          {isSubmittingJoin ? 'Mengirim...' : 'Kirim Permintaan'}
                        </RetroButton>
                      </div>
                    </form>
                  )}
                </div>
              </RetroWindow>
            </div>
          </div>
        )}
      </div>
    );
  }



  const completedChaptersCount = Object.values(progress?.chapters || {}).filter(
    (c) => c.is_completed
  ).length;

  const totalChaptersCount = chapters.length;
  const progressPercentage =
    totalChaptersCount > 0
      ? Math.round((completedChaptersCount / totalChaptersCount) * 100)
      : 0;

  const currentStarSettings = course
    ? DataProvider.getCourseStarSettings(course.id)
    : DataProvider.getCourseStarSettings();
  const xpPerStar = currentStarSettings.xpPerStar || 100;
  const currentXpInCycle = (user.activityPoints || 0) % xpPerStar;
  const xpPercentInCycle = Math.min(100, Math.round((currentXpInCycle / xpPerStar) * 100));
  const xpNeededForNextStar = Math.max(0, xpPerStar - currentXpInCycle);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Welcome Banner */}
      <div className="bg-[#008080] text-white neo-border neo-shadow-lg p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold uppercase bg-black text-[#79f2c0] px-2 py-0.5">
              RUANG BELAJAR SISWA
            </span>
            <span className="text-xs font-mono font-bold text-teal-100">{user.gradeClass}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            Selamat Datang, {user.name}!
          </h1>
        </div>

        {/* Quick Stats Pill with XP Progress Bar */}
        <div className="flex items-center gap-3 bg-white neo-border-sm p-3 neo-shadow-sm text-black">
          <div className="text-center px-3 border-r-2 border-black">
            <div className="text-xs font-mono text-zinc-600">BINTANG</div>
            <div className="text-xl font-black flex items-center justify-center gap-1 text-amber-500">
              <Star className="w-4 h-4 fill-amber-400" />
              {user.starsCount || 0}
            </div>
          </div>

          <div className="text-center px-3 border-r-2 border-black min-w-[120px]">
            <div className="text-xs font-mono text-zinc-600 flex items-center justify-center gap-1">
              <Sparkles className="w-3 h-3 text-[#008080]" />
              <span>KEAKTIFAN</span>
            </div>
            <div className="text-sm font-black text-[#008080]">
              {user.activityPoints || 0} XP
            </div>
            <div className="w-full bg-zinc-200 h-1.5 mt-1 border border-black/40 overflow-hidden">
              <div
                className="bg-[#008080] h-full transition-all duration-500"
                style={{ width: `${xpPercentInCycle}%` }}
              />
            </div>
            <div className="text-[9px] font-mono text-zinc-500 mt-0.5">
              {currentXpInCycle}/{xpPerStar} XP ke ⭐ berikutnya
            </div>
          </div>

          <div className="text-center px-3">
            <div className="text-xs font-mono text-zinc-600">PROGRES KURSUS</div>
            <div className="text-xl font-black text-black">
              {progressPercentage}%
            </div>
          </div>
        </div>
      </div>

      {/* ── PANEL AGENDA TUGAS & FOKUS BELAJAR SISWA (SEMUA MAPEL & GURU) ── */}
      {availableCourses.length > 0 && (
        <RetroWindow
          title="AGENDA BELAJAR: TUGAS & MATERI MENUNGGU PENGERJAAN"
          headerColor="mustard"
          icon={<ClipboardList className="w-4 h-4 text-black" />}
        >
          <div className="space-y-4">
            {/* Header Deskripsi Ringkas & Counter */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b-2 border-black font-mono text-xs">
              <div>
                <p className="font-bold text-black text-sm">
                  Daftar Tugas Belum Selesai (Lintas Mata Pelajaran)
                </p>
                <p className="text-[11px] text-zinc-600 font-sans">
                  Selesaikan tugas yang sudah terbuka di bawah ini agar materi berikutnya dapat dibuka.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-1 neo-border-sm font-bold text-xs ${
                    totalAllPendingTasks > 0
                      ? 'bg-[#ff7675] text-white animate-pulse'
                      : 'bg-[#79f2c0] text-emerald-950'
                  }`}
                >
                  {totalAllPendingTasks > 0
                    ? `⚠️ ${totalAllPendingTasks} Tugas Menunggu`
                    : '✓ Semua Tugas Tuntas'}
                </span>
              </div>
            </div>

            {/* Jika 100% semua mapel telah tuntas */}
            {totalAllPendingTasks === 0 ? (
              <div className="p-4 bg-[#f0fdf4] neo-border-sm flex items-center gap-3 font-mono text-xs text-emerald-950">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="font-bold text-sm">Luar Biasa! Semua Tugas Telah Kamu Selesaikan</p>
                  <p className="text-zinc-600 text-[11px] font-sans">
                    Tidak ada tugas atau kuis yang tertunda dari seluruh mata pelajaran yang kamu ikuti saat ini.
                  </p>
                </div>
              </div>
            ) : (
              /* Daftar Kelompok Guru (Mendukung 1 Guru Mengampu Banyak Mapel dengan Collapsible) */
              <div className="space-y-3">
                {teacherCourseGroups.map((tg) => {
                  const isCollapsed =
                    collapsedTeachers[tg.teacherName] !== undefined
                      ? collapsedTeachers[tg.teacherName]
                      : tg.totalTasks === 0;

                  return (
                    <div key={tg.teacherName} className="neo-border-sm bg-white overflow-hidden">
                      {/* Teacher Collapsible Bar */}
                      <button
                        type="button"
                        onClick={() => toggleTeacherCollapse(tg.teacherName)}
                        className="w-full p-2.5 bg-[#dfdbd2] hover:bg-[#d5d0c5] border-b-2 border-black flex items-center justify-between gap-2 text-left transition-colors font-mono"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-black text-xs sm:text-sm">
                            👨‍🏫 Guru Pengampu: <u>{tg.teacherName}</u>
                          </span>
                          <span className="text-[10px] bg-white px-1.5 py-0.5 neo-border-sm text-zinc-700 font-bold">
                            {tg.courses.length} Mapel Diajar
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 neo-border-sm ${
                              tg.totalTasks > 0
                                ? 'bg-amber-300 text-amber-950'
                                : 'bg-emerald-200 text-emerald-950'
                            }`}
                          >
                            {tg.totalTasks > 0 ? `${tg.totalTasks} Tugas Menunggu` : 'Tuntas ✓'}
                          </span>
                          {isCollapsed ? (
                            <ChevronDown className="w-4 h-4 text-black" />
                          ) : (
                            <ChevronUp className="w-4 h-4 text-black" />
                          )}
                        </div>
                      </button>

                      {/* Konten Daftar Mapel & Tugas Guru Ini */}
                      {!isCollapsed && (
                        <div className="p-3 space-y-3 bg-[#faf9f5]">
                          {tg.courses.map(({ course: c, tasks, isCompletedAll }) => (
                            <div
                              key={c.id}
                              className="bg-white neo-border-sm p-3 space-y-2 font-mono text-xs"
                            >
                              {/* Header Mapel */}
                              <div className="flex items-center justify-between flex-wrap gap-2 pb-1.5 border-b border-zinc-200">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-xs uppercase px-2 py-0.5 bg-[#008080] text-white">
                                    {c.subject || 'MAPEL'}
                                  </span>
                                  <span className="font-black text-black text-xs sm:text-sm">
                                    {c.title}
                                  </span>
                                </div>
                                {isCompletedAll && (
                                  <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 neo-border-sm flex items-center gap-1">
                                    <Check className="w-3 h-3" /> Mapel Tuntas
                                  </span>
                                )}
                              </div>

                              {/* Daftar Tugas pada Mapel Ini */}
                              {tasks.length === 0 ? (
                                <p className="text-[11px] text-zinc-500 font-sans italic py-1">
                                  ✓ Tidak ada tugas tertunda pada mata pelajaran ini.
                                </p>
                              ) : (
                                <div className="space-y-1.5 pt-1">
                                  {tasks.map((task) => (
                                    <div
                                      key={task.id}
                                      className="p-2.5 bg-[#fffde6] neo-border-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5"
                                    >
                                      <div className="space-y-1 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-[10px] font-bold px-1.5 py-0.5 bg-black text-white">
                                            {task.babTitle}
                                          </span>
                                          {task.isOverdue && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-red-600 text-white animate-pulse">
                                              TERLEWAT DEADLINE
                                            </span>
                                          )}
                                          {task.deadlineFormatted && !task.isOverdue && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-amber-200 text-amber-950 flex items-center gap-1">
                                              <Clock className="w-3 h-3 text-amber-800" />
                                              Batas: {task.deadlineFormatted}
                                            </span>
                                          )}
                                          {task.isRemedial && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-blue-600 text-white">
                                              REMEDIAL DIPERLUKAN (Skor: {task.remedialScore} / Target: {task.passingGrade})
                                            </span>
                                          )}
                                          {task.isPendingGrading && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-purple-200 text-purple-900">
                                              MENUNGGU KOREKSI GURU
                                            </span>
                                          )}
                                        </div>

                                        <p className="font-bold text-xs sm:text-sm text-black">
                                          {task.chapterTitle}
                                        </p>
                                      </div>

                                      <div className="shrink-0 self-end sm:self-center">
                                        <Link
                                          href={`/student/course/${c.id}/chapter/${task.id}`}
                                          className="px-3 py-1.5 bg-[#ffde59] hover:bg-yellow-400 neo-border-sm font-bold text-xs flex items-center gap-1 text-black shadow-xs transition-colors whitespace-nowrap"
                                        >
                                          <span>{task.isRemedial ? 'Ujian Remedial' : 'Kerjakan Tugas'}</span>
                                          <ArrowRight className="w-3.5 h-3.5" />
                                        </Link>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </RetroWindow>
      )}

      {/* Multi-Course Selector & Tombol Gabung Kelas Baru */}
      <div className="space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="font-mono text-xs font-bold text-zinc-600 uppercase">
            📚 Mata Pelajaran Anda ({availableCourses.length} Kursus):
          </div>
          <button
            onClick={() => {
              setJoinInputCode('');
              setJoinCoursePreview(null);
              setJoinError(null);
              setJoinSuccessMsg(null);
              setIsJoinModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-bold bg-[#ffde59] text-black neo-border-sm hover:bg-yellow-400 transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Gabung Kelas / Mapel Baru</span>
          </button>
        </div>

        {availableCourses.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {availableCourses.map((c) => {
              const enrolledStatus = user?.enrolledCourses?.find((e) => e.courseId === c.id)?.status;
              const isPending = enrolledStatus === 'pending';

              return (
                <button
                  key={c.id}
                  onClick={() => handleSelectCourse(c)}
                  className={`px-3 py-2 neo-border-sm font-mono text-xs font-bold transition-all flex items-center gap-1.5 ${
                    course?.id === c.id
                      ? 'bg-[#008080] text-white neo-shadow-sm'
                      : 'bg-white text-black hover:bg-zinc-100'
                  }`}
                >
                  <span>{c.subject} — {c.title}</span>
                  {isPending && (
                    <span className="bg-amber-400 text-black text-[9px] px-1 py-0.5 font-bold uppercase">
                      ⏳ Menunggu Guru
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Course Path View */}
      {course && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols: The Sequential Learning Map */}
        <div className="lg:col-span-2 space-y-6">
          <RetroWindow
            title={`PETA JALUR BELAJAR: ${course.title.toUpperCase()}`}
            headerColor="navy"
            icon={<BookOpen className="w-4 h-4 text-yellow-300" />}
          >

            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b-2 border-black font-mono text-xs">
                <span>Pengampu: <strong>{course.teacherName}</strong></span>
                <span>Target Capaian Pembelajaran: <strong>75 Poin</strong></span>
              </div>

              {/* Notice jika kursus ini berstatus pending approval guru */}
              {user?.enrolledCourses?.find((e) => e.courseId === course.id)?.status === 'pending' && (
                <div className="p-4 bg-amber-50 neo-border border-amber-600 font-mono text-xs space-y-2 text-amber-950">
                  <div className="flex items-center gap-2 font-bold text-amber-900">
                    <span className="text-base">⏳</span>
                    <span>MENUNGGU PERSETUJUAN DARI {course.teacherName.toUpperCase()}</span>
                  </div>
                  <p className="leading-relaxed">
                    Permintaan Anda untuk bergabung ke mata pelajaran <strong>{course.title}</strong> telah terkirim. Seluruh materi pembahasan dan tugas akan terbuka otomatis setelah Bpk/Ibu Guru menyetujui permintaan Anda.
                  </p>
                </div>
              )}

              {/* Sequential Path Chapters List - Structured as Book Hierarchy */}
              <div className="space-y-6 pt-2">
                {chapters.length === 0 ? (
                  <div className="p-8 bg-white neo-border text-center space-y-2 font-mono">
                    <p className="font-bold text-sm">Belum Ada Bab Materi / Tugas</p>
                    <p className="text-xs text-zinc-600">Guru pembimbing Anda sedang menyiapkan silabus materi pembelajaran.</p>
                  </div>
                ) : (
                  (() => {
                    // Grouping chapters by BAB like in a book
                    interface BabGroup {
                      babNumber: number;
                      babTitle: string;
                      subChapters: {
                        main: Chapter;
                        assignments: Chapter[];
                      }[];
                    }

                    const map = new Map<number, BabGroup>();
                    chapters.forEach((ch) => {
                      const bNum = ch.babNumber || 1;
                      const bTitle = ch.babTitle || `BAB ${bNum}`;
                      if (!map.has(bNum)) {
                        map.set(bNum, {
                          babNumber: bNum,
                          babTitle: bTitle,
                          subChapters: [],
                        });
                      }
                      const group = map.get(bNum)!;
                      if (ch.itemCategory === 'assignment' && ch.parentSubChapterId) {
                        const parent = group.subChapters.find((s) => s.main.id === ch.parentSubChapterId);
                        if (parent) {
                          parent.assignments.push(ch);
                          return;
                        }
                      }
                      group.subChapters.push({
                        main: ch,
                        assignments: [],
                      });
                    });

                    const sortedBabGroups = Array.from(map.values()).sort((a, b) => a.babNumber - b.babNumber);

                    return sortedBabGroups.map((bab) => {
                      const babKey = `${course.id}-${bab.babNumber}`;
                      const isBabCollapsed = !!collapsedBabs[babKey];

                      return (
                        <div key={bab.babNumber} className="neo-border bg-[#fbfaf8] p-4 space-y-4">
                          {/* Header BAB Buku (Collapsible) */}
                          <button
                            type="button"
                            onClick={() => toggleBabCollapse(course.id, bab.babNumber)}
                            className="w-full bg-[#2a4365] hover:bg-[#1e324d] text-white p-3 neo-border-sm flex items-center justify-between gap-2 shadow-sm text-left transition-colors cursor-pointer"
                            title={isBabCollapsed ? 'Klik untuk membuka isi BAB' : 'Klik untuk melipat isi BAB'}
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-black font-mono text-sm tracking-wide bg-amber-400 text-black px-2 py-0.5 neo-border-sm">
                                BAB {bab.babNumber}
                              </span>
                              <h2 className="font-black text-sm sm:text-base uppercase tracking-tight">
                                {bab.babTitle.replace(/^BAB\s*\d+\s*:\s*/i, '') || bab.babTitle}
                              </h2>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-xs text-blue-100 hidden sm:inline">
                                {bab.subChapters.length} Pembahasan & Penugasan
                              </span>
                              {isBabCollapsed ? (
                                <ChevronDown className="w-4 h-4 text-amber-300" />
                              ) : (
                                <ChevronUp className="w-4 h-4 text-amber-300" />
                              )}
                            </div>
                          </button>

                          {/* Sub-Bab List under BAB */}
                          {!isBabCollapsed && (
                          <>
                          <div className="space-y-3">
                            {bab.subChapters.map((sub, subIdx) => {
                              const renderChapterItem = (ch: Chapter, isAssignmentChild: boolean = false, localLabel?: string) => {
                                const check = checkSequentialAccess(ch, chapters, progress);
                                const chProg = progress?.chapters?.[ch.id];
                                const isCompleted = chProg?.is_completed;
                                const isWaitingGrading = chProg?.status === 'waiting_grading';
                                const score = chProg?.score;

                                const getChapterIcon = () => {
                                  switch (ch.type) {
                                    case 'video':
                                      return <Play className="w-4 h-4 text-red-600" />;
                                    case 'text':
                                      return <FileText className="w-4 h-4 text-blue-600" />;
                                    case 'pdf':
                                      return <File className="w-4 h-4 text-amber-600" />;
                                    case 'link':
                                      return <LinkIcon className="w-4 h-4 text-sky-600" />;
                                    case 'quiz':
                                      return <HelpCircle className="w-4 h-4 text-amber-600" />;
                                    case 'assignment':
                                      return <UploadCloud className="w-4 h-4 text-purple-600" />;
                                    default:
                                      return <FileText className="w-4 h-4 text-zinc-600" />;
                                  }
                                };

                                return (
                                  <div
                                    key={ch.id}
                                    className={`neo-border p-3 sm:p-4 transition-all relative ${
                                      isAssignmentChild ? 'ml-4 sm:ml-8 border-l-4 border-l-purple-700 bg-[#faf5ff]' : ''
                                    } ${
                                      isCompleted
                                        ? 'bg-[#ecfbf3] border-black neo-shadow-sm'
                                        : check.canAccess
                                        ? 'bg-white border-black neo-shadow hover:translate-x-1'
                                        : 'bg-[#ebe7df] opacity-75 border-zinc-500'
                                    }`}
                                  >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                      <div className="flex items-start gap-3">
                                        {/* Order Number / Sub-bab Badge */}
                                        <div
                                          className={`w-9 h-9 neo-border-sm shrink-0 flex items-center justify-center font-mono font-black text-sm ${
                                            isCompleted
                                              ? 'bg-[#79f2c0] text-[#0d4a2b]'
                                              : check.canAccess
                                              ? isAssignmentChild ? 'bg-purple-600 text-white' : 'bg-[#008080] text-white'
                                              : 'bg-[#dfdbd2] text-zinc-500'
                                          }`}
                                        >
                                          {ch.subChapterNumber || localLabel || ch.order_index}
                                        </div>

                                        <div className="space-y-1">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-mono text-[11px] font-bold text-zinc-600 uppercase flex items-center gap-1">
                                              {getChapterIcon()}
                                              {isAssignmentChild ? 'TUGAS SUB-BAB' : ch.type.toUpperCase()}
                                            </span>

                                            {isCompleted && (
                                              <RetroBadge variant={chProg?.teacherGrace ? 'teal' : 'green'} size="sm" icon={<CheckCircle2 className="w-3 h-3" />}>
                                                {chProg?.teacherGrace
                                                  ? `TUNTAS (DISPENSASI GURU: ${score ?? 0})`
                                                  : `SELESAI (SKOR: ${score ?? 100})`}
                                              </RetroBadge>
                                            )}

                                            {isWaitingGrading && (
                                              <RetroBadge variant="yellow" size="sm">
                                                ⏳ MENUNGGU KOREKSI
                                              </RetroBadge>
                                            )}

                                            {!isCompleted && !isWaitingGrading && chProg?.status === 'failed' && (
                                              <RetroBadge
                                                variant={(chProg?.attemptCount || 1) < 2 ? 'yellow' : 'red'}
                                                size="sm"
                                                icon={<AlertTriangle className="w-3 h-3" />}
                                              >
                                                {(chProg?.attemptCount || 1) < 2
                                                  ? `⚠️ REMEDIAL TERSEDIA (SKOR: ${score ?? 0} / TARGET: ${ch.passing_grade || 75})`
                                                  : `❌ BELUM TUNTAS BELAJAR (SKOR: ${score ?? 0})`}
                                              </RetroBadge>
                                            )}

                                            {ch.schedule?.isEnabled && ch.schedule.endDate && (
                                              <RetroBadge variant="purple" size="sm" icon={<Clock className="w-3 h-3" />}>
                                                TENGGAT: {new Date(ch.schedule.endDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}
                                              </RetroBadge>
                                            )}

                                            {!check.canAccess && (
                                              <RetroBadge
                                                variant={check.lockType === 'overdue' || check.lockType === 'cascade_overdue' ? 'red' : 'gray'}
                                                size="sm"
                                                icon={<Lock className="w-3 h-3" />}
                                              >
                                                {check.lockType === 'overdue'
                                                  ? 'KEDALUWARSA / TERKUNCI'
                                                  : check.lockType === 'cascade_overdue'
                                                  ? 'KUNCI OTOMATIS'
                                                  : check.lockType === 'not_started'
                                                  ? 'BELUM DIBUKA'
                                                  : 'TERKUNCI'}
                                              </RetroBadge>
                                            )}
                                          </div>

                                          <h3 className="font-black text-sm sm:text-base text-black flex items-center gap-1.5">
                                            {isAssignmentChild && <span className="text-purple-600 font-mono text-base">↳</span>}
                                            {ch.title}
                                          </h3>
                                          {ch.description && (
                                            <p className="text-xs text-zinc-600 max-w-xl font-sans">
                                              {ch.description}
                                            </p>
                                          )}

                                          {!check.canAccess && check.reason && (
                                            <div
                                              className={`text-[11px] font-mono p-2 border mt-1 flex items-start gap-1.5 ${
                                                check.lockType === 'overdue' || check.lockType === 'cascade_overdue'
                                                  ? 'text-red-900 bg-red-100 border-red-300'
                                                  : check.lockType === 'not_started'
                                                  ? 'text-blue-900 bg-blue-100 border-blue-300'
                                                  : 'text-amber-900 bg-amber-100 border-amber-300'
                                              }`}
                                            >
                                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                                              <span className="leading-tight">{check.reason}</span>
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      {/* Action Button */}
                                      <div className="sm:self-center shrink-0">
                                        {check.canAccess ? (
                                          <RetroButton
                                            href={`/student/course/${course.id}/chapter/${ch.id}`}
                                            variant={isCompleted ? 'white' : isAssignmentChild ? 'blue' : 'yellow'}
                                            size="sm"
                                            icon={<ArrowRight className="w-4 h-4" />}
                                          >
                                            {isCompleted ? 'Pelajari Ulang' : isAssignmentChild ? 'Kerjakan Tugas ✍️' : 'Buka Materi'}
                                          </RetroButton>
                                        ) : (
                                          <RetroButton variant="gray" size="sm" disabled icon={<Lock className="w-4 h-4" />}>
                                            Terkunci
                                          </RetroButton>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              };

                              return (
                                <div key={sub.main.id} className="space-y-2">
                                  {renderChapterItem(sub.main, false, String(subIdx + 1))}
                                  {sub.assignments.map((asg, asgIdx) => (
                                    <div key={asg.id}>
                                      {renderChapterItem(asg, true, `${subIdx + 1}.${asgIdx + 1}`)}
                                    </div>
                                  ))}
                                </div>
                              );
                            })}
                          </div>

                          {/* Rapor Capaian Belajar Siswa BAB */}
                          {(() => {
                            const allBabChapters: Chapter[] = [];
                            bab.subChapters.forEach((sub) => {
                              allBabChapters.push(sub.main);
                              allBabChapters.push(...sub.assignments);
                            });
                            const totalBabChapters = allBabChapters.length;
                            const completedBabChapters = allBabChapters.filter(
                              (ch) => progress?.chapters?.[ch.id]?.is_completed
                            ).length;
                            const isBabFullyCompleted =
                              totalBabChapters > 0 && completedBabChapters === totalBabChapters;

                            return isBabFullyCompleted ? (
                              <div className="mt-4 p-4 bg-gradient-to-r from-amber-100 to-yellow-100 neo-border flex flex-col sm:flex-row items-center justify-between gap-3 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 bg-amber-400 neo-border-sm flex items-center justify-center text-xl shrink-0">
                                    🎓
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[10px] font-mono font-black uppercase bg-emerald-300 text-emerald-950 px-1.5 py-0.5 neo-border-sm">
                                        Capaian BAB Tuntas (100%)
                                      </span>
                                    </div>
                                    <h4 className="font-black text-sm text-gray-900 mt-1">
                                      Rapor Capaian Belajar BAB {bab.babNumber} (Kurikulum Merdeka)
                                    </h4>
                                    <p className="text-[11px] font-mono text-gray-700">
                                      Memuat akumulasi XP, bintang apresiasi, dan rincian asesmen butir soal capaian belajar.
                                    </p>
                                  </div>
                                </div>
                                <button
                                  onClick={() => {
                                    if (!course || !user) return;
                                    const rep = DataProvider.getBabLearningReport(user.id, course.id, bab.babNumber);
                                    setSelectedBabReport(rep);
                                  }}
                                  className="w-full sm:w-auto px-4 py-2.5 bg-emerald-400 hover:bg-emerald-300 text-black font-mono font-black text-xs neo-border shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all flex items-center justify-center gap-1.5 shrink-0"
                                >
                                  <Printer className="w-4 h-4" />
                                  <span>🖨️ Cetak & Unduh Rapor (PDF)</span>
                                </button>
                              </div>
                            ) : (
                              <div className="mt-4 p-3 bg-zinc-100 border-2 border-zinc-300 rounded-lg flex flex-col sm:flex-row items-center justify-between gap-3 opacity-80">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 bg-zinc-200 border border-zinc-400 rounded-md flex items-center justify-center text-sm text-zinc-500 shrink-0">
                                    🔒
                                  </div>
                                  <div>
                                    <h4 className="font-bold text-xs text-zinc-700">
                                      Rapor Capaian Belajar BAB {bab.babNumber} (Terkunci)
                                    </h4>
                                    <p className="text-[11px] text-zinc-500 font-mono">
                                      Selesaikan seluruh materi & penugasan di BAB ini untuk membuka cetak rapor ({completedBabChapters}/{totalBabChapters} selesai).
                                    </p>
                                  </div>
                                </div>
                                <button
                                  disabled
                                  className="w-full sm:w-auto px-3 py-1.5 bg-zinc-200 text-zinc-500 font-mono font-bold text-xs border border-zinc-400 rounded cursor-not-allowed flex items-center justify-center gap-1"
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>Rapor Terkunci</span>
                                </button>
                              </div>
                            );
                          })()}
                          </>
                          )}
                        </div>
                      );
                    });
                  })()
                )}
              </div>
            </div>
          </RetroWindow>
        </div>

        {/* Right 1 Col: Student Info & Star Achievements Highlights */}
        <div className="space-y-6">
          <RetroWindow
            title="KARTU PRESTASI BINTANG"
            headerColor="mustard"
            icon={<Star className="w-4 h-4 fill-black" />}
          >
            <div className="space-y-4">
              {/* Kartu Bintang & Poin Keaktifan */}
              <div className="p-4 bg-[#fff8db] neo-border-sm space-y-3">
                <div className="text-center">
                  <div className="text-4xl font-black text-amber-500 flex items-center justify-center gap-2">
                    <Star className="w-8 h-8 fill-amber-400" />
                    {user.starsCount || 0}
                  </div>
                  <div className="font-mono text-xs font-bold text-amber-900 mt-0.5">
                    TOTAL BINTANG TERKUMPUL
                  </div>
                </div>

                {/* Progress Bar XP Menuju Bintang Berikutnya */}
                <div className="bg-white p-3 neo-border-sm space-y-1.5 font-mono">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1 text-[#008080]">
                      <Sparkles className="w-3.5 h-3.5" />
                      Poin Keaktifan (XP):
                    </span>
                    <span className="text-black">{user.activityPoints || 0} XP</span>
                  </div>

                  <div className="w-full bg-zinc-200 h-2.5 border border-black overflow-hidden">
                    <div
                      className="bg-amber-400 h-full transition-all duration-500"
                      style={{ width: `${xpPercentInCycle}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-zinc-600">
                    <span>{currentXpInCycle} / {xpPerStar} XP</span>
                    <span className="font-bold text-amber-800">
                      {xpNeededForNextStar} XP lagi menuju ⭐ baru
                    </span>
                  </div>
                </div>
              </div>

              {/* Panduan Perolehan XP Keaktifan */}
              <div className="space-y-1.5 text-xs font-mono bg-white p-3 neo-border-sm">
                <div className="font-bold border-b border-black pb-1 flex items-center justify-between text-[#008080]">
                  <span>💡 Poin Keaktifan ({course?.subject || 'Mapel'}):</span>
                  <span className="text-[10px] bg-amber-100 text-amber-900 px-1 py-0.2 neo-border-sm">
                    1 ⭐ = {xpPerStar} XP
                  </span>
                </div>
                <div className="space-y-1 text-[11px] text-zinc-700 pt-1">
                  <div className="flex items-center justify-between">
                    <span>• Menonton Video Materi</span>
                    <span className="font-bold text-emerald-800">+{currentStarSettings.defaultVideoXp} XP</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>• Membaca Modul / PDF</span>
                    <span className="font-bold text-emerald-800">+{currentStarSettings.defaultPdfXp} XP</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>• Mengumpulkan Tugas</span>
                    <span className="font-bold text-emerald-800">+{currentStarSettings.defaultAssignmentXp} XP</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>• Selesai Sebelum Deadline</span>
                    <span className="font-bold text-purple-800">+{currentStarSettings.onTimeBonusXp} XP Bonus</span>
                  </div>
                </div>
              </div>

              <Link href="/student/achievements" className="block pt-1">
                <RetroButton variant="white" size="sm" className="w-full">
                  Lihat Rapor Bintang Lengkap →
                </RetroButton>
              </Link>
            </div>
          </RetroWindow>
        </div>
      </div>
      )}

      {/* MODAL RAPOR PDF PER BAB */}
      {selectedBabReport && (
        <BabReportPdfModal
          report={selectedBabReport}
          onClose={() => setSelectedBabReport(null)}
        />
      )}

      {/* MODAL GABUNG KELAS / MAPEL BARU */}
      {isJoinModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="w-full max-w-md animate-in fade-in zoom-in-95 duration-150">
            <RetroWindow
              title="GABUNG KELAS / MAPEL BARU"
              headerColor="teal"
              icon={<Plus className="w-4 h-4 text-white" />}
              onClose={() => setIsJoinModalOpen(false)}
            >
              <div className="p-4 space-y-4">
                <div className="bg-[#f0fdfa] p-3 neo-border-sm text-xs font-mono space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-[#008080]">
                    <Sparkles className="w-4 h-4" />
                    <span>Masukkan Kode dari Guru Pengampu</span>
                  </div>
                  <p className="text-zinc-600">
                    Minta 6 digit kode kelas kepada Guru pengampu mata pelajaran yang ingin Anda ikuti.
                  </p>
                </div>

                {joinSuccessMsg ? (
                  <div className="p-4 bg-emerald-50 neo-border-sm border-emerald-600 text-xs font-mono text-emerald-950 space-y-3">
                    <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>Permintaan Terkirim!</span>
                    </div>
                    <p>{joinSuccessMsg}</p>
                    <RetroButton
                      type="button"
                      variant="teal"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        setIsJoinModalOpen(false);
                        loadDashboard();
                      }}
                    >
                      Oke, Mengerti
                    </RetroButton>
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!joinCoursePreview || !user) return;
                      setIsSubmittingJoin(true);
                      setJoinError(null);
                      try {
                        const res = await DataProvider.requestJoinOtherCourse(user.id, joinCoursePreview);
                        if (res.success) {
                          setJoinSuccessMsg(
                            `Permintaan bergabung ke kelas "${joinCoursePreview.title}" berhasil dikirim. Menunggu persetujuan dari ${joinCoursePreview.teacherName}.`
                          );
                          // Refresh data user lokal
                          await loadDashboard();
                        } else {
                          setJoinError(res.message);
                        }
                      } catch (err: any) {
                        console.error('Error joining course:', err);
                        setJoinError('Terjadi kesalahan sistem saat mengirim permintaan.');
                      } finally {
                        setIsSubmittingJoin(false);
                      }
                    }}
                    className="space-y-4"
                  >
                    {joinError && (
                      <div className="p-2.5 bg-red-50 neo-border-sm border-red-500 text-xs font-mono text-red-700">
                        {joinError}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-mono font-bold text-zinc-700 mb-1">
                        KODE KELAS (6 DIGIT)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={10}
                        placeholder="Contoh: MTK-7A atau X9K2PQ"
                        value={joinInputCode}
                        onChange={async (e) => {
                          const val = e.target.value.toUpperCase();
                          setJoinInputCode(val);
                          setJoinError(null);
                          if (val.trim().length >= 3) {
                            setInspectingJoin(true);
                            try {
                              const found = await DataProvider.getCourseByJoinCode(val.trim());
                              setJoinCoursePreview(found);
                              if (!found) {
                                setJoinError(`Kode "${val.trim()}" tidak ditemukan.`);
                              }
                            } catch {
                              setJoinError('Gagal memeriksa kode.');
                            } finally {
                              setInspectingJoin(false);
                            }
                          } else {
                            setJoinCoursePreview(null);
                          }
                        }}
                        className="w-full p-2.5 neo-border-sm font-mono font-bold text-sm tracking-widest text-center uppercase bg-white focus:bg-[#f0fdfa] focus:border-[#008080] focus:outline-none"
                      />
                    </div>

                    {/* Preview Course */}
                    {joinCoursePreview && (
                      <div className="p-3 bg-white neo-border-sm border-emerald-600 text-xs font-mono space-y-1 animate-in fade-in duration-150">
                        <div className="flex items-center gap-1.5 font-bold text-emerald-800 text-sm">
                          <BookOpen className="w-4 h-4 shrink-0 text-emerald-600" />
                          <span>{joinCoursePreview.title}</span>
                        </div>
                        <div className="text-zinc-600 text-[11px] pl-5">
                          Mata Pelajaran: <strong>{joinCoursePreview.subject}</strong> ({joinCoursePreview.gradeLevel || 'Kelas X'})
                        </div>
                        <div className="text-zinc-600 text-[11px] pl-5">
                          Guru Pengampu: <strong>{joinCoursePreview.teacherName}</strong>
                        </div>
                      </div>
                    )}

                    <div className="pt-2 flex items-center justify-end gap-2 border-t-2 border-black">
                      <RetroButton
                        type="button"
                        variant="white"
                        size="sm"
                        onClick={() => setIsJoinModalOpen(false)}
                      >
                        Batal
                      </RetroButton>
                      <RetroButton
                        type="submit"
                        variant="teal"
                        size="sm"
                        disabled={isSubmittingJoin || !joinCoursePreview}
                      >
                        {isSubmittingJoin ? 'Mengirim...' : 'Kirim Permintaan'}
                      </RetroButton>
                    </div>
                  </form>
                )}
              </div>
            </RetroWindow>
          </div>
        </div>
      )}
    </div>
  );
}
