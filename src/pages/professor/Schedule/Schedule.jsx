import { useEffect, useState } from 'react';
import axios from 'axios';
import '../CoursePreference/CoursePreference.css';
import '../../admin/Timetable/Timetable.css';
import { latestActiveSemester } from '../../../utils/semester';

const SEMESTER_TABS = [
  ['FIRST', '1학기'],
  ['SECOND', '2학기'],
];

const DAYS = [
  { key: 'MON', label: '월' },
  { key: 'TUE', label: '화' },
  { key: 'WED', label: '수' },
  { key: 'THU', label: '목' },
  { key: 'FRI', label: '금' },
  { key: 'SAT', label: '토' },
];

const COURSE_COLORS = [
  '#FFB3BA',
  '#FFDFBA',
  '#FFFFBA',
  '#BAFFC9',
  '#BAE1FF',
  '#D7BAFF',
  '#FFBAE1',
];

const HOURS = Array.from({ length: 14 }, (_, i) => i + 9);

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

function formatHour(hour) {
  if (hour === 12) return '12:00 PM';
  if (hour > 12) return hour - 12 + ':00 PM';
  return hour + ':00 AM';
}

function blockPosition(startTime, endTime) {
  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);

  const start = (startHour - 9) * 60 + startMinute;
  const duration = (endHour - startHour) * 60 + (endMinute - startMinute);

  return {
    top: start + 'px',
    height: duration + 'px',
  };
}

export default function ProfessorSchedule() {
  const professorId = Number(sessionStorage.getItem('professorId'));
  const [activeSemester, setActiveSemester] = useState(null);
  const [selectedSemester, setSelectedSemester] = useState('FIRST');
  const [timetables, setTimetables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!professorId) return;

    async function load() {
      try {
        const [semesterRes, timetableRes] = await Promise.all([
          axios.get('/api/semesters'),
          axios.get('/api/timetables'),
        ]);

        const activeSemester = latestActiveSemester(semesterRes.data);

        if (!activeSemester) {
          setLoadError('활성 학기가 없습니다. 관리자에게 문의해주세요.');
          return;
        }

        setActiveSemester(activeSemester);
        setSelectedSemester(activeSemester.semester_);
        setTimetables(
          timetableRes.data.filter(
            (row) => row.assignment.professor.id === professorId,
          ),
        );
      } catch (error) {
        setLoadError('강의 시간표를 불러오지 못했습니다. ' + errorMessage(error));
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [professorId]);

  if (!professorId) return <p>교수 계정으로 로그인해주세요.</p>;
  if (loading) return <p>강의 시간표를 불러오는 중입니다.</p>;
  if (loadError) return <p role="alert">{loadError}</p>;

  const year = activeSemester.year;

  const myClasses = timetables.filter((row) =>
    isOffered(row.assignment.course, year, selectedSemester),
  );

  const courseIds = [];

  for (const row of myClasses) {
    if (!courseIds.includes(row.assignment.course.id)) {
      courseIds.push(row.assignment.course.id);
    }
  }

  function courseColor(courseId) {
    return COURSE_COLORS[courseIds.indexOf(courseId) % COURSE_COLORS.length];
  }

  return (
    <div className="course-pref">
      <header className="course-pref-header">
        <div>
          <h1>강의 시간표</h1>
          <p className="course-pref-description">
            학기별 강의 시간과 강의실을 확인할 수 있습니다.
          </p>
        </div>
      </header>

      <div className="course-pref-tabs" role="tablist" aria-label="학기">
        {SEMESTER_TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selectedSemester === key}
            className={'course-pref-tab' + (selectedSemester === key ? ' active' : '')}
            onClick={() => setSelectedSemester(key)}>
            {year}년 {label}
          </button>
        ))}
      </div>

      <div className="course-pref-list-header">
        <h2>
          강의 {courseIds.length}과목 · 주 {myClasses.length}회
        </h2>
      </div>

      <div className="timetable_wrapper">
        <div className="timetable_grid">
          <div className="grid_header">
            <div className="day time_title"></div>
            {DAYS.map((day) => (
              <div key={day.key} className="day">
                {day.label}
              </div>
            ))}
          </div>

          <div className="grid_body">
            <div className="time_column">
              {HOURS.map((hour) => (
                <div key={hour} className="time">
                  <span>{formatHour(hour)}</span>
                </div>
              ))}
            </div>

            <div className="days">
              <div className="grid_lines">
                {HOURS.map((hour) => (
                  <div key={hour} className="grid_line_row"></div>
                ))}
              </div>

              {DAYS.map((day) => (
                <div key={day.key} className="day_column">
                  {myClasses
                    .filter((row) => row.day_of_week === day.key)
                    .map((row) => {
                      const course = row.assignment.course;
                      const master = course.course_curriculum.master_course_id;
                      const style = blockPosition(row.start_time, row.end_time);

                      return (
                        <div
                          key={row.id}
                          className="course_block"
                          style={{
                            ...style,
                            backgroundColor: courseColor(course.id),
                          }}>
                          <div className="course_title">
                            {master.course_name} ({course.section_number}분반)
                          </div>
                          <div className="course_info">
                            {row.classroom.building} {row.classroom.room}
                          </div>
                          <div className="course_info">
                            {row.start_time.slice(0, 5)}~{row.end_time.slice(0, 5)}
                          </div>
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
