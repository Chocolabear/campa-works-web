import { useEffect, useState } from 'react';
import axios from 'axios';
import '../CoursePreference/CoursePreference.css';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';

const CATEGORY_LABELS = {
  MAJOR_REQUIRED: '전공필수',
  MAJOR_ELECTIVE: '전공선택',
  GENERAL_ELECTIVE: '교양',
  FREE_ELECTIVE: '자유선택',
  TEACHER_EDUCATION: '교직',
};

function errorMessage(error) {
  const body = error.response?.data;
  if (typeof body === 'string' && body) return body;
  return body?.message || error.message || '요청에 실패했습니다.';
}

function isOffered(course, year, semester) {
  const curriculum = course.course_curriculum.curriculum;

  return (
    curriculum.semester.year + curriculum.grade - 1 === year &&
    curriculum.semester.semester_ === semester
  );
}

export default function ProfessorAssignment() {
  const professorId = Number(sessionStorage.getItem('professorId'));
  const [activeSemesters, setActiveSemesters] = useState([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [preferences, setPreferences] = useState([]);
  const [pools, setPools] = useState([]);
  const [quotas, setQuotas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!professorId) return;

    async function load() {
      try {
        const [semesterRes, assignmentRes, preferenceRes, poolRes, quotaRes] = await Promise.all([
          axios.get('/api/semesters', { params: { semester_status: 'ACTIVE' } }),
          axios.get('/api/course-assignments'),
          axios.get('/api/course-preferences'),
          axios.get('/api/course-pools'),
          axios.get('/api/professor-quotas'),
        ]);

        const active = sortSemestersNewestFirst(semesterRes.data.filter((semester) => semester.semester_status === 'ACTIVE'));
        setActiveSemesters(active);
        const activeSemester = latestActiveSemester(active);

        if (!activeSemester) {
          setLoadError('활성 학기가 없습니다. 관리자에게 문의해주세요.');
          return;
        }

        setAssignments(
          assignmentRes.data.filter((row) => row.professor.id === professorId),
        );
        setPreferences(
          preferenceRes.data.filter((row) => row.professor.id === professorId),
        );
        setPools(
          poolRes.data.filter((row) => row.professor.id === professorId),
        );
        setQuotas(
          quotaRes.data.filter((row) => row.professor.id === professorId),
        );
      } catch (error) {
        setLoadError('배정 결과를 불러오지 못했습니다. ' + errorMessage(error));
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [professorId]);

  const activeSemester = activeSemesters.find((semester) => semester.id === selectedSemesterId) || latestActiveSemester(activeSemesters);

  if (!professorId) return <p>교수 계정으로 로그인해주세요.</p>;
  if (loading) return <p>배정 결과를 불러오는 중입니다.</p>;
  if (loadError) return <p role="alert">{loadError}</p>;

  const myAssignments = assignments.filter((row) =>
    isOffered(row.course, activeSemester.year, activeSemester.semester_),
  );

  const quota = quotas.find((row) => row.semester.id === activeSemester.id);

  let usedCredit = 0;
  let usedHour = 0;

  for (const row of myAssignments) {
    const master = row.course.course_curriculum.master_course_id;
    usedCredit += master.credit;
    usedHour += master.lecture + master.practice;
  }

  let quotaText = usedCredit + '학점 (책임시수 미설정)';

  if (quota && quota.quota_value === 0) {
    quotaText = '안식년';
  } else if (quota && quota.quota_type === 'HOUR') {
    quotaText = usedHour + ' / ' + quota.quota_value + '시간';
  } else if (quota) {
    quotaText = usedCredit + ' / ' + quota.quota_value + '학점';
  }

  function preferenceText(course) {
    const masterId = course.course_curriculum.master_course_id.id;

    const preference = preferences.find(
      (row) =>
        row.course.course_curriculum.master_course_id.id === masterId &&
        isOffered(row.course, activeSemester.year, activeSemester.semester_),
    );

    if (preference) return preference.priority + '순위';
    if (pools.some((row) => row.master_course.id === masterId)) return '과목 풀';
    return '—';
  }

  return (
    <div className="course-pref">
      <header className="course-pref-header">
        <div>
          <h1>내 배정 결과</h1>
          <p className="course-pref-description">
            학기별로 배정된 과목과 책임시수를 확인할 수 있습니다.
          </p>
          <label className="professor-active-semester-picker">
            조회 학기
            <select value={activeSemester.id} onChange={(event) => setSelectedSemesterId(Number(event.target.value))}>
              {activeSemesters.map((semester) => (
                <option key={semester.id} value={semester.id}>
                  {semester.year}년 {SEMESTER_LABELS[semester.semester_] || semester.semester_}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <div className="course-pref-list-header">
        <h2>
          배정 과목 {myAssignments.length}개 · 배정/책임시수 {quotaText}
        </h2>
      </div>

      {!myAssignments.length && <p>아직 배정된 과목이 없습니다.</p>}

      {myAssignments.length > 0 && (
        <div className="course-pref-scroll-list">
          <table className="course-pref-table" aria-label="배정 과목 목록">
            <thead>
              <tr>
                <th scope="col">교과목 코드</th>
                <th scope="col">교과목명</th>
                <th scope="col">분반</th>
                <th scope="col">전공</th>
                <th scope="col">학년</th>
                <th scope="col" title="학점-이론-실습">학점</th>
                <th scope="col">이수구분</th>
                <th scope="col">정원</th>
                <th scope="col">희망</th>
              </tr>
            </thead>
            <tbody>
              {myAssignments.map((row) => {
                const course = row.course;
                const link = course.course_curriculum;
                const master = link.master_course_id;

                return (
                  <tr key={row.id}>
                    <td className="course-pref-code">{master.course_code}</td>
                    <td>
                      <strong>{master.course_name}</strong>
                    </td>
                    <td>{course.section_number}분반</td>
                    <td>{link.curriculum.major.major_name}</td>
                    <td>{link.curriculum.grade}학년</td>
                    <td title="학점-이론-실습">
                      {master.credit}-{master.lecture}-{master.practice}
                    </td>
                    <td>{CATEGORY_LABELS[link.course_category] ?? '미분류'}</td>
                    <td>{course.capacity}명</td>
                    <td>{preferenceText(course)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
