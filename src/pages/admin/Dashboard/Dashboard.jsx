import './Dashboard.css';

import autoScheduleIcon from '../../../assets/icons/schedule.png'; 
import checkIcon from '../../../assets/icons/check.png'; 
import uncheckIcon from '../../../assets/icons/uncheck.png';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';

const professorlist=
[
    {id: 1, name: "김철수", role: "교수", isSubmitted:true},
    {id: 2, name: "이영희", role: "부교수", isSubmitted:true},
    {id: 3, name: "박민준", role: "교수", isSubmitted:true},
    {id: 4, name: "최지헌", role: "조교수", isSubmitted:true},
    {id: 5, name: "정수연", role: "교수", isSubmitted:false},
];

export default function Dashboard() {

    const navigate=useNavigate();
    const [totalProfessors, setTotalProfessors] = useState(null);
    const [submittedCount, setSubmittedCount] = useState(null);
    const [assignmentCount, setAssignmentCount] = useState(null);
    const [courseCount, setCourseCount] = useState(null);
    const [semesterLabel, setSemesterLabel] = useState('학기 현황');
    const [activeSemesters, setActiveSemesters] = useState([]);
    const [statsError, setStatsError] = useState('');
    const [semesterId, setSemesterId] = useState(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [generationAttempted, setGenerationAttempted] = useState(false);
    const [generationMessage, setGenerationMessage] = useState('');
    const [statsVersion, setStatsVersion] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        const options = { signal: controller.signal };

        async function fetchStats() {
            try {
                setStatsError('');
                const { data: users } = await axios.get('/api/users', {
                    params: { role: 'PROFESSOR' },
                    signal: controller.signal,
                });
                if (controller.signal.aborted) return;

                setTotalProfessors(users.length);

                const { data: semesters } = await axios.get('/api/semesters', {
                    ...options,
                    params: { semester_status: 'ACTIVE' },
                });
                if (controller.signal.aborted) return;

                const active = sortSemestersNewestFirst(semesters.filter((item) => item.semester_status === 'ACTIVE'));
                setActiveSemesters(active);
                const semester = active.find((item) => item.id === semesterId) || latestActiveSemester(active);

                if (!semester) {
                    setSemesterId(null);
                    setStatsError('활성 학기가 없습니다.');
                    return;
                }

                if (semester.id !== semesterId) setSemesterId(semester.id);

                setSemesterLabel(
                    semester.year + '학년도 ' +
                    (SEMESTER_LABELS[semester.semester_] || semester.semester_) + ' 현황',
                );

                const results = await Promise.allSettled([
                    axios.get('/api/course-preferences', options),
                    axios.get('/api/course-assignments', options),
                    axios.get('/api/courses', options),
                ]);
                if (controller.signal.aborted) return;

                const [preferencesResult, assignmentsResult, coursesResult] = results;
                const failed = [];

                if (preferencesResult.status === 'fulfilled') {
                    const professorUserIds = new Set(users.map((user) => user.id));

                    const submittedUserIds = new Set(
                        preferencesResult.value.data
                            .filter(
                                (row) =>
                                    row.course.course_curriculum.curriculum
                                        .semester.id === semester.id &&
                                    professorUserIds.has(row.professor.user.id),
                            )
                            .map((row) => row.professor.user.id),
                    );

                    setSubmittedCount(submittedUserIds.size);
                } else {
                    failed.push('선호도 제출');
                }

                if (
                    assignmentsResult.status === 'fulfilled' &&
                    coursesResult.status === 'fulfilled'
                ) {
                    const courses = coursesResult.value.data.filter(
                        (course) =>
                            course.course_curriculum.curriculum.semester.id ===
                            semester.id,
                    );
                    const courseIds = new Set(courses.map((course) => course.id));
                    const assignedCourseIds = new Set(
                        assignmentsResult.value.data
                            .filter((row) => courseIds.has(row.course.id))
                            .map((row) => row.course.id),
                    );

                    setCourseCount(courseIds.size);
                    setAssignmentCount(assignedCourseIds.size);
                } else {
                    failed.push('배정 현황');
                }

                if (failed.length > 0) {
                    setStatsError(failed.join(', ') + ' 조회에 실패했습니다.');
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setStatsError(
                        '통계 조회 실패: ' +
                        (error.response?.data?.message || error.message),
                    );
                }
            }
        }
        fetchStats();
        return () => controller.abort();
    }, [statsVersion, semesterId]);

    const handleNameClick = (professorId) => {
        navigate(`/dashboard/${professorId}`);
    };

    const handleGenerate = async () => {
        if (!semesterId || isGenerating || generationAttempted) return;
        const semester = activeSemesters.find((item) => item.id === semesterId);
        if (!semester) return;

        const confirmed = window.confirm(
            semesterLabel + '\n강의 생성, 교수 배정, 시간표 생성을 순서대로 실행할까요?\n이미 생성된 강의나 배정이 있으면 그 단계는 건너뜁니다.',
        );
        if (!confirmed) return;

        setIsGenerating(true);
        setGenerationAttempted(true);
        setGenerationMessage('');

        const offeredIn = (course) => {
            const curriculum = course.course_curriculum.curriculum;
            return curriculum.semester.year + curriculum.grade - 1 === semester.year &&
                curriculum.semester.semester_ === semester.semester_;
        };
        const steps = [];
        let step = '강의 생성';

        try {
            const { data: offered } = await axios.get('/api/courses/offered/' + semesterId);
            if (offered.length > 0) {
                steps.push(`강의 생성: 이미 ${offered.length}개가 있어 건너뜀`);
            } else {
                const { data } = await axios.post('/api/courses/auto/' + semesterId);
                steps.push(`강의 생성: ${data.length}개 생성`);
            }

            step = '교수 배정';
            const { data: assignments } = await axios.get('/api/course-assignments');
            const existing = assignments.filter((row) => offeredIn(row.course)).length;
            if (existing > 0) {
                steps.push(`교수 배정: 이미 ${existing}건이 있어 건너뜀`);
            } else {
                await axios.post('/api/course-assignments/auto/' + semesterId);
                steps.push('교수 배정: 완료');
            }

            step = '시간표 생성';
            await axios.post('/api/timetables/auto/' + semesterId);
            steps.push('시간표 생성: 완료');

            setGenerationMessage(steps.join('\n'));
        } catch (error) {
            const body = error.response?.data;
            const message = typeof body === 'string'
                ? body
                : body?.message || error.message;

            setGenerationMessage(
                [...steps, `${step} 실패: ${message}`].join('\n') +
                '\n일부 데이터가 저장됐을 수 있으니 결과를 확인해주세요.',
            );
        } finally {
            setIsGenerating(false);
            setStatsVersion((version) => version + 1);
        }
    };

    return (
        <div className="dashboardContainer">
            <header className="dashboardHeader adminDashboardHeader">
                <div>
                    <h1 className="dashboardTitle">대시보드</h1>
                    <p className="dashboardSubtitle">{semesterLabel}</p>
                    <label className="dashboardSemesterPicker">
                        조회 학기
                        <select
                            value={semesterId ?? ''}
                            disabled={activeSemesters.length === 0 || isGenerating}
                            onChange={(event) => {
                                setSemesterId(Number(event.target.value));
                                setGenerationAttempted(false);
                                setGenerationMessage('');
                            }}
                        >
                            {activeSemesters.length === 0 ? (
                                <option value="">활성 학기 없음</option>
                            ) : activeSemesters.map((semester) => (
                                <option key={semester.id} value={semester.id}>
                                    {semester.year}년 {SEMESTER_LABELS[semester.semester_] || semester.semester_}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            </header>

            {statsError && <p role="alert">{statsError}</p>}

                <div className="statCardsGrid">
            <div className="statCard">
                <span className="statTitle">전체 교수</span>
                <div className="statValue">
                    {totalProfessors ?? '—'}
                    <span className="statUnit">명</span>
                </div>
            </div>

            <div className="statCard">
                <span className="statTitle">선호도 제출</span>
                <div className="statValue">
                    {submittedCount === null || totalProfessors === null
                        ? '—'
                        : submittedCount + '/' + totalProfessors}
                    <span className="statUnit">명</span>
                </div>
            </div>

            <div className="statCard">
                <span className="statTitle">배정 현황</span>
                <div className="statValue">
                    {assignmentCount === null || courseCount === null
                        ? '—'
                        : assignmentCount + '/' + courseCount}
                    <span className="statUnit">과목</span>
                </div>
            </div>

            <div className="statCard">
                <span className="statTitle">검토중 출장</span>
                <div className="statValue">미구현</div>
            </div>
        </div>

        <div className="sectionLabel">빠른 실행</div>
        <div className="quickActions">
            <button
                type="button"
                className="quickActionCard"
                onClick={handleGenerate}
                disabled={!semesterId || isGenerating || generationAttempted}
                aria-busy={isGenerating}
            >
                <span className="quickActionHeader">
                    <img
                        src={autoScheduleIcon}
                        alt=""
                        className="actionIcon"
                    />
                    <span>
                        {isGenerating
                            ? '생성 중…'
                            : generationAttempted
                                ? '실행 요청됨'
                                : '강의·배정·시간표 생성'}
                    </span>
                </span>
                <span className="quickActionDesc">
                    강의 생성, 교수 배정, 시간표 생성을 순서대로 자동 실행합니다.
                </span>
            </button>
        </div>

        {generationMessage && (
            <p role="status" style={{ whiteSpace: 'pre-line' }}>
                {generationMessage}
            </p>
        )}
    </div>
  );
} 
