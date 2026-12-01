import '../../admin/Dashboard/Dashboard.css';
import './Dashboard.css';

import preferenceIcon from '../../../assets/icons/major.png';
import assignmentIcon from '../../../assets/icons/assignment.png';
import scheduleIcon from '../../../assets/icons/schedule.png';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';

export default function ProfessorDashboard() {
    const navigate = useNavigate();
    const professorId = Number(sessionStorage.getItem('professorId'));

    const [semesterLabel, setSemesterLabel] = useState('학기 현황');
    const [activeSemesters, setActiveSemesters] = useState([]);
    const [selectedSemesterId, setSelectedSemesterId] = useState(null);
    const [preferenceCount, setPreferenceCount] = useState(null);
    const [assignedCourses, setAssignedCourses] = useState(null);
    const [quotaText, setQuotaText] = useState(null);
    const [classCount, setClassCount] = useState(null);
    const [error, setError] = useState('');
    const activeSemester = activeSemesters.find((semester) => semester.id === selectedSemesterId) || latestActiveSemester(activeSemesters);

    useEffect(() => {
        const fetchData = async () => {
            if (!professorId) {
                setError('로그인한 교수 정보가 없습니다. 다시 로그인해주세요.');
                return;
            }
            try {
                setError('');
                const { data: semesters } = await axios.get('/api/semesters', { params: { semester_status: 'ACTIVE' } });
                const active = sortSemestersNewestFirst(semesters.filter((semester) => semester.semester_status === 'ACTIVE'));
                setActiveSemesters(active);
                const semester = active.find((item) => item.id === selectedSemesterId) || latestActiveSemester(active);
                if (!semester) {
                    setSelectedSemesterId(null);
                    setError('활성 학기가 없습니다.');
                    return;
                }
                if (semester.id !== selectedSemesterId) setSelectedSemesterId(semester.id);
                setSemesterLabel(`${semester.year}학년도 ${SEMESTER_LABELS[semester.semester_] || semester.semester_} 현황`);

                const isThisSemester = (course) => {
                    const curriculum = course?.course_curriculum?.curriculum;
                    if (!curriculum?.semester) return false;
                    return curriculum.semester.semester_ === semester.semester_ &&
                        curriculum.semester.year + curriculum.grade - 1 === semester.year;
                };

                const [prefRes, assignRes, quotaRes, timetableRes] = await Promise.all([
                    axios.get('/api/course-preferences'),
                    axios.get('/api/course-assignments'),
                    axios.get('/api/professor-quotas'),
                    axios.get('/api/timetables'),
                ]);

                const myPreferences = prefRes.data.filter((p) => p.professor.id === professorId && isThisSemester(p.course));
                setPreferenceCount(myPreferences.length);

                const myAssignments = assignRes.data.filter((a) => a.professor.id === professorId && isThisSemester(a.course));
                setAssignedCourses(myAssignments.length);

                const quota = quotaRes.data.find((q) => q.professor.id === professorId && q.semester.id === semester.id);
                const credit = myAssignments.reduce((sum, a) => sum + (a.course.course_curriculum.master_course_id?.credit ?? 0), 0);
                const hour = myAssignments.reduce((sum, a) => {
                    const master = a.course.course_curriculum.master_course_id;
                    return sum + (master?.lecture ?? 0) + (master?.practice ?? 0);
                }, 0);
                if (!quota) {
                    setQuotaText(`${credit}/`);
                } else if (quota.quota_value === 0) {
                    setQuotaText('안식년');
                } else if (quota.quota_type === 'HOUR') {
                    setQuotaText(`${hour}/${quota.quota_value}시간`);
                } else {
                    setQuotaText(`${credit}/${quota.quota_value}학점`);
                }

                const myClasses = timetableRes.data.filter((t) => t.assignment.professor.id === professorId && isThisSemester(t.assignment.course));
                setClassCount(myClasses.length);
            } catch (err) {
                setError('정보를 불러오지 못했습니다: ' + (err.response?.data?.message || err.message));
            }
        };
        fetchData();
    }, [professorId, selectedSemesterId]);

    const submitted = preferenceCount !== null && preferenceCount > 0;

    return (
        <div className="dashboardContainer">
            <header className="dashboardHeader">
                <h1 className="dashboardTitle">대시보드</h1>
                <p className="dashboardSubtitle">{semesterLabel}</p>
                <label className="professor-dashboard-semester-picker">
                    조회 학기
                    <select
                        value={activeSemester?.id ?? ''}
                        disabled={activeSemesters.length === 0}
                        onChange={(event) => setSelectedSemesterId(Number(event.target.value))}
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
            </header>

            {error && <p role="alert">{error}</p>}

            <div className="statCardsGrid">
                <div className="statCard">
                    <span className="statTitle">선호도 제출</span>
                    <div className="statValue">
                        {preferenceCount === null ? '—' : submitted ? '제출 완료' : '미제출'}
                    </div>
                </div>

                <div className="statCard">
                    <span className="statTitle">배정 과목</span>
                    <div className="statValue">
                        {assignedCourses ?? '—'}
                        <span className="statUnit">과목</span>
                    </div>
                </div>

                <div className="statCard">
                    <span className="statTitle">배정/책임시수</span>
                    <div className="statValue">{quotaText ?? '—'}</div>
                </div>

                <div className="statCard">
                    <span className="statTitle">주간 수업</span>
                    <div className="statValue">
                        {classCount ?? '—'}
                        <span className="statUnit">회</span>
                    </div>
                </div>
            </div>

            <div className="sectionLabel">빠른 실행</div>
            <div className="quickActions professorQuickActions">
                <button type="button" className="quickActionCard" onClick={() => navigate('/professor/preferences')}>
                    <span className="quickActionHeader">
                        <img src={preferenceIcon} alt="" className="actionIcon" />
                        <span>{submitted ? '선호도 수정하기' : '선호도 제출하기'}</span>
                    </span>
                    <span className="quickActionDesc">
                        {submitted ? `${preferenceCount}개 과목을 제출했습니다.` : '아직 선호 과목을 제출하지 않았습니다.'}
                    </span>
                </button>

                <button type="button" className="quickActionCard" onClick={() => navigate('/professor/assignments')}>
                    <span className="quickActionHeader">
                        <img src={assignmentIcon} alt="" className="actionIcon" />
                        <span>배정 결과 확인</span>
                    </span>
                    <span className="quickActionDesc">이번 학기에 배정된 과목을 확인합니다.</span>
                </button>

                <button type="button" className="quickActionCard" onClick={() => navigate('/professor/schedules')}>
                    <span className="quickActionHeader">
                        <img src={scheduleIcon} alt="" className="actionIcon" />
                        <span>강의 시간표 확인</span>
                    </span>
                    <span className="quickActionDesc">요일별 강의 시간과 강의실을 확인합니다.</span>
                </button>
            </div>
        </div>
    );
}
